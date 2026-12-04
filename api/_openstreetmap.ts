import type { MapSearchArea, MapsProspect } from '../src/types.js';

export class OsmError extends Error {
  constructor(message: string, public status = 503) { super(message); }
}
const normalize = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const quote = (s: string) => JSON.stringify(s);
const literalRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const accented = (s: string) => literalRegex(normalize(s)).replace(/a/g, '[aáàâãä]').replace(/e/g, '[eéèêë]').replace(/i/g, '[iíìîï]').replace(/o/g, '[oóòôõö]').replace(/u/g, '[uúùûü]').replace(/c/g, '[cç]');
const categories: Array<[RegExp, string[]]> = [
  [/odont|dentist/, ['["amenity"="dentist"]', '["healthcare"="dentist"]']],
  [/seguro/, ['["office"="insurance"]']],
  [/imobil|corretor.*imov/, ['["office"="estate_agent"]']],
  [/barbear|barber/, ['["shop"="hairdresser"]', '["shop"="barber"]']],
  [/estetic|beleza|cabeleireir|salao/, ['["shop"="beauty"]', '["shop"="hairdresser"]']],
  [/pizzar/, ['["amenity"="restaurant"]["cuisine"~"pizza",i]', '["amenity"="fast_food"]["cuisine"~"pizza",i]']],
  [/cafe|cafeteria/, ['["amenity"="cafe"]']],
  [/restaurante|lanchonete|hamburguer/, ['["amenity"="restaurant"]', '["amenity"="fast_food"]']],
  [/farmacia|drogaria/, ['["amenity"="pharmacy"]']],
  [/supermercado|mercado/, ['["shop"="supermarket"]', '["shop"="convenience"]']],
  [/academia|crossfit|pilates|fitness/, ['["leisure"="fitness_centre"]', '["leisure"="sports_centre"]']],
  [/clinica|medic|fisioterap|psicolog/, ['["amenity"="clinic"]', '["amenity"="doctors"]', '["healthcare"="clinic"]']],
  [/advog|juridic/, ['["office"="lawyer"]']],
  [/contabil|contador/, ['["office"="accountant"]']],
  [/hotel|pousada/, ['["tourism"="hotel"]', '["tourism"="guest_house"]']],
  [/padaria|confeitaria/, ['["shop"="bakery"]']],
  [/pet|veterin/, ['["shop"="pet"]', '["amenity"="veterinary"]']],
  [/oficina|mecanic|autopec|auto\s*center/, ['["shop"="car_repair"]']],
  [/otica|oculos/, ['["shop"="optician"]']],
  [/escola|colegio|curso|idioma/, ['["amenity"="school"]', '["amenity"="language_school"]']],
  [/arquitet|engenh/, ['["office"="architect"]']],
];
const states = new Set('AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' '));

export function buildOsmQuery(niche: string, city: string, count: number, area?: MapSearchArea) {
  if (!niche.trim() || niche.length > 100) {
    throw new OsmError('Informe o segmento/nicho (até 100 caracteres).', 400);
  }
  const filters = categories.find(([pattern]) => pattern.test(normalize(niche)))?.[1] || [`["name"~${quote(accented(niche.trim()))},i]`];
  const limit = Math.min(20, Math.max(1, Math.floor(count) || 15));

  if (area?.type === 'circle') {
    const { lat, lng, radiusMeters } = area;
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
      throw new OsmError('Coordenadas do círculo inválidas.', 400);
    }
    const radius = Math.min(25000, Math.max(200, Math.round(radiusMeters || 2000)));
    return `[out:json][timeout:25][maxsize:33554432];(${filters.map(f => `nwr(around:${radius},${lat.toFixed(6)},${lng.toFixed(6)})${f}["name"];`).join('')});out center ${limit};`;
  }

  if (area?.type === 'bounds') {
    const { south, west, north, east } = area;
    if (
      !Number.isFinite(south) || !Number.isFinite(west) || !Number.isFinite(north) || !Number.isFinite(east) ||
      south >= north || west >= east || Math.abs(south) > 90 || Math.abs(north) > 90 || Math.abs(west) > 180 || Math.abs(east) > 180
    ) {
      throw new OsmError('Área retangular do mapa inválida.', 400);
    }
    if (north - south > 0.65 || east - west > 0.65) {
      throw new OsmError('Aproxime um pouco mais o zoom ou desenhe uma área menor no mapa (máx. ~60 km) para buscar.', 400);
    }
    const bbox = `${south.toFixed(6)},${west.toFixed(6)},${north.toFixed(6)},${east.toFixed(6)}`;
    return `[out:json][timeout:25][maxsize:33554432];(${filters.map(f => `nwr(${bbox})${f}["name"];`).join('')});out center ${limit};`;
  }

  if (!city.trim() || city.length > 100) throw new OsmError('Informe o segmento e a cidade (até 100 caracteres).', 400);
  const match = city.trim().match(/^(.*?)[,\s/\-]+([A-Za-z]{2})$/);
  const uf = match?.[2].toUpperCase();
  const cityName = uf && states.has(uf) ? match![1].trim() : city.trim();
  if (cityName.length < 2) throw new OsmError('Informe o nome da cidade e a UF, por exemplo Maricá, RJ.', 400);
  const scope = uf && states.has(uf) ? `area["ISO3166-2"="BR-${uf}"]["admin_level"="4"]->.region;` : 'area["ISO3166-1"="BR"]["admin_level"="2"]->.region;';
  return `[out:json][timeout:25][maxsize:33554432];${scope}area["name"=${quote(cityName)}]["admin_level"="8"](area.region)->.city;(${filters.map(f => `nwr(area.city)${f}["name"];`).join('')});out center ${limit};`;
}
function safeWebsite(value: unknown): string {
  if (typeof value !== 'string') return '';
  try { const url = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`); return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password ? url.href : ''; } catch { return ''; }
}
export function parseOsmResults(elements: any[], niche: string, city: string): MapsProspect[] {
  const seen = new Set<string>();
  return elements.flatMap((e) => {
    const t = e?.tags || {}; const name = typeof t.name === 'string' ? t.name.trim() : '';
    const lat = e.lat ?? e.center?.lat; const lon = e.lon ?? e.center?.lon;
    if (!name || !['node','way','relation'].includes(e.type) || !Number.isSafeInteger(e.id) || !Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return [];
    const key = `${normalize(name)}:${lat.toFixed(4)}:${lon.toFixed(4)}`; if (seen.has(key)) return []; seen.add(key);
    const instagram = String(t['contact:instagram'] || t.instagram || '').trim();
    const handle = instagram.replace(/^https?:\/\/(www\.)?instagram\.com\//i, '').replace(/^@/, '').replace(/\/$/, '');
    const validHandle = /^[a-zA-Z0-9._]{1,30}$/.test(handle) ? handle : '';
    return [{ id: `osm-${e.type}-${e.id}`, name, category: niche, phone: String(t['contact:phone'] || t.phone || ''), website: safeWebsite(t['contact:website'] || t.website), socialHandle: validHandle ? `@${validHandle}` : '', socialUrl: validHandle ? `https://www.instagram.com/${validHandle}/` : '', address: [t['addr:street'],t['addr:housenumber'],t['addr:suburb'],t['addr:city']].filter(Boolean).join(', '), city: String(t['addr:city'] || city || 'Área selecionada'), latitude: lat, longitude: lon, googleMapsUrl: `https://www.openstreetmap.org/${e.type}/${e.id}`, importedToCrm: false }];
  });
}
const cache = new Map<string, { expires: number; data: MapsProspect[] }>();
let pending: Promise<unknown> | null = null;
let nextRequest = 0;
export async function searchOpenStreetMap(niche: string, city: string, count: number, fetchImpl: typeof fetch = fetch, area?: MapSearchArea) {
  const query = buildOsmQuery(niche, city, count, area);
  const hit = cache.get(query); if (hit && hit.expires > Date.now()) return hit.data;
  if (pending || Date.now() < nextRequest) throw new OsmError('A busca pública está ocupada. Aguarde 10 segundos antes de tentar novamente.', 429);
  const job = (async () => {
    nextRequest = Date.now() + 10000;
    const endpoints = process.env.OSM_OVERPASS_URL ? [process.env.OSM_OVERPASS_URL] : [
      'https://maps.vk.com/osm/tools/overpass/api/interpreter',
      'https://overpass-api.de/api/interpreter',
      'https://overpass.private.coffee/api/interpreter',
    ];
    let body: any;
    for (const endpoint of endpoints) {
      try {
        const response = await fetchImpl(`${endpoint}?data=${encodeURIComponent(query)}`, { headers: { 'Accept': 'application/json', 'User-Agent': 'AdLeadCRM/1.0 (+https://adleadcrm.vercel.app)' }, signal: AbortSignal.timeout(endpoint.includes('maps.vk.com') ? 35000 : 5000) });
        if (response.status === 429) throw new OsmError('O servidor público do OpenStreetMap atingiu o limite. Aguarde um minuto e tente novamente.', 429);
        if (!response.ok) { console.warn('OpenStreetMap provider HTTP', new URL(endpoint).hostname, response.status); continue; }
        const candidate = await response.json();
        if (candidate.remark || !Array.isArray(candidate.elements)) { console.warn('OpenStreetMap provider returned an incomplete result', new URL(endpoint).hostname); continue; }
        body = candidate;
        break;
      } catch (error) {
        if (error instanceof OsmError && error.status === 429) throw error;
        console.warn('OpenStreetMap provider unavailable', new URL(endpoint).hostname);
      }
    }
    if (!body) throw new OsmError('Os servidores públicos do OpenStreetMap estão temporariamente indisponíveis. Tente novamente em alguns minutos.');
    const data = parseOsmResults(body.elements, niche, city);
    if (cache.size >= 100) cache.delete(cache.keys().next().value!);
    cache.set(query, { expires: Date.now() + 15 * 60 * 1000, data });
    return data;
  })();
  pending = job;
  try { return await job; } finally { pending = null; }
}
