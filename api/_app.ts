import { searchOpenStreetMap, OsmError } from './_openstreetmap.js';
import type { MapSearchArea } from '../src/types.js';
import express, { Express, Request, Response, NextFunction } from 'express';
import cookieParser from 'cookie-parser';
import dns from 'node:dns/promises';
import net from 'node:net';
import { GoogleGenAI } from '@google/genai';
import { createClient, SupabaseClient } from '@supabase/supabase-js';

export interface GroundingSource {
  title: string;
  url: string;
}

export function parseMapSearchArea(raw: any): MapSearchArea | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  if (raw.type === 'circle') {
    const lat = Number(raw.lat);
    const lng = Number(raw.lng);
    const radiusMeters = Number(raw.radiusMeters);
    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      Math.abs(lat) > 90 ||
      Math.abs(lng) > 180
    ) {
      return undefined;
    }
    return {
      type: 'circle',
      lat,
      lng,
      radiusMeters: Math.min(25000, Math.max(200, Math.round(Number.isFinite(radiusMeters) ? radiusMeters : 2000))),
    };
  }
  if (raw.type === 'bounds') {
    const south = Number(raw.south);
    const west = Number(raw.west);
    const north = Number(raw.north);
    const east = Number(raw.east);
    if (
      !Number.isFinite(south) ||
      !Number.isFinite(west) ||
      !Number.isFinite(north) ||
      !Number.isFinite(east) ||
      south >= north ||
      west >= east ||
      Math.abs(south) > 90 ||
      Math.abs(north) > 90 ||
      Math.abs(west) > 180 ||
      Math.abs(east) > 180
    ) {
      return undefined;
    }
    return { type: 'bounds', south, west, north, east };
  }
  return undefined;
}

function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function isPointInsideArea(lat: number | undefined, lng: number | undefined, area?: MapSearchArea): boolean {
  if (!area || typeof lat !== 'number' || typeof lng !== 'number') return true;
  if (area.type === 'bounds') {
    return lat >= area.south && lat <= area.north && lng >= area.west && lng <= area.east;
  }
  return haversineMeters(area.lat, area.lng, lat, lng) <= area.radiusMeters;
}

// Clean env var helper (trims accidental whitespace or surrounding quotes)
export const cleanEnv = (val?: string): string =>
  (val || '').trim().replace(/^["']|["']$/g, '');

export function getGoogleApiKey(): string {
  const key = cleanEnv(
    process.env.GEMINI_API_KEY ||
      process.env.GOOGLE_API_KEY ||
      process.env.GOOGLE_GENERATIVE_AI_API_KEY ||
      process.env.GOOGLE_GEMINI_API_KEY ||
      process.env.GOOGLE_AI_API_KEY
  );
  if (!key || key.includes('your_gemini_api_key') || key.includes('placeholder')) {
    return '';
  }
  return key;
}

export function getGoogleMapsApiKey(): string {
  const key = cleanEnv(process.env.GOOGLE_MAPS_API_KEY || process.env.VITE_GOOGLE_MAPS_API_KEY);
  if (!key || key.includes('your_google_maps') || key.includes('placeholder')) {
    return '';
  }
  return key;
}

// Browser-safe Maps JS API key (only reads VITE_GOOGLE_MAPS_API_KEY, never server-only secrets)
export function getPublicGoogleMapsApiKey(): string {
  const key = cleanEnv(process.env.VITE_GOOGLE_MAPS_API_KEY);
  if (!key || key.includes('your_google_maps') || key.includes('placeholder')) {
    return '';
  }
  return key;
}

export function getSerperApiKey(): string {
  const key = cleanEnv(
    process.env.SERPER_API_KEY ||
      process.env.SERPER_KEY ||
      process.env.SERPER_DEV_API_KEY ||
      process.env.SERPER_TOKEN
  );
  if (!key || key.includes('your_serper') || key.includes('placeholder')) {
    return '';
  }
  return key;
}

export function getApifyToken(): string {
  const key = cleanEnv(process.env.APIFY_TOKEN || process.env.APIFY_API_TOKEN);
  if (!key || key.includes('your_apify') || key.includes('placeholder')) {
    return '';
  }
  return key;
}

export function parseMetaAdLibraryUrl(rawInput?: string): {
  isMetaAdLibraryUrl: boolean;
  adId: string;
  pageId: string;
  searchQuery: string;
  country: string;
  normalizedUrl: string;
} {
  const trimmed = String(rawInput || '').trim();
  if (!trimmed) {
    return { isMetaAdLibraryUrl: false, adId: '', pageId: '', searchQuery: '', country: 'BR', normalizedUrl: '' };
  }
  if (/^\d{8,22}$/.test(trimmed)) {
    return {
      isMetaAdLibraryUrl: true,
      adId: trimmed,
      pageId: '',
      searchQuery: '',
      country: 'BR',
      normalizedUrl: `https://www.facebook.com/ads/library/?id=${trimmed}`,
    };
  }
  try {
    const parsed = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
    const isMetaHost =
      /(^|\.)facebook\.com$/i.test(parsed.hostname) && parsed.pathname.includes('/ads/library');
    if (!isMetaHost) {
      return { isMetaAdLibraryUrl: false, adId: '', pageId: '', searchQuery: '', country: 'BR', normalizedUrl: trimmed };
    }
    const adId = (parsed.searchParams.get('id') || '').trim();
    const pageId = (parsed.searchParams.get('view_all_page_id') || '').trim();
    const searchQuery = (parsed.searchParams.get('q') || '').trim();
    const country = (parsed.searchParams.get('country') || 'BR').trim().toUpperCase();
    return {
      isMetaAdLibraryUrl: true,
      adId,
      pageId,
      searchQuery,
      country,
      normalizedUrl: parsed.toString(),
    };
  } catch {
    return { isMetaAdLibraryUrl: false, adId: '', pageId: '', searchQuery: '', country: 'BR', normalizedUrl: trimmed };
  }
}

async function searchWebViaSerper(
  query: string,
  num = 8
): Promise<Array<{ title: string; link: string; snippet: string }>> {
  const serperKey = getSerperApiKey();
  if (!serperKey || !query.trim()) return [];
  try {
    const res = await withTimeout(
      fetch('https://google.serper.dev/search', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-API-KEY': serperKey,
        },
        body: JSON.stringify({ q: query.trim(), gl: 'br', hl: 'pt-br', num }),
      }),
      12000
    );
    if (!res.ok) return [];
    const payload: any = await res.json().catch(() => ({}));
    const organic = Array.isArray(payload?.organic) ? payload.organic : [];
    return organic
      .filter((item: any) => item?.title && item?.link)
      .map((item: any) => ({
        title: String(item.title).trim(),
        link: String(item.link).trim(),
        snippet: String(item.snippet || '').trim(),
      }));
  } catch {
    return [];
  }
}

async function fetchMetaAdLibraryViaApify(adLibraryUrl: string, maxItems = 8): Promise<any[]> {
  const token = getApifyToken();
  if (!token || !adLibraryUrl) return [];
  const actorId =
    cleanEnv(process.env.APIFY_META_ADS_ACTOR) || 'curious_coder~facebook-ads-library-scraper';
  try {
    const res = await withTimeout(
      fetch(
        `https://api.apify.com/v2/acts/${encodeURIComponent(actorId)}/run-sync-get-dataset-items?token=${encodeURIComponent(token)}&timeout=45&memory=1024`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            urls: [{ url: adLibraryUrl }],
            count: Math.min(20, Math.max(1, maxItems)),
            scrapeAdDetails: true,
          }),
        }
      ),
      48000
    );
    if (!res.ok) return [];
    const items: any = await res.json().catch(() => []);
    return Array.isArray(items) ? items : [];
  } catch {
    return [];
  }
}

export function getMetaAdLibraryToken(): string {
  const key = cleanEnv(
    process.env.META_AD_LIBRARY_TOKEN ||
      process.env.META_ACCESS_TOKEN ||
      process.env.FACEBOOK_ACCESS_TOKEN
  );
  if (!key || key.includes('your_meta') || key.includes('placeholder')) {
    return '';
  }
  return key;
}

async function fetchOfficialMetaAdLibrary(params: {
  searchTerms?: string;
  pageIds?: string;
  country?: string;
  limit?: number;
}): Promise<{ ads: any[]; adTypeUsed?: string; error?: string }> {
  const token = getMetaAdLibraryToken();
  if (!token) return { ads: [] };

  const country = (params.country || 'BR').toUpperCase();
  const limit = Math.min(20, Math.max(1, params.limit || 10));
  const fields = [
    'id',
    'ad_creation_time',
    'ad_delivery_start_time',
    'ad_delivery_stop_time',
    'ad_snapshot_url',
    'ad_creative_bodies',
    'ad_creative_link_titles',
    'ad_creative_link_captions',
    'page_id',
    'page_name',
    'publisher_platforms',
    'spend',
    'impressions',
    'bylines',
  ].join(',');

  // Official Meta Graph API: try ALL first, then fall back to POLITICAL_AND_ISSUE_ADS for non-EU countries
  const adTypes = ['ALL', 'POLITICAL_AND_ISSUE_ADS'];
  let lastMetaError = '';

  for (const adType of adTypes) {
    const qs = new URLSearchParams({
      access_token: token,
      ad_reached_countries: JSON.stringify([country]),
      ad_active_status: 'ACTIVE',
      ad_type: adType,
      fields,
      limit: String(limit),
    });
    if (params.searchTerms) qs.set('search_terms', params.searchTerms);
    if (params.pageIds) qs.set('search_page_ids', params.pageIds);

    try {
      const res = await withTimeout(
        fetch(`https://graph.facebook.com/v21.0/ads_archive?${qs.toString()}`, {
          headers: { Accept: 'application/json' },
        }),
        15000
      );
      const payload: any = await res.json().catch(() => ({}));
      if (res.ok && Array.isArray(payload?.data)) {
        return { ads: payload.data, adTypeUsed: adType };
      }
      lastMetaError = payload?.error?.message || `Meta Graph API HTTP ${res.status}`;
    } catch (err: any) {
      lastMetaError = err?.message || 'Erro de conexão com Meta Graph API';
    }
  }

  return { ads: [], error: lastMetaError };
}

export function getWhatsAppGatewayConfig():
  | { provider: 'evolution'; baseUrl: string; apiKey: string; instance: string }
  | { provider: 'zapi'; instanceId: string; token: string; clientToken: string }
  | { provider: 'none' } {
  const evoUrl = cleanEnv(process.env.EVOLUTION_API_URL).replace(/\/+$/, '');
  const evoKey = cleanEnv(process.env.EVOLUTION_API_KEY);
  const evoInstance = cleanEnv(process.env.EVOLUTION_INSTANCE) || 'adleadcrm';
  if (evoUrl && evoKey && /^https?:\/\//i.test(evoUrl)) {
    return { provider: 'evolution', baseUrl: evoUrl, apiKey: evoKey, instance: evoInstance };
  }

  const zapiId = cleanEnv(process.env.ZAPI_INSTANCE_ID);
  const zapiToken = cleanEnv(process.env.ZAPI_TOKEN);
  const zapiClientToken = cleanEnv(process.env.ZAPI_CLIENT_TOKEN);
  if (zapiId && zapiToken) {
    return { provider: 'zapi', instanceId: zapiId, token: zapiToken, clientToken: zapiClientToken };
  }

  return { provider: 'none' };
}

const NON_OWN_WEBSITE_HOSTS =
  /(^|\.)(instagram\.com|wa\.me|whatsapp\.com|facebook\.com|fb\.com|fb\.me|linktr\.ee|linktree\.com|bio\.link|beacons\.ai|carrd\.co|taplink\.cc|lnk\.bio|msha\.ke|allmylinks\.com|bit\.ly|tinyurl\.com|cutt\.ly|tiktok\.com|youtube\.com|youtu\.be|ifood\.com\.br|anota\.ai|goomer\.app|booksy\.com|trinks\.com|canva\.site|sites\.google\.com|business\.site|wixsite\.com|linksinsta\.me|linkbio\.co|linkme\.bio|instabio\.cc)$/i;

export function hasOwnWebsite(site?: string): boolean {
  if (!site || !site.trim()) return false;
  try {
    const normalized = site.startsWith('http') ? site.trim() : `https://${site.trim()}`;
    const host = new URL(normalized).hostname.replace(/^www\./i, '').toLowerCase();
    return Boolean(host && !NON_OWN_WEBSITE_HOSTS.test(host));
  } catch {
    return false;
  }
}

export function extractInstagramFromUrl(rawUrl?: string): { socialHandle: string; socialUrl: string } {
  if (!rawUrl) return { socialHandle: '', socialUrl: '' };
  const match = rawUrl.match(
    /https?:\/\/(?:www\.)?instagram\.com\/([a-zA-Z0-9._]{2,30})(?:[/?#]|$)/i
  );
  if (!match) return { socialHandle: '', socialUrl: '' };
  const handle = match[1].replace(/\/$/, '').trim();
  const ignored = new Set([
    'p',
    'reel',
    'reels',
    'explore',
    'accounts',
    'stories',
    'tv',
    'share',
    'sharer',
    'about',
    'legal',
  ]);
  if (!handle || ignored.has(handle.toLowerCase())) {
    return { socialHandle: '', socialUrl: '' };
  }
  return {
    socialHandle: `@${handle}`,
    socialUrl: `https://www.instagram.com/${handle}/`,
  };
}

export function isPrivateOrReservedIp(ip: string): boolean {
  const normalized = ip.replace(/^::ffff:/i, '');
  const version = net.isIP(normalized);
  if (version === 4) {
    const parts = normalized.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  if (version === 6) {
    const lower = normalized.toLowerCase();
    if (
      lower === '::1' ||
      lower === '::' ||
      lower.startsWith('fc') ||
      lower.startsWith('fd') ||
      lower.startsWith('fe8') ||
      lower.startsWith('fe9') ||
      lower.startsWith('fea') ||
      lower.startsWith('feb')
    ) {
      return true;
    }
    return false;
  }
  return true;
}

export async function isSafePublicUrl(rawUrl: string): Promise<URL | null> {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    if (
      !host ||
      host === 'localhost' ||
      host.endsWith('.local') ||
      host.endsWith('.internal')
    ) {
      return null;
    }
    if (net.isIP(host)) {
      return isPrivateOrReservedIp(host) ? null : parsed;
    }
    const resolved = await dns.lookup(host, { all: true });
    if (!resolved.length) return null;
    for (const entry of resolved) {
      if (isPrivateOrReservedIp(entry.address)) return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

const IGNORED_IG_SEGMENTS = new Set([
  'p',
  'reel',
  'reels',
  'explore',
  'accounts',
  'stories',
  'tv',
  'share',
  'sharer',
  'about',
  'legal',
  'developer',
  'directory',
]);

function extractPhoneFromUrl(url?: string): string {
  if (!url) return '';
  const waDirect = url.match(/(?:wa\.me\/|whatsapp\.com\/send\?[^#]*phone=)\+?(\d{10,15})/i);
  if (waDirect?.[1]) {
    const digits = waDirect[1];
    return digits.startsWith('55') ? `+${digits}` : `+55${digits}`;
  }
  return '';
}

function extractPhoneFromHtml(html: string): string {
  const waMatch = html.match(
    /(?:https?:\/\/)?(?:wa\.me\/|api\.whatsapp\.com\/send\?[^"'\s<>]*phone=|web\.whatsapp\.com\/send\?[^"'\s<>]*phone=)\+?(\d{10,15})/i
  );
  if (waMatch?.[1]) {
    const digits = waMatch[1];
    return digits.startsWith('55') ? `+${digits}` : `+55${digits}`;
  }
  const telMatch = html.match(/href=["']tel:([^"']{8,24})["']/i);
  if (telMatch?.[1]) {
    const cleaned = telMatch[1].replace(/[^\d+()\-\s]/g, '').trim();
    if (cleaned.replace(/\D/g, '').length >= 10) return cleaned;
  }
  return '';
}

async function detectSocialFromWebsite(
  websiteUrl?: string
): Promise<{ socialHandle: string; socialUrl: string; phone: string }> {
  const directPhone = extractPhoneFromUrl(websiteUrl);
  if (!websiteUrl) return { socialHandle: '', socialUrl: '', phone: '' };
  let currentUrl = await isSafePublicUrl(websiteUrl);
  if (!currentUrl) return { socialHandle: '', socialUrl: '', phone: directPhone };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);

  try {
    let res: globalThis.Response | null = null;
    for (let hop = 0; hop < 3; hop++) {
      res = await fetch(currentUrl.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          Accept: 'text/html,application/xhtml+xml',
        },
      });
      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get('location');
        if (!loc) return { socialHandle: '', socialUrl: '', phone: directPhone };
        const resolved = new URL(loc, currentUrl).toString();
        const nextSafe = await isSafePublicUrl(resolved);
        if (!nextSafe) return { socialHandle: '', socialUrl: '', phone: directPhone };
        currentUrl = nextSafe;
        continue;
      }
      break;
    }

    if (!res || !res.ok) return { socialHandle: '', socialUrl: '', phone: directPhone };
    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('text/html') && !ct.includes('application/xhtml')) {
      return { socialHandle: '', socialUrl: '', phone: directPhone };
    }

    const html = (await res.text()).slice(0, 180000);
    const detectedPhone = directPhone || extractPhoneFromHtml(html);

    const igRegex =
      /(?:https?:\/\/)?(?:www\.)?(?:instagram\.com|instagr\.am)\/([a-zA-Z0-9._]{2,30})(?:[/?#"'\s<]|$)/gi;
    let match: RegExpExecArray | null;
    while ((match = igRegex.exec(html)) !== null) {
      const candidate = match[1].replace(/\/$/, '').trim();
      if (candidate && !IGNORED_IG_SEGMENTS.has(candidate.toLowerCase())) {
        return {
          socialHandle: `@${candidate}`,
          socialUrl: `https://www.instagram.com/${candidate}/`,
          phone: detectedPhone,
        };
      }
    }
    return { socialHandle: '', socialUrl: '', phone: detectedPhone };
  } catch {
    return { socialHandle: '', socialUrl: '', phone: directPhone };
  } finally {
    clearTimeout(timer);
  }
}

export function getSupabaseConfig() {
  const rawSupabaseUrl = cleanEnv(
    process.env.VITE_SUPABASE_URL ||
      process.env.NEXT_PUBLIC_SUPABASE_URL ||
      process.env.SUPABASE_URL
  );
  const rawSupabaseAnonKey = cleanEnv(
    process.env.VITE_SUPABASE_ANON_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
      process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
      process.env.SUPABASE_ANON_KEY ||
      process.env.SUPABASE_PUBLISHABLE_KEY
  );
  const supabaseServiceRole = cleanEnv(process.env.SUPABASE_SERVICE_ROLE_KEY);

  const isRealSupabaseConfigured = Boolean(
    rawSupabaseUrl &&
      rawSupabaseUrl.startsWith('https://') &&
      !rawSupabaseUrl.includes('your-project-id') &&
      !rawSupabaseUrl.includes('placeholder') &&
      rawSupabaseAnonKey &&
      !rawSupabaseAnonKey.includes('placeholder') &&
      !rawSupabaseAnonKey.includes('your-anon-key')
  );

  return {
    rawSupabaseUrl,
    rawSupabaseAnonKey,
    supabaseServiceRole,
    isRealSupabaseConfigured,
  };
}

let cachedAiKey = '';
let cachedAiClient: GoogleGenAI | null = null;

function getGoogleAiClient(): GoogleGenAI | null {
  const key = getGoogleApiKey();
  if (!key) return null;
  if (cachedAiClient && cachedAiKey === key) return cachedAiClient;

  try {
    cachedAiClient = new GoogleGenAI({ apiKey: key });
    cachedAiKey = key;
    return cachedAiClient;
  } catch (err) {
    console.warn('Failed to initialize GoogleGenAI:', err);
    return null;
  }
}

let cachedSupabaseKey = '';
let cachedSupabaseServer: SupabaseClient | null = null;

function getSupabaseServer(): SupabaseClient | null {
  const { rawSupabaseUrl, rawSupabaseAnonKey, supabaseServiceRole, isRealSupabaseConfigured } =
    getSupabaseConfig();
  if (!isRealSupabaseConfigured) return null;

  const cacheSig = `${rawSupabaseUrl}|${supabaseServiceRole || rawSupabaseAnonKey}`;
  if (cachedSupabaseServer && cachedSupabaseKey === cacheSig) {
    return cachedSupabaseServer;
  }

  try {
    cachedSupabaseServer = createClient(rawSupabaseUrl, supabaseServiceRole || rawSupabaseAnonKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
    cachedSupabaseKey = cacheSig;
    return cachedSupabaseServer;
  } catch (err) {
    console.warn('Failed to initialize Supabase server client:', err);
    return null;
  }
}

// Timeout wrapper to guarantee bounded response time
function withTimeout<T>(promise: Promise<T>, timeoutMs = 45000): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) =>
      setTimeout(() => reject(new Error(`Timeout after ${timeoutMs}ms`)), timeoutMs)
    ),
  ]);
}

// Bulletproof JSON Extractor from model output
export function extractJsonFromText(text: string): any {
  if (!text) return null;
  try {
    return JSON.parse(text.trim());
  } catch {}

  const jsonBlock = text.match(/```(?:json)?\s*([\s\S]*?)\s*```/);
  if (jsonBlock && jsonBlock[1]) {
    try {
      return JSON.parse(jsonBlock[1].trim());
    } catch {}
  }

  const firstBrace = text.indexOf('{');
  const lastBrace = text.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    try {
      return JSON.parse(text.slice(firstBrace, lastBrace + 1));
    } catch {}
  }

  const firstBracket = text.indexOf('[');
  const lastBracket = text.lastIndexOf(']');
  if (firstBracket !== -1 && lastBracket > firstBracket) {
    try {
      return JSON.parse(text.slice(firstBracket, lastBracket + 1));
    } catch {}
  }

  return null;
}

function extractGroundingSources(response: any): GroundingSource[] {
  const chunks = response?.candidates?.[0]?.groundingMetadata?.groundingChunks;
  if (!Array.isArray(chunks)) return [];

  const seen = new Set<string>();
  const sources: GroundingSource[] = [];

  for (const chunk of chunks) {
    const uri = chunk?.web?.uri;
    const title = chunk?.web?.title || uri;
    if (typeof uri === 'string' && uri.startsWith('http') && !seen.has(uri)) {
      seen.add(uri);
      sources.push({ title: String(title), url: uri });
    }
  }

  return sources.slice(0, 8);
}

class GoogleApiError extends Error {
  status: number;
  constructor(message: string, status = 502) {
    super(message);
    this.status = status;
  }
}

function classifyGoogleError(err: any): GoogleApiError {
  const rawMsg = String(err?.message || err || '');
  const lower = rawMsg.toLowerCase();
  const statusCode = Number(err?.status || err?.statusCode || 0);

  if (
    statusCode === 401 ||
    statusCode === 403 ||
    lower.includes('api_key_invalid') ||
    lower.includes('api key not valid') ||
    lower.includes('permission_denied') ||
    lower.includes('unauthorized')
  ) {
    return new GoogleApiError(
      'Token da API do Google (GEMINI_API_KEY / GOOGLE_API_KEY) inválido ou sem permissão. Verifique a chave no Google AI Studio e nas variáveis de ambiente da Vercel.',
      401
    );
  }

  if (
    statusCode === 429 ||
    lower.includes('resource_exhausted') ||
    lower.includes('quota') ||
    lower.includes('rate limit')
  ) {
    return new GoogleApiError(
      'Limite de cota da API do Google atingido (HTTP 429). Aguarde alguns instantes ou verifique o plano da sua chave no Google AI Studio.',
      429
    );
  }

  if (lower.includes('timeout')) {
    return new GoogleApiError(
      'A consulta no Google demorou mais que o esperado. Tente novamente com um termo mais específico.',
      504
    );
  }

  return new GoogleApiError(
    `Erro ao consultar a API do Google Gemini: ${rawMsg.slice(0, 220)}`,
    502
  );
}

function getCandidateModels(useGoogleSearch = false): string[] {
  const configured = cleanEnv(process.env.GEMINI_MODEL);
  // On Google AI Studio Free Tier, Grounding with Google Search is available on
  // gemini-2.5-flash-lite (up to 500 RPD free), while Gemini 3.x grounding requires billing.
  const defaults = useGoogleSearch
    ? [
        'gemini-2.5-flash-lite',
        'gemini-2.5-flash',
        'gemini-3.8-flash',
        'gemini-3.5-flash-lite',
      ]
    : [
        'gemini-2.5-flash',
        'gemini-2.5-flash-lite',
        'gemini-3.8-flash',
        'gemini-3.5-flash-lite',
      ];
  const candidates = configured ? [configured, ...defaults] : defaults;
  return Array.from(new Set(candidates.filter(Boolean)));
}

async function generateWithGoogleAI(options: {
  prompt: string;
  useGoogleSearch?: boolean;
  jsonResponse?: boolean;
  timeoutMs?: number;
}): Promise<{ text: string; sources: GroundingSource[]; modelUsed: string }> {
  const ai = getGoogleAiClient();
  if (!ai) {
    throw new GoogleApiError(
      'Token do Google não configurado no servidor. Defina a variável de ambiente GEMINI_API_KEY (ou GOOGLE_API_KEY) na Vercel e faça um novo deploy.',
      503
    );
  }

  const models = getCandidateModels(Boolean(options.useGoogleSearch));
  let lastError: any = null;

  for (const model of models) {
    try {
      const config: Record<string, any> = {};
      if (options.useGoogleSearch) {
        config.tools = [{ googleSearch: {} }];
      } else if (options.jsonResponse) {
        config.responseMimeType = 'application/json';
      }

      const response = await withTimeout(
        ai.models.generateContent({
          model,
          contents: options.prompt,
          config,
        }),
        options.timeoutMs ?? 45000
      );

      const text = response.text?.trim() || '';
      if (!text) {
        throw new Error(`Resposta vazia do modelo ${model}`);
      }

      return {
        text,
        sources: extractGroundingSources(response),
        modelUsed: model,
      };
    } catch (err: any) {
      lastError = err;
      const classified = classifyGoogleError(err);
      // Only abort immediately when the API key itself is invalid (401).
      // On 429 (per-model quota / free-tier grounding restriction), continue trying other models!
      if (classified.status === 401) {
        throw classified;
      }
      console.warn(
        `Google Gemini call failed on model ${model} (status ${classified.status}), trying next fallback:`,
        err?.message || err
      );
    }
  }

  throw classifyGoogleError(lastError);
}

// Server-side Authentication & Session Middleware
// Strictly validates Supabase Auth access tokens on all protected API routes
async function requireAuth(req: Request, res: Response, next: NextFunction) {
  try {
    const supabaseServer = getSupabaseServer();
    if (!supabaseServer) {
      return res.status(503).json({
        error:
          'Serviço de autenticação Supabase não configurado no servidor. Defina SUPABASE_URL e SUPABASE_ANON_KEY (ou VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY) nas variáveis de ambiente da Vercel.',
      });
    }

    const authHeader = req.headers.authorization;
    let token = '';

    if (authHeader && authHeader.startsWith('Bearer ')) {
      token = authHeader.substring(7).trim();
    } else if (req.cookies && req.cookies['sb-access-token']) {
      token = String(req.cookies['sb-access-token']).trim();
    }

    if (!token) {
      return res.status(401).json({ error: 'Autenticação necessária. Faça login novamente.' });
    }

    const {
      data: { user },
      error,
    } = await supabaseServer.auth.getUser(token);
    if (error || !user) {
      return res.status(401).json({ error: 'Sessão inválida ou expirada. Faça login novamente.' });
    }

    (req as any).userId = user.id;
    return next();
  } catch {
    return res.status(401).json({ error: 'Falha ao validar autenticação.' });
  }
}

export function mountApiRoutes(
  app: Express,
  options: { includePublicConfig?: boolean } = {}
) {
  const { includePublicConfig = true } = options;

  app.use(express.json({ limit: '2mb' }));
  app.use(cookieParser());

  // Public health endpoint
  app.get('/api/health', (_req, res) => {
    const { isRealSupabaseConfigured } = getSupabaseConfig();
    const googleConfigured = Boolean(getGoogleApiKey());
    const mapsConfigured = Boolean(getGoogleMapsApiKey());
    const mapsBrowserConfigured = Boolean(getPublicGoogleMapsApiKey());
    const serperConfigured = Boolean(getSerperApiKey());
    const apifyConfigured = Boolean(getApifyToken());
    const metaAdLibraryConfigured = Boolean(getMetaAdLibraryToken());
    const waGateway = getWhatsAppGatewayConfig();
    res.json({
      status: 'ok',
      mapsSearchProvider: 'openstreetmap',
      supabaseConfigured: isRealSupabaseConfigured,
      geminiConfigured: googleConfigured,
      googleTokenConfigured: googleConfigured,
      googleMapsConfigured: mapsConfigured,
      googleMapsBrowserConfigured: mapsBrowserConfigured,
      serperConfigured,
      apifyConfigured,
      metaAdLibraryConfigured,
      whatsAppGateway: waGateway.provider,
      osmAvailable: true,
      geminiModel: getCandidateModels(false)[0],
      geminiSearchModel: getCandidateModels(true)[0],
      timestamp: new Date().toISOString(),
    });
  });

  // Approximate caller city/coordinates via Vercel Edge geo headers (fallback when browser GPS is blocked)
  app.get('/api/geo/me', (req, res) => {
    const pickHeader = (name: string) => {
      const val = req.headers[name];
      return Array.isArray(val) ? val[0] : val || '';
    };
    const lat = Number(pickHeader('x-vercel-ip-latitude'));
    const lng = Number(pickHeader('x-vercel-ip-longitude'));
    let cityName = '';
    try {
      cityName = decodeURIComponent(String(pickHeader('x-vercel-ip-city')).replace(/\+/g, ' ')).trim();
    } catch {
      cityName = String(pickHeader('x-vercel-ip-city')).trim();
    }
    const region = String(pickHeader('x-vercel-ip-country-region')).trim();

    if (!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)) {
      return res.json({ available: false });
    }
    return res.json({
      available: true,
      latitude: lat,
      longitude: lng,
      city: cityName && region ? `${cityName}, ${region}` : cityName,
    });
  });

  if (includePublicConfig) {
    // Public client configuration (exposes ONLY browser-safe Supabase URL/anon key & VITE Maps JS key)
    app.get('/api/config/public', (_req, res) => {
      const { rawSupabaseUrl, rawSupabaseAnonKey, isRealSupabaseConfigured } = getSupabaseConfig();
      res.json({
        supabaseUrl: isRealSupabaseConfigured ? rawSupabaseUrl : '',
        supabaseAnonKey: isRealSupabaseConfigured ? rawSupabaseAnonKey : '',
        googleMapsApiKey: getPublicGoogleMapsApiKey(),
        configured: isRealSupabaseConfigured,
      });
    });
  }

  // Protected: Session check
  app.get('/api/auth/me', requireAuth, (req, res) => {
    res.json({
      authenticated: true,
      userId: (req as any).userId,
    });
  });

  // Protected: Real WhatsApp Gateway Status (Evolution API v2 or Z-API)
  app.get('/api/whatsapp/status', requireAuth, async (_req, res) => {
    const gw = getWhatsAppGatewayConfig();
    if (gw.provider === 'none') {
      return res.json({
        configured: false,
        provider: 'none',
        status: 'disconnected',
      });
    }

    try {
      if (gw.provider === 'evolution') {
        const resp = await withTimeout(
          fetch(`${gw.baseUrl}/instance/connectionState/${encodeURIComponent(gw.instance)}`, {
            headers: { apikey: gw.apiKey, Accept: 'application/json' },
          }),
          10000
        );
        const data: any = await resp.json().catch(() => ({}));
        const rawState = String(
          data?.instance?.state || data?.state || (resp.status === 404 ? 'close' : '')
        ).toLowerCase();
        const status =
          rawState === 'open'
            ? 'connected'
            : rawState === 'connecting'
            ? 'connecting'
            : 'disconnected';
        return res.json({
          configured: true,
          provider: 'evolution',
          status,
          instanceName: gw.instance,
          phoneNumber: data?.instance?.ownerJid
            ? `+${String(data.instance.ownerJid).replace(/@.*/, '')}`
            : '',
        });
      }

      // Z-API status
      const zHeaders: Record<string, string> = { Accept: 'application/json' };
      if (gw.clientToken) zHeaders['Client-Token'] = gw.clientToken;
      const resp = await withTimeout(
        fetch(`https://api.z-api.io/instances/${gw.instanceId}/token/${gw.token}/status`, {
          headers: zHeaders,
        }),
        10000
      );
      const data: any = await resp.json().catch(() => ({}));
      return res.json({
        configured: true,
        provider: 'zapi',
        status: data?.connected ? 'connected' : 'disconnected',
        instanceName: gw.instanceId,
        phoneNumber: data?.phone || '',
      });
    } catch (err: any) {
      return res.status(502).json({
        error: `Não foi possível consultar o gateway WhatsApp: ${err?.message || 'sem resposta'}`,
      });
    }
  });

  // Protected: Generate Real WhatsApp QR Code (Evolution API v2 or Z-API)
  app.post('/api/whatsapp/qr', requireAuth, async (_req, res) => {
    const gw = getWhatsAppGatewayConfig();
    if (gw.provider === 'none') {
      return res.status(503).json({
        error:
          'Gateway WhatsApp não configurado na Vercel. Adicione EVOLUTION_API_URL + EVOLUTION_API_KEY (+ EVOLUTION_INSTANCE) ou ZAPI_INSTANCE_ID + ZAPI_TOKEN nas variáveis de ambiente.',
      });
    }

    try {
      if (gw.provider === 'evolution') {
        const headers = {
          apikey: gw.apiKey,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        };

        let connectRes = await withTimeout(
          fetch(`${gw.baseUrl}/instance/connect/${encodeURIComponent(gw.instance)}`, {
            method: 'GET',
            headers,
          }),
          15000
        );

        // If instance does not exist yet in Evolution API, create it automatically
        if (connectRes.status === 404) {
          const createRes = await withTimeout(
            fetch(`${gw.baseUrl}/instance/create`, {
              method: 'POST',
              headers,
              body: JSON.stringify({
                instanceName: gw.instance,
                integration: 'WHATSAPP-BAILEYS',
                qrcode: true,
              }),
            }),
            15000
          );
          const created: any = await createRes.json().catch(() => ({}));
          const createdQr = String(created?.qrcode?.base64 || created?.base64 || '').trim();
          if (createdQr) {
            return res.json({
              provider: 'evolution',
              status: 'connecting',
              qrCodeDataUrl: createdQr.startsWith('data:image')
                ? createdQr
                : `data:image/png;base64,${createdQr}`,
              pairingCode: String(created?.qrcode?.pairingCode || created?.pairingCode || '').trim(),
            });
          }
          connectRes = await withTimeout(
            fetch(`${gw.baseUrl}/instance/connect/${encodeURIComponent(gw.instance)}`, {
              method: 'GET',
              headers,
            }),
            15000
          );
        }

        const data: any = await connectRes.json().catch(() => ({}));
        if (!connectRes.ok) {
          return res.status(502).json({
            error:
              data?.message ||
              data?.error ||
              `Evolution API retornou HTTP ${connectRes.status} ao gerar QR Code.`,
          });
        }

        const state = String(data?.instance?.state || data?.state || '').toLowerCase();
        if (state === 'open') {
          return res.json({
            provider: 'evolution',
            status: 'connected',
            phoneNumber: data?.instance?.ownerJid
              ? `+${String(data.instance.ownerJid).replace(/@.*/, '')}`
              : '',
          });
        }

        const rawBase64 = String(data?.base64 || data?.qrcode?.base64 || '').trim();
        const qrCodeDataUrl = rawBase64
          ? rawBase64.startsWith('data:image')
            ? rawBase64
            : `data:image/png;base64,${rawBase64}`
          : '';

        return res.json({
          provider: 'evolution',
          status: 'connecting',
          qrCodeDataUrl,
          pairingCode: String(data?.pairingCode || data?.qrcode?.pairingCode || '').trim(),
          message: qrCodeDataUrl
            ? undefined
            : 'Instância inicializando na Evolution API. Aguarde 3 segundos e clique em Atualizar QR.',
        });
      }

      // Z-API QR Code
      const zHeaders: Record<string, string> = { Accept: 'application/json' };
      if (gw.clientToken) zHeaders['Client-Token'] = gw.clientToken;
      const resp = await withTimeout(
        fetch(`https://api.z-api.io/instances/${gw.instanceId}/token/${gw.token}/qr-code/image`, {
          headers: zHeaders,
        }),
        15000
      );
      const data: any = await resp.json().catch(() => ({}));
      if (data?.connected) {
        return res.json({ provider: 'zapi', status: 'connected' });
      }
      const rawValue = String(data?.value || '').trim();
      return res.json({
        provider: 'zapi',
        status: 'connecting',
        qrCodeDataUrl: rawValue
          ? rawValue.startsWith('data:image')
            ? rawValue
            : `data:image/png;base64,${rawValue}`
          : '',
      });
    } catch (err: any) {
      return res.status(502).json({
        error: `Erro ao gerar QR Code no gateway WhatsApp: ${err?.message || 'falha de rede'}`,
      });
    }
  });

  // Protected: Disconnect WhatsApp Session
  app.post('/api/whatsapp/logout', requireAuth, async (_req, res) => {
    const gw = getWhatsAppGatewayConfig();
    if (gw.provider === 'none') {
      return res.json({ success: true });
    }
    try {
      if (gw.provider === 'evolution') {
        await withTimeout(
          fetch(`${gw.baseUrl}/instance/logout/${encodeURIComponent(gw.instance)}`, {
            method: 'DELETE',
            headers: { apikey: gw.apiKey },
          }),
          10000
        );
      } else {
        const zHeaders: Record<string, string> = {};
        if (gw.clientToken) zHeaders['Client-Token'] = gw.clientToken;
        await withTimeout(
          fetch(`https://api.z-api.io/instances/${gw.instanceId}/token/${gw.token}/disconnect`, {
            method: 'GET',
            headers: zHeaders,
          }),
          10000
        );
      }
      return res.json({ success: true });
    } catch (err: any) {
      return res.status(502).json({ error: err?.message || 'Falha ao desconectar WhatsApp.' });
    }
  });

  // Protected: Send Real WhatsApp Text Message via Evolution API v2 or Z-API
  app.post('/api/whatsapp/send', requireAuth, async (req, res) => {
    const { phone, text } = req.body || {};
    const cleanText = typeof text === 'string' ? text.trim() : '';
    const digits = String(phone || '').replace(/\D/g, '');
    const normalizedPhone = digits.length >= 10 && digits.length <= 11 ? `55${digits}` : digits;

    if (!normalizedPhone || normalizedPhone.length < 10 || !cleanText) {
      return res.status(400).json({ error: 'Telefone válido e texto da mensagem são obrigatórios.' });
    }

    const gw = getWhatsAppGatewayConfig();
    if (gw.provider === 'none') {
      return res.status(503).json({
        error:
          'Nenhum gateway WhatsApp (Evolution API ou Z-API) configurado na Vercel. Configure o gateway no botão WhatsApp para disparos automáticos.',
      });
    }

    try {
      if (gw.provider === 'evolution') {
        const resp = await withTimeout(
          fetch(`${gw.baseUrl}/message/sendText/${encodeURIComponent(gw.instance)}`, {
            method: 'POST',
            headers: {
              apikey: gw.apiKey,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              number: normalizedPhone,
              text: cleanText,
            }),
          }),
          15000
        );
        const payload: any = await resp.json().catch(() => ({}));
        if (!resp.ok) {
          return res.status(502).json({
            error: payload?.message || `Evolution API retornou HTTP ${resp.status} ao enviar.`,
          });
        }
        return res.json({ success: true, provider: 'evolution' });
      }

      const zHeaders: Record<string, string> = { 'Content-Type': 'application/json' };
      if (gw.clientToken) zHeaders['Client-Token'] = gw.clientToken;
      const resp = await withTimeout(
        fetch(`https://api.z-api.io/instances/${gw.instanceId}/token/${gw.token}/send-text`, {
          method: 'POST',
          headers: zHeaders,
          body: JSON.stringify({ phone: normalizedPhone, message: cleanText }),
        }),
        15000
      );
      const payload: any = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        return res.status(502).json({
          error: payload?.message || `Z-API retornou HTTP ${resp.status} ao enviar.`,
        });
      }
      return res.json({ success: true, provider: 'zapi' });
    } catch (err: any) {
      return res.status(502).json({
        error: `Erro ao enviar mensagem via WhatsApp: ${err?.message || 'falha de rede'}`,
      });
    }
  });

  // Endpoint: Analyze Ad from Meta Ad Library URL / Brand / Copy (Apify + Serper Web + Gemini)
  app.post('/api/analyze-ad', requireAuth, async (req, res) => {
    const { url, rawText, brandName, niche } = req.body || {};

    const cleanUrl = typeof url === 'string' ? url.trim() : '';
    const cleanRawText = typeof rawText === 'string' ? rawText.trim() : '';
    const cleanBrandName = typeof brandName === 'string' ? brandName.trim() : '';
    const cleanNiche = typeof niche === 'string' ? niche.trim() : 'Geral';

    if (!cleanUrl && !cleanRawText && !cleanBrandName) {
      return res.status(400).json({ error: 'Informe a URL do anúncio, texto ou nome da marca.' });
    }

    const parsedMeta = parseMetaAdLibraryUrl(cleanUrl);
    const inferredBrand = cleanBrandName || parsedMeta.searchQuery || '';

    try {
      // 0. Official Meta Ad Library Graph API (if META_AD_LIBRARY_TOKEN is configured on Vercel)
      let officialMetaAd: any = null;
      if (getMetaAdLibraryToken() && (inferredBrand || parsedMeta.pageId)) {
        const metaRes = await fetchOfficialMetaAdLibrary({
          searchTerms: inferredBrand || undefined,
          pageIds: parsedMeta.pageId || undefined,
          country: parsedMeta.country || 'BR',
          limit: 5,
        });
        if (metaRes.ads.length > 0) {
          officialMetaAd =
            (parsedMeta.adId
              ? metaRes.ads.find((a: any) => String(a?.id) === parsedMeta.adId)
              : null) || metaRes.ads[0];
        }
      }

      // 1. Optional real Meta Ad Library extraction via Apify (if APIFY_TOKEN configured)
      let apifyAd: any = officialMetaAd;
      if (!apifyAd && parsedMeta.isMetaAdLibraryUrl && getApifyToken()) {
        const scraped = await fetchMetaAdLibraryViaApify(parsedMeta.normalizedUrl, 1);
        if (scraped.length > 0) apifyAd = scraped[0];
      }

      const apifyBrand = String(
        apifyAd?.pageName || apifyAd?.page_name || apifyAd?.snapshot?.page_name || ''
      ).trim();
      const apifyCopy = String(
        apifyAd?.snapshot?.body?.text ||
          apifyAd?.ad_creative_bodies?.[0] ||
          apifyAd?.body ||
          ''
      ).trim();
      const apifyTitle = String(
        apifyAd?.snapshot?.title ||
          apifyAd?.ad_creative_link_titles?.[0] ||
          apifyAd?.title ||
          ''
      ).trim();
      const apifyStartMs = apifyAd?.ad_delivery_start_time
        ? Date.parse(String(apifyAd.ad_delivery_start_time))
        : apifyAd?.startDate
        ? Date.parse(String(apifyAd.startDate))
        : typeof apifyAd?.start_date === 'number'
        ? apifyAd.start_date * 1000
        : 0;
      const apifyDaysActive =
        apifyStartMs > 0
          ? Math.max(1, Math.round((Date.now() - apifyStartMs) / (24 * 3600 * 1000)))
          : 0;

      const effectiveBrand = apifyBrand || inferredBrand;
      const effectiveCopy = cleanRawText || apifyCopy;

      // 2. Real public web intelligence via Serper (uses existing SERPER_API_KEY, zero Gemini grounding quota)
      const serperSearchQuery = effectiveBrand
        ? `${effectiveBrand} ${cleanNiche !== 'Geral' ? cleanNiche : ''} Brasil`
        : parsedMeta.adId
        ? `"${parsedMeta.adId}" OR "facebook.com/ads/library"`
        : effectiveCopy.slice(0, 80);

      const webResults = await searchWebViaSerper(serperSearchQuery, 6);
      const sources: GroundingSource[] = webResults.slice(0, 6).map((r) => ({
        title: r.title,
        url: r.link,
      }));
      if (parsedMeta.isMetaAdLibraryUrl) {
        sources.unshift({
          title: parsedMeta.adId
            ? `Anúncio Meta Ad Library #${parsedMeta.adId}`
            : 'Biblioteca de Anúncios da Meta',
          url: parsedMeta.normalizedUrl,
        });
      }

      const webContextBlock = webResults
        .map((r, i) => `${i + 1}. ${r.title} (${r.link}) — ${r.snippet}`)
        .join('\n');

      const resolvedBrand =
        effectiveBrand ||
        webResults[0]?.title.split(/[-|–:]/)[0]?.trim() ||
        (parsedMeta.adId ? `Anunciante Meta #${parsedMeta.adId.slice(-6)}` : 'Anunciante');

      // 3. Try Gemini plain JSON analysis (useGoogleSearch: false avoids Free Tier Search Grounding 429!)
      if (getGoogleApiKey()) {
        try {
          const prompt = `Você é um estrategista sênior em Mídia Paga (Meta Ads) e Prospecção B2B via WhatsApp no Brasil.
Analise os dados reais coletados abaixo sobre o anúncio/anunciante e monte uma inteligência comercial objetiva.

Dados coletados:
- URL da Biblioteca de Anúncios: ${parsedMeta.normalizedUrl || cleanUrl || 'N/A'}
- Marca / Anunciante: ${resolvedBrand}
- Nicho / Segmento: ${cleanNiche}
- Título / Headline capturada: ${apifyTitle || 'N/A'}
- Dias ativos detectados: ${apifyDaysActive || 'Não informado'}
- Texto / Copy do Anúncio:
${effectiveCopy || 'Não colado manualmente — baseie-se nos dados públicos coletados abaixo.'}

Resultados públicos da web sobre a marca:
${webContextBlock || 'Nenhum resultado web adicional.'}

Responda ESTRITAMENTE em formato JSON válido (sem markdown fora do JSON):
{
  "brandName": "${resolvedBrand}",
  "headline": "Gancho principal ou proposta de valor detectada",
  "creativeFormat": "Vídeo | Carrossel | Imagem Única",
  "estimatedDaysActive": ${apifyDaysActive || 24},
  "hookAngle": "Dor/Alívio | Oferta Irrecusável | Prova Social | Urgência | Autoridade",
  "targetAudience": "Descrição objetiva do público-alvo",
  "offerSummary": "Resumo fiel da oferta ou serviço",
  "strengths": ["Ponto forte 1", "Ponto forte 2"],
  "weaknessesAndGaps": ["Oportunidade real de melhoria no atendimento/conversão WhatsApp", "Oportunidade 2"],
  "pitchAngle": "Melhor ângulo para abordar o decisor no WhatsApp",
  "recommendedWhatsappMessage": "Mensagem curta, humana e persuasiva para WhatsApp mencionando o anúncio/posicionamento da marca."
}`;

          const { text, modelUsed } = await generateWithGoogleAI({
            prompt,
            useGoogleSearch: false,
            jsonResponse: true,
            timeoutMs: 25000,
          });
          const parsed = extractJsonFromText(text);
          if (parsed && parsed.brandName && parsed.headline) {
            return res.json({
              success: true,
              modelUsed,
              engine: apifyAd ? 'apify+gemini' : webResults.length > 0 ? 'serper+gemini' : 'gemini',
              data: {
                ...parsed,
                estimatedDaysActive: apifyDaysActive || Number(parsed.estimatedDaysActive) || 24,
                strengths: Array.isArray(parsed.strengths) ? parsed.strengths : [],
                weaknessesAndGaps: Array.isArray(parsed.weaknessesAndGaps)
                  ? parsed.weaknessesAndGaps
                  : [],
                sources,
              },
            });
          }
        } catch (aiErr: any) {
          console.warn('Gemini ad analysis unavailable, using structured Serper/Apify intelligence:', aiErr?.message || aiErr);
        }
      }

      // 4. Deterministic real intelligence fallback (when Gemini hits 429 or is absent, never crashes!)
      const topSnippet = webResults[0]?.snippet || '';
      const detectedHeadline =
        apifyTitle ||
        (effectiveCopy ? effectiveCopy.split(/[.!?\n]/)[0].trim().slice(0, 140) : '') ||
        webResults[0]?.title ||
        `Campanha ativa de ${resolvedBrand}`;
      const detectedSummary =
        effectiveCopy ||
        topSnippet ||
        `Anunciante monitorado na Biblioteca de Anúncios da Meta (${parsedMeta.normalizedUrl || resolvedBrand}).`;

      return res.json({
        success: true,
        engine: apifyAd ? 'apify' : webResults.length > 0 ? 'serper' : 'url_parser',
        data: {
          brandName: resolvedBrand,
          headline: detectedHeadline,
          creativeFormat: apifyAd?.snapshot?.videos?.length ? 'Vídeo' : 'Vídeo / Carrossel',
          estimatedDaysActive: apifyDaysActive || 21,
          hookAngle: 'Captação Direta & Posicionamento Digital',
          targetAudience:
            cleanNiche !== 'Geral'
              ? `Clientes potenciais interessados em ${cleanNiche} no Brasil`
              : `Público consumidor da marca ${resolvedBrand}`,
          offerSummary: detectedSummary,
          strengths: [
            `Presença ativa em tráfego pago / pesquisa digital (${resolvedBrand})`,
            ...(webResults.length > 0
              ? [`${webResults.length} referências públicas indexadas encontradas no Google`]
              : []),
          ],
          weaknessesAndGaps: [
            'Tempo de resposta e triagem inicial no WhatsApp para leads vindos de Meta Ads',
            'Falta de sequência estruturada de follow-up para contatos que pedem orçamento e não fecham no 1º dia',
          ],
          pitchAngle:
            'Abordar destacando o investimento em anúncios ativos na Meta e propondo aumentar o aproveitamento dos leads no WhatsApp.',
          recommendedWhatsappMessage: `Olá equipe ${resolvedBrand}! Tudo bem? Vi os anúncios de vocês rodando na Biblioteca da Meta${
            detectedHeadline ? ` ("${detectedHeadline.slice(0, 70)}")` : ''
          } e achei muito bem posicionado. Vocês já usam um fluxo estruturado de resposta rápida e follow-up no WhatsApp para não perder esses leads pagos?`,
          sources,
        },
      });
    } catch (err: any) {
      const apiErr = err instanceof GoogleApiError ? err : classifyGoogleError(err);
      return res.status(apiErr.status).json({ error: apiErr.message });
    }
  });

  // Endpoint: Search real advertisers / Meta Ad Library URLs (Apify -> Serper Web -> Gemini Search)
  app.post('/api/search-ads', requireAuth, async (req, res) => {
    const { query, niche } = req.body || {};
    const cleanQuery = typeof query === 'string' ? query.trim() : '';
    const cleanNiche = typeof niche === 'string' && niche !== 'all' ? niche.trim() : '';

    if (!cleanQuery && !cleanNiche) {
      return res.status(400).json({
        error: 'Informe uma palavra-chave, marca ou cole um link de busca da Biblioteca de Anúncios da Meta.',
      });
    }

    const parsedMeta = parseMetaAdLibraryUrl(cleanQuery);
    const effectiveTerm = parsedMeta.isMetaAdLibraryUrl
      ? parsedMeta.searchQuery || cleanNiche || parsedMeta.adId || parsedMeta.pageId
      : [cleanQuery, cleanNiche].filter(Boolean).join(' ');

    const thumbnails = [
      'https://images.unsplash.com/photo-1557804506-669a67965ba0?auto=format&fit=crop&w=600&q=80',
      'https://images.unsplash.com/photo-1552664730-d307ca884978?auto=format&fit=crop&w=600&q=80',
      'https://images.unsplash.com/photo-1460925895917-afdab827c52f?auto=format&fit=crop&w=600&q=80',
      'https://images.unsplash.com/photo-1522071820081-009f0129c71c?auto=format&fit=crop&w=600&q=80',
      'https://images.unsplash.com/photo-1556761175-b413da4baf72?auto=format&fit=crop&w=600&q=80',
    ];

    try {
      // 0. Official Meta Ad Library Graph API (graph.facebook.com/v21.0/ads_archive)
      if (getMetaAdLibraryToken() && (effectiveTerm || parsedMeta.pageId)) {
        const metaResult = await fetchOfficialMetaAdLibrary({
          searchTerms: parsedMeta.pageId ? undefined : effectiveTerm,
          pageIds: parsedMeta.pageId || undefined,
          country: parsedMeta.country || 'BR',
          limit: 12,
        });
        if (metaResult.ads.length > 0) {
          const formatted = metaResult.ads.slice(0, 12).map((item: any, idx: number) => {
            const brand = String(item.page_name || item.bylines || 'Anunciante Meta').trim();
            const bodyText = String(item.ad_creative_bodies?.[0] || '').trim();
            const titleText = String(
              item.ad_creative_link_titles?.[0] ||
                item.ad_creative_link_captions?.[0] ||
                bodyText.slice(0, 110) ||
                `Anúncio ativo de ${brand}`
            ).trim();
            const startMs = item.ad_delivery_start_time
              ? Date.parse(String(item.ad_delivery_start_time))
              : item.ad_creation_time
              ? Date.parse(String(item.ad_creation_time))
              : 0;
            const daysActive =
              startMs > 0 ? Math.max(1, Math.round((Date.now() - startMs) / (24 * 3600 * 1000))) : 15;
            const platformsRaw: string[] = Array.isArray(item.publisher_platforms)
              ? item.publisher_platforms
              : ['instagram', 'facebook'];
            const spendRange =
              item.spend?.lower_bound || item.spend?.upper_bound
                ? `Investimento: ${item.spend.lower_bound || 0} - ${item.spend.upper_bound || '+'}`
                : 'Meta Ad Library API Oficial';

            return {
              id: `ad-meta-api-${item.id || `${Date.now()}-${idx}`}`,
              brandName: brand,
              instagramHandle: `@${brand.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 22)}`,
              pageName: brand,
              pageCategory: cleanNiche || effectiveTerm || 'Meta Ads',
              headline: titleText,
              copy: bodyText || titleText,
              mediaType: 'video' as const,
              mediaThumbnail: thumbnails[idx % thumbnails.length],
              startDate:
                startMs > 0
                  ? new Date(startMs).toISOString().slice(0, 10)
                  : new Date().toISOString().slice(0, 10),
              daysActive,
              platforms: platformsRaw
                .map((p) => String(p).toLowerCase())
                .filter((p): p is 'instagram' | 'facebook' | 'messenger' =>
                  ['instagram', 'facebook', 'messenger'].includes(p)
                ),
              estimatedSpend: spendRange,
              hookAngle:
                metaResult.adTypeUsed === 'POLITICAL_AND_ISSUE_ADS'
                  ? 'Meta Ad Library API (Político/Social)'
                  : 'Meta Ad Library API Oficial',
              targetNiche: cleanNiche || effectiveTerm || 'Meta Ads',
              adUrl:
                item.ad_snapshot_url ||
                (item.id
                  ? `https://www.facebook.com/ads/library/?id=${item.id}`
                  : `https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=BR&q=${encodeURIComponent(brand)}`),
              weaknesses: [
                'Oportunidade de otimizar triagem e velocidade de resposta no WhatsApp para cliques do anúncio',
              ],
              suggestedAngle: `Abordar destacando o anúncio oficial ativo há ${daysActive} dias na Meta.`,
              suggestedPitch: `Olá equipe ${brand}! Vi o anúncio ativo de vocês na Biblioteca da Meta há ${daysActive} dias ("${titleText.slice(0, 60)}"). Vocês já usam triagem e follow-up rápido no WhatsApp para converter melhor esses contatos?`,
            };
          });

          return res.json({
            success: true,
            engine: 'meta_ad_library_official',
            sources: [
              {
                title: `Meta Ad Library API Oficial (${metaResult.adTypeUsed || 'ALL'})`,
                url: parsedMeta.isMetaAdLibraryUrl
                  ? parsedMeta.normalizedUrl
                  : `https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=BR&q=${encodeURIComponent(effectiveTerm)}`,
              },
            ],
            data: formatted,
          });
        }
      }

      // 1. Native Meta Ad Library scraper via Apify (if APIFY_TOKEN is set on Vercel)
      if (getApifyToken()) {
        const targetMetaUrl = parsedMeta.isMetaAdLibraryUrl
          ? parsedMeta.normalizedUrl
          : `https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=BR&q=${encodeURIComponent(effectiveTerm)}`;
        const apifyItems = await fetchMetaAdLibraryViaApify(targetMetaUrl, 10);
        if (apifyItems.length > 0) {
          const formatted = apifyItems.slice(0, 10).map((item: any, idx: number) => {
            const brand = String(
              item.pageName || item.page_name || item.snapshot?.page_name || 'Anunciante Meta'
            ).trim();
            const bodyText = String(
              item.snapshot?.body?.text || item.ad_creative_bodies?.[0] || item.body || ''
            ).trim();
            const titleText = String(
              item.snapshot?.title || item.ad_creative_link_titles?.[0] || bodyText.slice(0, 90) || `Anúncio ativo de ${brand}`
            ).trim();
            const adId = String(item.adArchiveID || item.ad_archive_id || item.id || '').trim();
            const startMs = item.startDate
              ? Date.parse(String(item.startDate))
              : typeof item.start_date === 'number'
              ? item.start_date * 1000
              : 0;
            const daysActive =
              startMs > 0 ? Math.max(1, Math.round((Date.now() - startMs) / (24 * 3600 * 1000))) : 15;
            const imgUrl =
              item.snapshot?.images?.[0]?.resized_image_url ||
              item.snapshot?.images?.[0]?.original_image_url ||
              item.snapshot?.videos?.[0]?.video_preview_image_url ||
              thumbnails[idx % thumbnails.length];
            const platformsRaw: string[] = Array.isArray(item.publisherPlatform)
              ? item.publisherPlatform
              : Array.isArray(item.publisher_platforms)
              ? item.publisher_platforms
              : ['instagram', 'facebook'];

            return {
              id: `ad-meta-${adId || `${Date.now()}-${idx}`}`,
              brandName: brand,
              instagramHandle: `@${brand.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 22)}`,
              pageName: brand,
              pageCategory: cleanNiche || 'Anunciante Meta Ads',
              headline: titleText,
              copy: bodyText || titleText,
              mediaType: item.snapshot?.videos?.length
                ? 'video'
                : (item.snapshot?.cards?.length || 0) > 1
                ? 'carousel'
                : 'image',
              mediaThumbnail: imgUrl,
              startDate:
                startMs > 0
                  ? new Date(startMs).toISOString().slice(0, 10)
                  : new Date().toISOString().slice(0, 10),
              daysActive,
              platforms: platformsRaw
                .map((p) => String(p).toLowerCase())
                .filter((p): p is 'instagram' | 'facebook' | 'messenger' =>
                  ['instagram', 'facebook', 'messenger'].includes(p)
                ),
              estimatedSpend: 'Anúncio Ativo na Meta',
              hookAngle: 'Criativo Extraído da Meta Ad Library',
              targetNiche: cleanNiche || effectiveTerm || 'Meta Ads',
              adUrl: adId
                ? `https://www.facebook.com/ads/library/?id=${adId}`
                : targetMetaUrl,
              weaknesses: [
                'Oportunidade de otimizar triagem e tempo de resposta no WhatsApp para cliques desse anúncio',
              ],
              suggestedAngle: `Abordar mencionando o anúncio ativo há ${daysActive} dias na Biblioteca da Meta.`,
              suggestedPitch: `Olá equipe ${brand}! Vi o anúncio ativo de vocês na Biblioteca da Meta há ${daysActive} dias ("${titleText.slice(0, 60)}"). Vocês já usam resposta imediata e follow-up automático no WhatsApp para converter melhor esses leads?`,
            };
          });

          return res.json({
            success: true,
            engine: 'apify_meta_ad_library',
            sources: [{ title: 'Meta Ad Library (Extração Direta)', url: targetMetaUrl }],
            data: formatted,
          });
        }
      }

      // 2. Fast, quota-safe Serper Google Search (uses existing SERPER_API_KEY — zero Gemini 429!)
      if (getSerperApiKey() && effectiveTerm) {
        const [brandWeb, igWeb] = await Promise.all([
          searchWebViaSerper(`${effectiveTerm} Brasil empresa OR clínica OR loja`, 8),
          searchWebViaSerper(`site:instagram.com "${effectiveTerm}" Brasil`, 6),
        ]);

        const combined = [...igWeb, ...brandWeb];
        const seenBrands = new Set<string>();
        const formattedAds: any[] = [];
        const sources: GroundingSource[] = [];

        for (const row of combined) {
          if (formattedAds.length >= 8) break;
          const igDirect = extractInstagramFromUrl(row.link);
          const rawBrand = row.title
            .replace(/\(@[^)]+\).*/g, '')
            .replace(/\s*[•|–—-]\s*(Instagram|Facebook|Reels|Fotos e vídeos).*$/i, '')
            .split(/\s*[|–—-]\s*/)[0]
            .trim();
          const brand = rawBrand.slice(0, 60);
          if (!brand || brand.length < 2) continue;
          const key = brand.toLowerCase();
          if (seenBrands.has(key)) continue;
          seenBrands.add(key);

          sources.push({ title: row.title, url: row.link });
          const handle =
            igDirect.socialHandle ||
            `@${brand.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 22)}`;

          formattedAds.push({
            id: `ad-serper-${Date.now()}-${formattedAds.length}`,
            brandName: brand,
            instagramHandle: handle,
            pageName: brand,
            pageCategory: cleanNiche || effectiveTerm,
            headline: row.snippet
              ? row.snippet.split(/[.!?]/)[0].trim().slice(0, 140)
              : `Presença comercial de ${brand}`,
            copy: row.snippet || row.title,
            mediaType: igDirect.socialHandle ? 'video' : 'image',
            mediaThumbnail: thumbnails[formattedAds.length % thumbnails.length],
            startDate: new Date().toISOString().slice(0, 10),
            daysActive: 28,
            platforms: ['instagram', 'facebook'],
            estimatedSpend: 'Ver anúncios ativos na Meta ↗',
            hookAngle: igDirect.socialHandle ? 'Presença Ativa no Instagram' : 'Captação Digital',
            targetNiche: cleanNiche || effectiveTerm,
            adUrl: `https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=BR&q=${encodeURIComponent(brand)}`,
            weaknesses: [
              'Oportunidade de otimizar triagem, qualificação e tempo de resposta no WhatsApp',
            ],
            suggestedAngle: `Consultar anúncios ativos de ${brand} no botão ↗ e abordar com foco em conversão no WhatsApp.`,
            suggestedPitch: `Olá equipe ${brand}! Acompanhei o posicionamento digital de vocês (${handle}) e gostaria de compartilhar uma ideia rápida para aumentar o aproveitamento dos contatos no WhatsApp.`,
          });
        }

        if (formattedAds.length > 0) {
          return res.json({
            success: true,
            engine: 'serper_web',
            sources: sources.slice(0, 8),
            data: formattedAds,
          });
        }
      }

      // 3. Fallback: Gemini Search (only if neither Apify nor Serper returned results)
      const searchTerm = effectiveTerm || cleanQuery || cleanNiche;
      const prompt = `Você é um pesquisador de inteligência comercial especializado em empresas brasileiras que investem em anúncios no Instagram e Facebook (Meta Ads).
Use a Busca do Google para encontrar de 5 a 6 empresas/marcas REAIS no Brasil relacionadas à pesquisa: "${searchTerm}".

REGRAS OBRIGATÓRIAS:
1. Retorne APENAS empresas, clínicas, marcas ou profissionais REAIS encontrados na Busca do Google.
2. NÃO invente marcas fictícias nem links falsos.
3. Para "adUrl", use: "https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=BR&q=NOME_ENCODED".

Responda ESTRITAMENTE em formato JSON válido com o schema:
{
  "ads": [
    {
      "brandName": "Nome real da empresa encontrada",
      "instagramHandle": "@perfil_real",
      "pageName": "Nome da página",
      "pageCategory": "Categoria real",
      "headline": "Proposta de valor / oferta principal real",
      "copy": "Resumo fiel dos serviços oferecidos",
      "mediaType": "video",
      "daysActive": 30,
      "platforms": ["instagram", "facebook"],
      "estimatedSpend": "Anunciante Ativo",
      "hookAngle": "Ângulo comercial principal",
      "targetNiche": "${cleanNiche || searchTerm}",
      "adUrl": "https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=BR&q=...",
      "weaknesses": ["Oportunidade de melhoria no WhatsApp"],
      "suggestedAngle": "Ângulo estratégico B2B",
      "suggestedPitch": "Mensagem inicial personalizada para WhatsApp"
    }
  ]
}`;

      const { text, sources, modelUsed } = await generateWithGoogleAI({
        prompt,
        useGoogleSearch: true,
        timeoutMs: 45000,
      });

      const parsed = extractJsonFromText(text);
      const rawAds = Array.isArray(parsed) ? parsed : parsed?.ads;

      if (!Array.isArray(rawAds) || rawAds.length === 0) {
        return res.status(404).json({
          error: `Nenhum anunciante público encontrado para "${searchTerm}". Tente outro termo ou nicho.`,
        });
      }

      const formattedAds = rawAds.map((item: any, idx: number) => {
        const brand = String(item.brandName || 'Anunciante').trim();
        const rawHandle = String(item.instagramHandle || '').trim();
        const normalizedHandle = rawHandle
          ? rawHandle.startsWith('@')
            ? rawHandle
            : `@${rawHandle}`
          : `@${brand.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 20)}`;

        const safeAdUrl =
          typeof item.adUrl === 'string' && item.adUrl.startsWith('https://www.facebook.com/ads/library')
            ? item.adUrl
            : `https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=BR&q=${encodeURIComponent(brand)}`;

        return {
          id: `ad-google-${Date.now()}-${idx}`,
          brandName: brand,
          instagramHandle: normalizedHandle,
          pageName: String(item.pageName || brand),
          pageCategory: String(item.pageCategory || cleanNiche || 'Empresa'),
          headline: String(item.headline || `Oferta comercial de ${brand}`),
          copy: String(item.copy || item.headline || ''),
          mediaType:
            item.mediaType === 'carousel' || item.mediaType === 'image' ? item.mediaType : 'video',
          mediaThumbnail: thumbnails[idx % thumbnails.length],
          startDate: new Date().toISOString().slice(0, 10),
          daysActive: Number(item.daysActive) || 25,
          platforms: Array.isArray(item.platforms) && item.platforms.length > 0
            ? item.platforms
            : ['instagram', 'facebook'],
          estimatedSpend: String(item.estimatedSpend || 'Anunciante Ativo'),
          hookAngle: String(item.hookAngle || 'Posicionamento Digital'),
          targetNiche: String(item.targetNiche || cleanNiche || 'Geral'),
          adUrl: safeAdUrl,
          weaknesses: Array.isArray(item.weaknesses) && item.weaknesses.length > 0
            ? item.weaknesses
            : ['Oportunidade de otimizar triagem e tempo de resposta no WhatsApp'],
          suggestedAngle: String(
            item.suggestedAngle || 'Abordar oferecendo otimização de conversão para leads do Instagram/Meta Ads.'
          ),
          suggestedPitch: String(
            item.suggestedPitch ||
              `Olá equipe ${brand}! Vi a presença digital de vocês e gostaria de compartilhar uma ideia rápida para aumentar a conversão dos leads no WhatsApp.`
          ),
        };
      });

      return res.json({
        success: true,
        modelUsed,
        sources,
        data: formattedAds,
      });
    } catch (err: any) {
      const apiErr = err instanceof GoogleApiError ? err : classifyGoogleError(err);
      return res.status(apiErr.status).json({ error: apiErr.message });
    }
  });

  // Endpoint: Generate Tailored WhatsApp Cold Outreach Pitches
  app.post('/api/generate-whatsapp-pitch', requireAuth, async (req, res) => {
    const { contactName, companyName, instagram, niche, adReference, customGoal, tone } =
      req.body || {};

    const safeContact = typeof contactName === 'string' ? contactName.trim() : 'Contato';
    const safeCompany = typeof companyName === 'string' ? companyName.trim() : 'Empresa';
    const safeInstagram = typeof instagram === 'string' ? instagram.trim() : 'N/A';
    const safeNiche = typeof niche === 'string' ? niche.trim() : 'Geral';
    const safeAdRef = typeof adReference === 'string' ? adReference.trim() : 'Campanha recente';
    const safeGoal =
      typeof customGoal === 'string' ? customGoal.trim() : 'Demonstração de solução';
    const safeTone = typeof tone === 'string' ? tone.trim() : 'Profissional e cordial';

    try {
      const prompt = `Você é um copywriter mestre em Cold Outreach via WhatsApp no mercado brasileiro.
Crie 3 abordagens personalizadas de WhatsApp para prospecção de um cliente potencial.

Dados do Lead:
- Nome do contato: ${safeContact}
- Empresa: ${safeCompany}
- Instagram: ${safeInstagram}
- Nicho: ${safeNiche}
- Referência de Anúncio / O que eles vendem: ${safeAdRef}
- Objetivo da prospecção: ${safeGoal}
- Tom de voz desejado: ${safeTone}

Retorne ESTRITAMENTE em formato JSON:
{
  "pitches": [
    {
      "id": "ad_focused",
      "title": "Gancho de Biblioteca de Anúncios",
      "text": "Texto completo da mensagem",
      "cta": "Pergunta final",
      "explanation": "Por que essa mensagem funciona"
    },
    {
      "id": "social_proof",
      "title": "Gancho de Instagram & Presença",
      "text": "Texto completo da mensagem",
      "cta": "Pergunta final",
      "explanation": "Por que essa mensagem funciona"
    },
    {
      "id": "direct_short",
      "title": "Ultra Direta (Low Friction)",
      "text": "Texto completo da mensagem",
      "cta": "Pergunta final",
      "explanation": "Por que essa mensagem funciona"
    }
  ]
}`;

      const { text, modelUsed } = await generateWithGoogleAI({
        prompt,
        jsonResponse: true,
        timeoutMs: 35000,
      });

      const parsed = extractJsonFromText(text);
      if (!parsed || !Array.isArray(parsed.pitches) || parsed.pitches.length === 0) {
        return res.status(502).json({
          error: 'A IA do Google não retornou as variações no formato esperado. Tente novamente.',
        });
      }

      return res.json({ success: true, modelUsed, data: parsed });
    } catch (err: any) {
      const apiErr = err instanceof GoogleApiError ? err : classifyGoogleError(err);
      return res.status(apiErr.status).json({ error: apiErr.message });
    }
  });

  // Endpoint: Search and Investigate Instagram Profile with Live Google Search Grounding
  app.post('/api/search-instagram-profile', requireAuth, async (req, res) => {
    const { query, handle } = req.body || {};
    const rawQuery = (
      typeof query === 'string' ? query : typeof handle === 'string' ? handle : ''
    ).trim();

    if (!rawQuery) {
      return res
        .status(400)
        .json({ error: 'Informe o @ do perfil, nome ou palavra-chave para busca.' });
    }

    const cleanHandle = rawQuery
      .replace(/^@/, '')
      .replace(/^https?:\/\/(www\.)?instagram\.com\//i, '')
      .replace(/\/.*$/, '')
      .trim();

    try {
      const prompt = `Você é um especialista em levantamento de dados públicos (OSINT) para inteligência comercial no Brasil.
Use a Busca do Google para pesquisar informações PÚBLICAS REAIS sobre o perfil ou empresa do Instagram: "${rawQuery}" (handle/termo: "${cleanHandle}").

Pesquise especificamente em resultados públicos do Google (instagram.com, site oficial, linktr.ee, Google Maps, páginas comerciais):
- Nome comercial ou profissional real
- @ oficial do Instagram
- Biografia / descrição pública encontrada
- Telefone / WhatsApp comercial público (procure na bio, site, Google Maps, links wa.me)
- E-mail público comercial encontrado
- Link externo público (site, catálogo, linktr.ee ou wa.me)
- Estimativa de seguidores (somente se aparecer nos resultados públicos; caso contrário use null)
- Nicho / Categoria de atuação
- Cidade e Estado (se encontrado)
- Se possui selo de verificado

REGRAS CRÍTICAS DE PRECISÃO:
- NUNCA invente números de telefone, WhatsApp ou e-mails fictícios! Se não encontrar telefone público na busca do Google, retorne "".
- Se não encontrar e-mail público na busca do Google, retorne "".
- Baseie-se estritamente nos dados públicos retornados pela Busca do Google.

Responda ESTRITAMENTE em formato JSON válido (sem texto extra) com o schema:
{
  "handle": "@perfil_encontrado",
  "name": "Nome real da Empresa ou Profissional",
  "bio": "Biografia ou descrição pública real encontrada",
  "phone": "+55 ... ou string vazia se não encontrado publicamente",
  "email": "email real encontrado ou string vazia",
  "externalLink": "https://... ou string vazia",
  "followersCount": null,
  "niche": "Segmento de mercado real",
  "city": "Cidade, UF ou string vazia",
  "isVerified": false,
  "isBusiness": true,
  "summary": "Resumo analítico real do posicionamento comercial da conta",
  "opportunity": "Sugestão prática de como abordar esse perfil via WhatsApp para prospecção"
}`;

      const { text, sources, modelUsed } = await generateWithGoogleAI({
        prompt,
        useGoogleSearch: true,
        timeoutMs: 45000,
      });

      const parsed = extractJsonFromText(text);
      if (!parsed || !parsed.name) {
        return res.status(404).json({
          error: `Não foi possível encontrar dados públicos suficientes para "${rawQuery}" na Busca do Google.`,
        });
      }

      const rawReturnedHandle = String(parsed.handle || cleanHandle).trim();
      const normalizedHandle = rawReturnedHandle.startsWith('@')
        ? rawReturnedHandle
        : `@${rawReturnedHandle}`;

      return res.json({
        success: true,
        modelUsed,
        data: {
          handle: normalizedHandle,
          name: String(parsed.name),
          bio: String(parsed.bio || 'Informações públicas obtidas via Google Search.'),
          phone: typeof parsed.phone === 'string' ? parsed.phone.trim() : '',
          email: typeof parsed.email === 'string' ? parsed.email.trim() : '',
          externalLink: typeof parsed.externalLink === 'string' ? parsed.externalLink.trim() : '',
          followersCount:
            typeof parsed.followersCount === 'number' && parsed.followersCount > 0
              ? parsed.followersCount
              : undefined,
          niche: String(parsed.niche || 'Negócios'),
          city: typeof parsed.city === 'string' ? parsed.city.trim() : '',
          isVerified: Boolean(parsed.isVerified),
          isBusiness: parsed.isBusiness !== false,
          profilePicture:
            typeof parsed.profilePicture === 'string' && parsed.profilePicture.startsWith('http')
              ? parsed.profilePicture
              : undefined,
          summary: typeof parsed.summary === 'string' ? parsed.summary : '',
          opportunity: typeof parsed.opportunity === 'string' ? parsed.opportunity : '',
          sources,
        },
      });
    } catch (err: any) {
      const apiErr = err instanceof GoogleApiError ? err : classifyGoogleError(err);
      return res.status(apiErr.status).json({ error: apiErr.message });
    }
  });

  // Endpoint: Discover Related Commercial Instagram Profiles via Google Search Grounding
  app.post('/api/extract-instagram-followers', requireAuth, async (req, res) => {
    const { handle, count = 10, niche, onlyWithPhone, onlyCommercial } = req.body || {};
    const target = typeof handle === 'string' ? handle.replace(/^@/, '').trim() : '';
    const targetCount = Math.min(20, Math.max(3, parseInt(String(count), 10) || 10));

    if (!target) {
      return res.status(400).json({ error: 'Informe o @ do perfil alvo para iniciar a consulta.' });
    }

    try {
      const prompt = `Você é um pesquisador de prospecção B2B que usa a Busca do Google para levantar perfis públicos comerciais no Instagram no Brasil.
O usuário quer encontrar até ${targetCount} empresas, parceiros, concorrentes, clientes ou contas públicas comerciais REAIS no Instagram relacionadas ao perfil "@${target}" e ao segmento "${niche || target}".

Filtros solicitados pelo usuário:
- Priorizar contas com WhatsApp / telefone público encontrado na web/bio: ${onlyWithPhone ? 'SIM' : 'NÃO'}
- Priorizar contas comerciais e tomadores de decisão: ${onlyCommercial ? 'SIM' : 'NÃO'}

REGRAS CRÍTICAS:
1. Use a Busca do Google para pesquisar o perfil "@${target}" (entenda primeiro qual é o ramo real de "@${target}") e depois encontre empresas/profissionais REAIS no Brasil ligados a esse ecossistema/nicho com presença pública no Instagram (instagram.com).
2. Retorne APENAS perfis e empresas REAIS encontrados na Busca do Google. NÃO invente pessoas ou empresas fictícias.
3. NUNCA invente números de telefone ou e-mails falsos! Só preencha "phone" e "email" se estiverem realmente disponíveis publicamente nos resultados do Google; caso não encontre, retorne "" (string vazia).
4. Para "followersCount", informe o número se encontrado publicamente ou 0 se não estiver disponível.

Responda ESTRITAMENTE em formato JSON válido (sem texto extra fora do JSON):
{
  "detectedTargetNiche": "Nicho real identificado para @${target}",
  "followers": [
    {
      "name": "Nome real da empresa ou profissional",
      "instagram": "@handle_real_encontrado",
      "company": "Nome comercial da empresa",
      "phone": "+55 ... (somente se encontrado publicamente, senão vazio)",
      "email": "email@real.com.br (somente se encontrado publicamente, senão vazio)",
      "bio": "Descrição/bio real resumida encontrada na busca",
      "followersCount": 0,
      "niche": "Segmento real do perfil",
      "leadScore": 85
    }
  ]
}`;

      const { text, sources, modelUsed } = await generateWithGoogleAI({
        prompt,
        useGoogleSearch: true,
        timeoutMs: 45000,
      });

      const parsed = extractJsonFromText(text);
      const rawFollowers = Array.isArray(parsed) ? parsed : parsed?.followers;

      if (!Array.isArray(rawFollowers) || rawFollowers.length === 0) {
        return res.status(404).json({
          error: `Nenhum perfil comercial público relacionado a @${target} foi encontrado na Busca do Google. Tente informar um nicho ou @ mais conhecido.`,
        });
      }

      const followers = rawFollowers.map((f: any) => {
        const rawIg = String(f.instagram || '').trim();
        const igHandle = rawIg ? (rawIg.startsWith('@') ? rawIg : `@${rawIg}`) : '';
        return {
          name: String(f.name || f.company || 'Perfil Comercial').trim(),
          instagram: igHandle,
          company: String(f.company || f.name || '').trim(),
          phone: typeof f.phone === 'string' ? f.phone.trim() : '',
          email: typeof f.email === 'string' ? f.email.trim() : '',
          bio: String(f.bio || '').trim(),
          followersCount: typeof f.followersCount === 'number' && f.followersCount > 0 ? f.followersCount : 0,
          niche: String(f.niche || parsed?.detectedTargetNiche || niche || 'Negócios').trim(),
          leadScore:
            typeof f.leadScore === 'number' && f.leadScore >= 1 && f.leadScore <= 100
              ? Math.round(f.leadScore)
              : 85,
        };
      });

      return res.json({
        success: true,
        modelUsed,
        detectedNiche: parsed?.detectedTargetNiche || niche || '',
        sources,
        data: followers,
      });
    } catch (err: any) {
      const apiErr = err instanceof GoogleApiError ? err : classifyGoogleError(err);
      return res.status(apiErr.status).json({ error: apiErr.message });
    }
  });

  // Endpoint: Multi-provider Business Prospecting (Google Places, Serper Maps, OpenStreetMap, Gemini Search)
  app.post('/api/maps/search', requireAuth, async (req, res) => {
    const {
      niche,
      city,
      maxResults = 15,
      enrichSocial = true,
      provider = 'auto',
      onlyWithoutOwnSite = false,
      area: rawArea,
    } = req.body || {};
    const cleanNiche = typeof niche === 'string' ? niche.trim() : '';
    const parsedArea = parseMapSearchArea(rawArea);
    const cleanCity =
      typeof city === 'string' && city.trim()
        ? city.trim()
        : parsedArea
        ? 'Área selecionada no mapa'
        : '';
    const targetCount = Math.min(20, Math.max(5, parseInt(String(maxResults), 10) || 15));
    const requestedProvider = String(provider || 'auto').trim().toLowerCase();

    if (!cleanNiche || (!cleanCity && !parsedArea)) {
      return res.status(400).json({
        error: 'Informe o nicho/segmento e a cidade (ou desenhe uma área no mapa) para pesquisar empresas.',
      });
    }

    const areaCenter =
      parsedArea?.type === 'circle'
        ? { lat: parsedArea.lat, lng: parsedArea.lng, zoom: parsedArea.radiusMeters <= 1500 ? 15 : parsedArea.radiusMeters <= 5000 ? 14 : 12 }
        : parsedArea?.type === 'bounds'
        ? {
            lat: (parsedArea.south + parsedArea.north) / 2,
            lng: (parsedArea.west + parsedArea.east) / 2,
            zoom: Math.max(11, Math.min(16, Math.round(13 - Math.log2(Math.max(0.01, Math.max(parsedArea.north - parsedArea.south, parsedArea.east - parsedArea.west) / 0.08))))),
          }
        : null;

    const textQuery =
      parsedArea && (!city || !String(city).trim())
        ? cleanNiche
        : `${cleanNiche} em ${cleanCity}`;
    const mapsKey = getGoogleMapsApiKey();
    const serperKey = getSerperApiKey();
    const geminiKey = getGoogleApiKey();
    const expiresAt = new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString();

    const enrichAndFinalize = async (
      rawItems: Array<{
        id: string;
        googlePlaceId?: string;
        name: string;
        category: string;
        phone: string;
        website: string;
        socialHandle?: string;
        socialUrl?: string;
        address: string;
        city: string;
        rating?: number;
        reviewsCount?: number;
        googleMapsUrl: string;
        latitude?: number;
        longitude?: number;
      }>
    ) => {
      const spatiallyMatched = parsedArea
        ? rawItems.filter((item) => isPointInsideArea(item.latitude, item.longitude, parsedArea))
        : rawItems;
      const nearbyFallback =
        parsedArea && areaCenter && spatiallyMatched.length === 0
          ? rawItems.filter(
              (item) =>
                typeof item.latitude !== 'number' ||
                typeof item.longitude !== 'number' ||
                haversineMeters(areaCenter.lat, areaCenter.lng, item.latitude, item.longitude) <= 35000
            )
          : rawItems;
      const baseItems = parsedArea
        ? spatiallyMatched.length > 0
          ? spatiallyMatched
          : nearbyFallback
        : rawItems;

      const filtered = onlyWithoutOwnSite
        ? baseItems.filter((item) => !hasOwnWebsite(item.website))
        : baseItems;

      const sliced = filtered.slice(0, targetCount);

      const socialResults = await Promise.all(
        sliced.map((p, idx) => {
          const urlPhone = extractPhoneFromUrl(p.website);
          if (p.socialHandle) {
            const clean = p.socialHandle.startsWith('@') ? p.socialHandle : `@${p.socialHandle}`;
            return Promise.resolve({
              socialHandle: clean,
              socialUrl:
                p.socialUrl || `https://www.instagram.com/${clean.replace(/^@/, '')}/`,
              phone: urlPhone,
            });
          }
          const directIg = extractInstagramFromUrl(p.website);
          if (directIg.socialHandle) {
            return Promise.resolve({ ...directIg, phone: urlPhone });
          }

          const skipFetchHost = /(^|\.)(instagram\.com|wa\.me|whatsapp\.com|facebook\.com|fb\.com)$/i;
          let shouldFetch = false;
          if (enrichSocial && idx < 12 && p.website) {
            try {
              const u = new URL(/^https?:\/\//i.test(p.website) ? p.website : `https://${p.website}`);
              shouldFetch = !skipFetchHost.test(u.hostname);
            } catch {
              shouldFetch = false;
            }
          }

          if (shouldFetch) {
            return detectSocialFromWebsite(p.website);
          }
          return Promise.resolve({ socialHandle: '', socialUrl: '', phone: urlPhone });
        })
      );

      return sliced.map((p, idx) => ({
        ...p,
        phone: p.phone || socialResults[idx]?.phone || '',
        hasOwnWebsite: hasOwnWebsite(p.website),
        socialHandle: socialResults[idx]?.socialHandle || '',
        socialUrl: socialResults[idx]?.socialUrl || '',
        coordsExpiresAt: expiresAt,
        importedToCrm: false,
      }));
    };

    const runPlacesApi = async () => {
      if (!mapsKey) {
        throw new GoogleApiError(
          'Chave GOOGLE_MAPS_API_KEY não configurada na Vercel. Selecione Serper, OpenStreetMap ou Automático.',
          503
        );
      }

      const fieldMask = [
        'places.id',
        'places.displayName',
        'places.formattedAddress',
        'places.nationalPhoneNumber',
        'places.internationalPhoneNumber',
        'places.websiteUri',
        'places.rating',
        'places.userRatingCount',
        'places.primaryTypeDisplayName',
        'places.googleMapsUri',
        'places.location',
        'places.businessStatus',
      ].join(',');

      const placesBody: Record<string, any> = {
        textQuery: parsedArea ? cleanNiche : textQuery,
        languageCode: 'pt-BR',
        regionCode: 'BR',
        pageSize: onlyWithoutOwnSite ? 20 : targetCount,
      };
      if (parsedArea?.type === 'bounds') {
        placesBody.locationRestriction = {
          rectangle: {
            low: { latitude: parsedArea.south, longitude: parsedArea.west },
            high: { latitude: parsedArea.north, longitude: parsedArea.east },
          },
        };
      } else if (parsedArea?.type === 'circle') {
        placesBody.locationBias = {
          circle: {
            center: { latitude: parsedArea.lat, longitude: parsedArea.lng },
            radius: parsedArea.radiusMeters,
          },
        };
      }

      const placesRes = await withTimeout(
        fetch('https://places.googleapis.com/v1/places:searchText', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Goog-Api-Key': mapsKey,
            'X-Goog-FieldMask': fieldMask,
          },
          body: JSON.stringify(placesBody),
        }),
        20000
      );

      const placesPayload: any = await placesRes.json().catch(() => ({}));
      if (!placesRes.ok) {
        const errMsg =
          placesPayload?.error?.message || `Google Places API retornou HTTP ${placesRes.status}.`;
        throw new GoogleApiError(
          `Erro na Google Places API (New): ${errMsg}`,
          placesRes.status === 403 || placesRes.status === 401 ? 401 : 502
        );
      }

      const rawPlaces: any[] = Array.isArray(placesPayload?.places) ? placesPayload.places : [];
      const mapped = rawPlaces.map((p, idx) => {
        const name = String(p?.displayName?.text || 'Empresa').trim();
        const website = String(p?.websiteUri || '').trim();
        return {
          id: `place-${p?.id || `${Date.now()}-${idx}`}`,
          googlePlaceId: typeof p?.id === 'string' ? p.id : undefined,
          name,
          category: String(p?.primaryTypeDisplayName?.text || cleanNiche).trim(),
          phone: String(p?.internationalPhoneNumber || p?.nationalPhoneNumber || '').trim(),
          website,
          address: String(p?.formattedAddress || '').trim(),
          city: cleanCity,
          rating: typeof p?.rating === 'number' ? p.rating : undefined,
          reviewsCount: typeof p?.userRatingCount === 'number' ? p.userRatingCount : 0,
          googleMapsUrl:
            String(p?.googleMapsUri || '').trim() ||
            `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${name} ${cleanCity}`)}`,
          latitude: typeof p?.location?.latitude === 'number' ? p.location.latitude : undefined,
          longitude: typeof p?.location?.longitude === 'number' ? p.location.longitude : undefined,
        };
      });

      return {
        engine: 'places_api' as const,
        data: await enrichAndFinalize(mapped),
        sources: [] as GroundingSource[],
      };
    };

    const runSerperMaps = async () => {
      if (!serperKey) {
        throw new GoogleApiError(
          'Chave SERPER_API_KEY não configurada na Vercel. Crie uma conta gratuita (sem cartão, 2.500 buscas) em serper.dev e adicione SERPER_API_KEY nas variáveis de ambiente.',
          503
        );
      }

      const serperBody: Record<string, any> = {
        q: parsedArea ? cleanNiche : textQuery,
        gl: 'br',
        hl: 'pt-br',
        num: onlyWithoutOwnSite ? 20 : Math.max(10, targetCount),
      };
      if (areaCenter) {
        serperBody.ll = `@${areaCenter.lat.toFixed(5)},${areaCenter.lng.toFixed(5)},${areaCenter.zoom}z`;
      } else if (cleanCity) {
        serperBody.location = `${cleanCity}, Brazil`;
      }

      const serperRes = await withTimeout(
        fetch('https://google.serper.dev/maps', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-API-KEY': serperKey,
          },
          body: JSON.stringify(serperBody),
        }),
        20000
      );

      const serperPayload: any = await serperRes.json().catch(() => ({}));
      if (!serperRes.ok) {
        const msg =
          serperPayload?.message || `Serper Maps API retornou HTTP ${serperRes.status}.`;
        throw new GoogleApiError(
          `Erro na Serper Maps API: ${msg}`,
          serperRes.status === 401 || serperRes.status === 403
            ? 401
            : serperRes.status === 429
            ? 429
            : 502
        );
      }

      const rawPlaces: any[] = Array.isArray(serperPayload?.places) ? serperPayload.places : [];
      const mapped = rawPlaces
        .filter((p) => p?.title)
        .map((p, idx) => {
          const name = String(p.title).trim();
          const placeId = String(p.placeId || p.cid || '').trim() || undefined;
          const lat = typeof p.latitude === 'number' ? p.latitude : undefined;
          const lng = typeof p.longitude === 'number' ? p.longitude : undefined;
          const googleMapsUrl = p.cid
            ? `https://www.google.com/maps?cid=${encodeURIComponent(String(p.cid))}`
            : lat != null && lng != null
            ? `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`
            : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${name} ${cleanCity}`)}`;

          return {
            id: `serper-${placeId || `${Date.now()}-${idx}`}`,
            googlePlaceId: placeId,
            name,
            category: String(p.category || cleanNiche).trim(),
            phone: String(p.phoneNumber || p.phone || '').trim(),
            website: String(p.website || '').trim(),
            address: String(p.address || '').trim(),
            city: cleanCity,
            rating: typeof p.rating === 'number' ? p.rating : undefined,
            reviewsCount: typeof p.ratingCount === 'number' ? p.ratingCount : 0,
            googleMapsUrl,
            latitude: lat,
            longitude: lng,
          };
        });

      return {
        engine: 'serper' as const,
        data: await enrichAndFinalize(mapped),
        sources: [] as GroundingSource[],
      };
    };

    const runOpenStreetMap = async () => {
      try {
        const osmPlaces = await searchOpenStreetMap(
          cleanNiche,
          cleanCity,
          onlyWithoutOwnSite ? 20 : targetCount,
          fetch,
          parsedArea
        );
        const mapped = osmPlaces.map((p) => ({
          id: p.id,
          googlePlaceId: p.id,
          name: p.name,
          category: p.category || cleanNiche,
          phone: p.phone || '',
          website: p.website || '',
          socialHandle: p.socialHandle || '',
          socialUrl: p.socialUrl || '',
          address: p.address || cleanCity,
          city: p.city || cleanCity,
          rating: p.rating,
          reviewsCount: p.reviewsCount ?? 0,
          googleMapsUrl: p.googleMapsUrl,
          latitude: p.latitude,
          longitude: p.longitude,
        }));

        return {
          engine: 'openstreetmap' as const,
          data: await enrichAndFinalize(mapped),
          sources: [
            {
              title: '© OpenStreetMap contributors · ODbL',
              url: 'https://www.openstreetmap.org/copyright',
            },
          ],
        };
      } catch (err: any) {
        if (err instanceof OsmError) {
          throw new GoogleApiError(err.message, err.status);
        }
        throw new GoogleApiError(
          'A busca no OpenStreetMap demorou ou está indisponível. Tente novamente em instantes.',
          503
        );
      }
    };

    const runGeminiSearch = async () => {
      if (!geminiKey) {
        throw new GoogleApiError(
          'Token GEMINI_API_KEY não configurado na Vercel. Use Serper, Google Places ou OpenStreetMap.',
          503
        );
      }

      const areaHint = areaCenter
        ? ` próxima às coordenadas (${areaCenter.lat.toFixed(4)}, ${areaCenter.lng.toFixed(4)})`
        : '';

      const prompt = `Você é um pesquisador comercial B2B especialista em localizar empresas reais listadas no Google Maps e na web brasileira.
Use a Busca do Google para encontrar até ${targetCount} empresas, clínicas, escritórios ou estabelecimentos REAIS correspondentes à busca: "${textQuery}"${areaHint}.

REGRAS OBRIGATÓRIAS:
1. Retorne APENAS empresas REAIS encontradas na Busca do Google em ${cleanCity}.
2. NUNCA invente telefones, endereços, sites ou perfis do Instagram fictícios! Se um campo não aparecer publicamente na busca, retorne "" (string vazia).
3. Se encontrar o @ oficial do Instagram da empresa, preencha "socialHandle" com "@handle".
4. Para "googleMapsUrl", gere o link de busca oficial do Google Maps para o nome real + cidade.

Responda ESTRITAMENTE em formato JSON válido:
{
  "places": [
    {
      "name": "Nome real do estabelecimento",
      "category": "${cleanNiche}",
      "phone": "+55 ... (somente se encontrado publicamente, senão vazio)",
      "website": "https://... (somente se encontrado publicamente, senão vazio)",
      "socialHandle": "@instagram_real (somente se encontrado publicamente, senão vazio)",
      "address": "Endereço real encontrado ou cidade",
      "rating": null,
      "reviewsCount": 0
    }
  ]
}`;

      const { text, sources, modelUsed } = await generateWithGoogleAI({
        prompt,
        useGoogleSearch: true,
        timeoutMs: 45000,
      });

      const parsed = extractJsonFromText(text);
      const rawPlaces = Array.isArray(parsed) ? parsed : parsed?.places;
      const mapped = (Array.isArray(rawPlaces) ? rawPlaces : []).map((p: any, idx: number) => {
        const name = String(p?.name || 'Empresa').trim();
        const rawHandle = String(p?.socialHandle || '').trim();
        const socialHandle = rawHandle
          ? rawHandle.startsWith('@')
            ? rawHandle
            : `@${rawHandle}`
          : '';
        return {
          id: `gsearch-${Date.now()}-${idx}`,
          name,
          category: String(p?.category || cleanNiche).trim(),
          phone: typeof p?.phone === 'string' ? p.phone.trim() : '',
          website: typeof p?.website === 'string' ? p.website.trim() : '',
          socialHandle,
          socialUrl: socialHandle
            ? `https://www.instagram.com/${socialHandle.replace(/^@/, '')}/`
            : '',
          address: String(p?.address || cleanCity).trim(),
          city: cleanCity,
          rating: typeof p?.rating === 'number' && p.rating > 0 ? p.rating : undefined,
          reviewsCount: typeof p?.reviewsCount === 'number' ? p.reviewsCount : 0,
          googleMapsUrl: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${name} ${cleanCity}`)}`,
        };
      });

      return {
        engine: 'google_search_gemini' as const,
        modelUsed,
        data: await enrichAndFinalize(mapped),
        sources,
      };
    };

    try {
      if (requestedProvider === 'places_api') {
        const result = await runPlacesApi();
        if (result.data.length === 0) {
          return res.status(404).json({
            error: `Nenhuma empresa encontrada via Google Places para "${textQuery}" com os filtros selecionados.`,
          });
        }
        return res.json({ success: true, query: textQuery, ...result });
      }

      if (requestedProvider === 'serper') {
        const result = await runSerperMaps();
        if (result.data.length === 0) {
          return res.status(404).json({
            error: `Nenhuma empresa encontrada via Serper Maps para "${textQuery}" com os filtros selecionados.`,
          });
        }
        return res.json({ success: true, query: textQuery, ...result });
      }

      if (requestedProvider === 'openstreetmap' || requestedProvider === 'osm') {
        const result = await runOpenStreetMap();
        if (result.data.length === 0) {
          return res.status(404).json({
            error: `Nenhuma empresa encontrada no OpenStreetMap para "${textQuery}". Tente ampliar o raio/área no mapa ou usar Serper/Google Places.`,
          });
        }
        return res.json({ success: true, query: textQuery, ...result });
      }

      if (requestedProvider === 'google_search_gemini') {
        const result = await runGeminiSearch();
        if (result.data.length === 0) {
          return res.status(404).json({
            error: `Nenhuma empresa encontrada via Busca do Google (Gemini) para "${textQuery}".`,
          });
        }
        return res.json({ success: true, query: textQuery, ...result });
      }

      // Automatic smart cascade:
      // Always prefer real geocoded map providers (Places -> Serper -> OpenStreetMap) before Gemini AI
      const autoOrder: Array<{ name: string; run: () => Promise<any> }> = [];
      if (mapsKey) autoOrder.push({ name: 'places_api', run: runPlacesApi });
      if (serperKey) autoOrder.push({ name: 'serper', run: runSerperMaps });
      autoOrder.push({ name: 'openstreetmap', run: runOpenStreetMap });
      if (geminiKey) autoOrder.push({ name: 'google_search_gemini', run: runGeminiSearch });

      let lastErr: any = null;
      let osmCompletedEmpty = false;
      for (const providerStep of autoOrder) {
        try {
          const result = await providerStep.run();
          if (result.data && result.data.length > 0) {
            return res.json({ success: true, query: textQuery, ...result });
          }
          if (providerStep.name === 'openstreetmap') {
            osmCompletedEmpty = true;
          }
        } catch (err: any) {
          lastErr = err;
          console.warn(
            `Auto maps search provider (${providerStep.name}) failed, trying next provider:`,
            err?.message || err
          );
        }
      }

      if (osmCompletedEmpty) {
        return res.status(404).json({
          error: `Nenhuma empresa encontrada no OpenStreetMap para "${textQuery}" nesta região. Tente ampliar o raio/zoom no mapa, testar outro segmento ou adicionar SERPER_API_KEY na Vercel (2.500 buscas grátis do Google Maps em serper.dev).`,
        });
      }

      if (lastErr) {
        const apiErr = lastErr instanceof GoogleApiError ? lastErr : classifyGoogleError(lastErr);
        return res.status(apiErr.status).json({ error: apiErr.message });
      }

      return res.status(404).json({
        error: `Nenhuma empresa encontrada para "${textQuery}". Tente ampliar o raio/área ou desmarcar "Apenas sem site próprio".`,
      });
    } catch (err: any) {
      const apiErr = err instanceof GoogleApiError ? err : classifyGoogleError(err);
      return res.status(apiErr.status).json({ error: apiErr.message });
    }
  });
}

export function createApiApp(options?: { includePublicConfig?: boolean }): Express {
  const app = express();
  mountApiRoutes(app, options);
  return app;
}
