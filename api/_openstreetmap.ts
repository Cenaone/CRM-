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
  [/marcenar|carpint|moveis|movel/, ['["craft"="carpenter"]', '["shop"="furniture"]']],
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
    const spatialFilters = Array.from(new Set([...filters, `["name"~${quote(accented(niche.trim()))},i]`]));
    return `[out:json][timeout:25][maxsize:33554432];(${spatialFilters.map(f => `nwr(around:${radius},${lat.toFixed(6)},${lng.toFixed(6)})${f}["name"];`).join('')});out center ${limit};`;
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
    const spatialFilters = Array.from(new Set([...filters, `["name"~${quote(accented(niche.trim()))},i]`]));
    return `[out:json][timeout:25][maxsize:33554432];(${spatialFilters.map(f => `nwr(${bbox})${f}["name"];`).join('')});out center ${limit};`;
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

const BUSINESS_OSM_KEYS = new Set([
  'amenity',
  'shop',
  'office',
  'healthcare',
  'craft',
  'tourism',
  'leisure',
]);

const NON_BUSINESS_AMENITIES = new Set([
  'parking',
  'bench',
  'waste_basket',
  'toilets',
  'bus_station',
  'shelter',
  'fountain',
  'place_of_worship',
  'grave_yard',
  'post_box',
  'recycling',
]);

function matchesNicheCategoryOrName(
  niche: string,
  osmKey: string,
  osmValue: string,
  placeName: string
): boolean {
  const key = String(osmKey || '').toLowerCase();
  const val = String(osmValue || '').toLowerCase();
  if (!BUSINESS_OSM_KEYS.has(key)) return false;
  if (key === 'amenity' && NON_BUSINESS_AMENITIES.has(val)) return false;

  const normNiche = normalize(niche);
  const normName = normalize(placeName);
  const matchedCat = categories.find(([pattern]) => pattern.test(normNiche));
  if (matchedCat) {
    const allowedTagMatch = matchedCat[1].some(
      (clause) => clause.includes(`"${key}"="${val}"`)
    );
    if (allowedTagMatch) return true;
  }

  // Fallback: at least one meaningful keyword (>3 chars) from niche appears in place name
  const tokens = normNiche.split(/\s+/).filter((w) => w.length >= 4);
  if (tokens.length > 0 && tokens.some((tok) => normName.includes(tok))) {
    return true;
  }
  return false;
}

async function searchPhotonFallback(
  niche: string,
  city: string,
  count: number,
  fetchImpl: typeof fetch,
  area?: MapSearchArea
): Promise<MapsProspect[]> {
  const limit = Math.min(20, Math.max(1, Math.floor(count) || 15));
  const params = new URLSearchParams({
    q: area ? niche.trim() : `${niche.trim()} ${city.trim()}`,
    limit: String(Math.min(30, limit * 2)),
  });

  if (area?.type === 'bounds') {
    params.set('bbox', `${area.west.toFixed(6)},${area.south.toFixed(6)},${area.east.toFixed(6)},${area.north.toFixed(6)}`);
  } else if (area?.type === 'circle') {
    const dLat = area.radiusMeters / 111320;
    const dLng = area.radiusMeters / (111320 * Math.max(0.2, Math.cos((area.lat * Math.PI) / 180)));
    params.set('lat', area.lat.toFixed(6));
    params.set('lon', area.lng.toFixed(6));
    params.set(
      'bbox',
      `${(area.lng - dLng).toFixed(6)},${(area.lat - dLat).toFixed(6)},${(area.lng + dLng).toFixed(6)},${(area.lat + dLat).toFixed(6)}`
    );
  }

  const res = await fetchImpl(`https://photon.komoot.io/api/?${params.toString()}`, {
    headers: {
      Accept: 'application/json',
      'User-Agent': 'AdLeadCRM/1.0 (+https://adleadcrm.vercel.app)',
    },
    signal: AbortSignal.timeout(9000),
  });
  if (!res.ok) return [];
  const payload: any = await res.json().catch(() => ({}));
  const features = Array.isArray(payload?.features) ? payload.features : [];
  const typeMap: Record<string, string> = { N: 'node', W: 'way', R: 'relation' };

  const elements = features
    .filter((f: any) => {
      if (!f?.geometry?.coordinates || f.geometry.coordinates.length !== 2) return false;
      const p = f.properties || {};
      if (!p.name) return false;
      if (p.countrycode && String(p.countrycode).toUpperCase() !== 'BR') return false;
      return matchesNicheCategoryOrName(niche, p.osm_key, p.osm_value, String(p.name));
    })
    .slice(0, limit)
    .map((f: any) => {
      const p = f.properties;
      const [lon, lat] = f.geometry.coordinates;
      const mappedType = typeMap[String(p.osm_type || 'N').toUpperCase()] || 'node';
      return {
        type: mappedType,
        id: Number(p.osm_id) || Math.floor(Math.abs(lat * 1e6) + Math.abs(lon * 1e6)),
        lat: Number(lat),
        lon: Number(lon),
        tags: {
          name: String(p.name || '').trim(),
          'addr:street': p.street || '',
          'addr:housenumber': p.housenumber || '',
          'addr:suburb': p.district || '',
          'addr:city': p.city || city || '',
        },
      };
    });

  return parseOsmResults(elements, niche, city);
}

async function searchNominatimFallback(
  niche: string,
  city: string,
  count: number,
  fetchImpl: typeof fetch,
  area?: MapSearchArea
): Promise<MapsProspect[]> {
  const limit = Math.min(20, Math.max(1, Math.floor(count) || 15));
  const params = new URLSearchParams({
    format: 'jsonv2',
    extratags: '1',
    addressdetails: '1',
    countrycodes: 'br',
    limit: String(Math.min(30, limit * 2)),
    q: area ? niche.trim() : `${niche.trim()}, ${city.trim()}`,
  });

  if (area?.type === 'bounds') {
    params.set('viewbox', `${area.west.toFixed(6)},${area.north.toFixed(6)},${area.east.toFixed(6)},${area.south.toFixed(6)}`);
    params.set('bounded', '1');
  } else if (area?.type === 'circle') {
    const dLat = area.radiusMeters / 111320;
    const dLng = area.radiusMeters / (111320 * Math.max(0.2, Math.cos((area.lat * Math.PI) / 180)));
    params.set(
      'viewbox',
      `${(area.lng - dLng).toFixed(6)},${(area.lat + dLat).toFixed(6)},${(area.lng + dLng).toFixed(6)},${(area.lat - dLat).toFixed(6)}`
    );
    params.set('bounded', '1');
  }

  const res = await fetchImpl(`https://nominatim.openstreetmap.org/search?${params.toString()}`, {
    headers: {
      Accept: 'application/json',
      'User-Agent': 'AdLeadCRM/1.0 (+https://adleadcrm.vercel.app)',
    },
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) return [];
  const rows: any = await res.json().catch(() => []);
  if (!Array.isArray(rows)) return [];

  const elements = rows
    .filter((r: any) => {
      if (!r || !r.osm_type || !r.osm_id || !r.lat || !r.lon) return false;
      const placeName = String(r.name || r.display_name?.split(',')[0] || '').trim();
      return matchesNicheCategoryOrName(niche, r.category || r.class, r.type, placeName);
    })
    .slice(0, limit)
    .map((r: any) => {
      const extra = r.extratags || {};
      const addr = r.address || {};
      const placeName = String(r.name || r.display_name?.split(',')[0] || '').trim();
      return {
        type: r.osm_type,
        id: Number(r.osm_id),
        lat: Number(r.lat),
        lon: Number(r.lon),
        tags: {
          name: placeName,
          phone: extra.phone || extra['contact:phone'] || '',
          website: extra.website || extra['contact:website'] || '',
          'contact:instagram': extra['contact:instagram'] || extra.instagram || '',
          'addr:street': addr.road || '',
          'addr:housenumber': addr.house_number || '',
          'addr:suburb': addr.suburb || addr.neighbourhood || '',
          'addr:city': addr.city || addr.town || addr.municipality || city || '',
        },
      };
    });

  return parseOsmResults(elements, niche, city);
}

const cache = new Map<string, { expires: number; data: MapsProspect[] }>();
let pending: Promise<unknown> | null = null;
let nextRequest = 0;
export async function searchOpenStreetMap(niche: string, city: string, count: number, fetchImpl: typeof fetch = fetch, area?: MapSearchArea) {
  const query = buildOsmQuery(niche, city, count, area);
  const hit = cache.get(query); if (hit && hit.expires > Date.now()) return hit.data;
  if (pending || Date.now() < nextRequest) throw new OsmError('A busca pública está ocupada. Aguarde 5 segundos antes de tentar novamente.', 429);
  const job = (async () => {
    nextRequest = Date.now() + 3000;
    const endpoints = process.env.OSM_OVERPASS_URL ? [process.env.OSM_OVERPASS_URL] : [
      'https://maps.vk.com/osm/tools/overpass/api/interpreter',
      'https://overpass-api.de/api/interpreter',
      'https://overpass.private.coffee/api/interpreter',
    ];
    let body: any;
    for (const endpoint of endpoints) {
      try {
        const timeoutMs = endpoint.includes('maps.vk.com') ? 7000 : 12000;
        const response = await fetchImpl(`${endpoint}?data=${encodeURIComponent(query)}`, { headers: { 'Accept': 'application/json', 'User-Agent': 'AdLeadCRM/1.0 (+https://adleadcrm.vercel.app)' }, signal: AbortSignal.timeout(timeoutMs) });
        if (response.status === 429) { console.warn('OpenStreetMap provider rate limited', new URL(endpoint).hostname); continue; }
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

    let data: MapsProspect[] = body ? parseOsmResults(body.elements, niche, city) : [];
    if (data.length === 0) {
      try {
        const photonData = await searchPhotonFallback(niche, city, count, fetchImpl, area);
        if (photonData.length > 0) data = photonData;
      } catch {
        console.warn('OpenStreetMap Photon fallback unavailable');
      }
    }
    if (data.length === 0) {
      try {
        const nominatimData = await searchNominatimFallback(niche, city, count, fetchImpl, area);
        if (nominatimData.length > 0) data = nominatimData;
      } catch {
        console.warn('OpenStreetMap Nominatim fallback unavailable');
      }
    }

    if (!body && data.length === 0) {
      throw new OsmError('Os servidores públicos do OpenStreetMap estão temporariamente indisponíveis. Tente novamente em instantes ou configure SERPER_API_KEY (2.500 buscas grátis do Google Maps).');
    }

    if (cache.size >= 100) cache.delete(cache.keys().next().value!);
    cache.set(query, { expires: Date.now() + 15 * 60 * 1000, data });
    return data;
  })();
  pending = job;
  try { return await job; } finally { pending = null; }
}
