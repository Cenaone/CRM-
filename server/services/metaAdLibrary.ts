import {
  FetchLike,
  ProviderError,
  calculateDaysActive,
  extractPublicContacts,
  fetchJsonWithTimeout,
  normalizeApifyActorId,
  runApifyActorSync,
} from './providers.js';

export type MetaAdsProviderChoice = 'auto' | 'apify' | 'meta_api';
export type MetaAdActiveStatus = 'active' | 'inactive' | 'all';

export interface MetaAdSearchParams {
  query?: string;
  url?: string;
  pageId?: string;
  country?: string;
  activeStatus?: MetaAdActiveStatus;
  adType?: string;
  limit?: number;
  provider?: MetaAdsProviderChoice;
}

export interface MetaAdsProviderConfig {
  apifyToken?: string;
  apifyActorId?: string;
  metaAccessToken?: string;
  metaGraphVersion?: string;
  fetchImpl?: FetchLike;
}

export interface RealMetaAd {
  id: string;
  brandName: string;
  pageName: string;
  pageId: string | null;
  instagramHandle: string | null;
  pageCategory: string;
  headline: string;
  copy: string;
  mediaType: 'video' | 'carousel' | 'image';
  mediaThumbnail: string | null;
  startDate: string | null;
  daysActive: number | null;
  isActive: boolean | null;
  platforms: ('instagram' | 'facebook' | 'messenger')[];
  estimatedSpend: string | null;
  impressions: string | null;
  ctaText: string | null;
  linkUrl: string | null;
  adUrl: string;
  phone: string | null;
  email: string | null;
  targetNiche: string;
  sourceProvider: 'apify' | 'meta_ad_library_api';
}

export interface MetaAdSearchResult {
  provider: 'apify' | 'meta_ad_library_api';
  count: number;
  data: RealMetaAd[];
}

export const DEFAULT_APIFY_META_ADS_ACTOR = 'apify~facebook-ads-scraper';
export const DEFAULT_META_GRAPH_VERSION = 'v23.0';

function normalizePlatforms(raw: unknown): ('instagram' | 'facebook' | 'messenger')[] {
  const list = Array.isArray(raw) ? raw : typeof raw === 'string' ? [raw] : [];
  const normalized = new Set<'instagram' | 'facebook' | 'messenger'>();

  for (const item of list) {
    const val = String(item || '').toLowerCase();
    if (val.includes('instagram')) normalized.add('instagram');
    else if (val.includes('facebook')) normalized.add('facebook');
    else if (val.includes('messenger')) normalized.add('messenger');
  }

  return Array.from(normalized);
}

function formatRangeMetric(
  metric: any,
  currency?: string | null
): string | null {
  if (!metric) return null;
  if (typeof metric === 'string') return metric.trim() || null;
  if (typeof metric === 'number') return String(metric);

  const lower = metric.lower_bound ?? metric.lowerBound ?? metric.min;
  const upper = metric.upper_bound ?? metric.upperBound ?? metric.max;
  if (lower !== undefined && upper !== undefined) {
    const prefix = currency ? `${currency} ` : '';
    return `${prefix}${lower} - ${upper}`;
  }
  if (lower !== undefined) {
    const prefix = currency ? `${currency} ` : '';
    return `${prefix}${lower}+`;
  }
  return null;
}

export function buildMetaAdLibraryUrl(params: {
  query?: string;
  url?: string;
  pageId?: string;
  country?: string;
  activeStatus?: MetaAdActiveStatus;
  adType?: string;
}): string {
  if (params.url && /^https?:\/\//i.test(params.url.trim())) {
    return params.url.trim();
  }

  const country = (params.country || 'BR').toUpperCase();
  const activeStatus = params.activeStatus || 'active';
  const adType = params.adType || 'all';
  const searchParams = new URLSearchParams({
    active_status: activeStatus,
    ad_type: adType,
    country,
    media_type: 'all',
  });

  if (params.pageId?.trim()) {
    searchParams.set('view_all_page_id', params.pageId.trim());
    searchParams.set('search_type', 'page');
  } else if (params.query?.trim()) {
    searchParams.set('q', params.query.trim());
    searchParams.set('search_type', 'keyword_unordered');
  }

  return `https://www.facebook.com/ads/library/?${searchParams.toString()}`;
}

export function extractAdIdFromUrl(url?: string): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (/^\d{8,25}$/.test(trimmed)) return trimmed;
  try {
    const parsed = new URL(trimmed);
    const idParam = parsed.searchParams.get('id');
    if (idParam && /^\d{6,25}$/.test(idParam)) return idParam;
  } catch {
    const match = trimmed.match(/[?&]id=(\d{6,25})/);
    if (match?.[1]) return match[1];
  }
  return null;
}

function normalizeApifyMetaAd(raw: any, queryContext: string): RealMetaAd | null {
  if (!raw || typeof raw !== 'object') return null;
  // Skip Apify error/summary placeholder rows
  if (raw.error && !raw.adArchiveID && !raw.ad_archive_id && !raw.id) return null;

  const snapshot = raw.snapshot && typeof raw.snapshot === 'object' ? raw.snapshot : {};
  const cards = Array.isArray(snapshot.cards) ? snapshot.cards : [];
  const firstCard = cards[0] && typeof cards[0] === 'object' ? cards[0] : {};

  const adId = String(
    raw.adArchiveID ||
      raw.ad_archive_id ||
      raw.adid ||
      raw.adId ||
      raw.id ||
      ''
  ).trim();

  const pageName = String(
    raw.pageName ||
      raw.page_name ||
      snapshot.page_name ||
      snapshot.pageName ||
      raw.advertiserName ||
      ''
  ).trim();

  const copy = String(
    snapshot.body?.text ||
      (typeof snapshot.body === 'string' ? snapshot.body : '') ||
      firstCard.body ||
      raw.body ||
      raw.ad_creative_body ||
      raw.text ||
      ''
  ).trim();

  const headline = String(
    snapshot.title ||
      firstCard.title ||
      snapshot.link_description ||
      raw.title ||
      raw.headline ||
      (copy ? copy.slice(0, 100) : '') ||
      pageName
  ).trim();

  if (!adId && !pageName && !copy) {
    return null;
  }

  const pageId =
    raw.pageID || raw.page_id || snapshot.page_id
      ? String(raw.pageID || raw.page_id || snapshot.page_id)
      : null;

  const rawIgHandle =
    snapshot.instagram_actor_name ||
    raw.instagramHandle ||
    raw.instagram_handle ||
    raw.pageInfo?.instagramUsername ||
    null;
  const instagramHandle =
    typeof rawIgHandle === 'string' && rawIgHandle.trim()
      ? rawIgHandle.trim().startsWith('@')
        ? rawIgHandle.trim()
        : `@${rawIgHandle.trim().replace(/^@/, '')}`
      : null;

  const displayFormat = String(
    snapshot.display_format || raw.displayFormat || raw.mediaType || ''
  ).toUpperCase();

  let mediaType: 'video' | 'carousel' | 'image' = 'image';
  if (
    displayFormat.includes('VIDEO') ||
    (Array.isArray(snapshot.videos) && snapshot.videos.length > 0)
  ) {
    mediaType = 'video';
  } else if (
    displayFormat.includes('CAROUSEL') ||
    displayFormat.includes('DCO') ||
    displayFormat.includes('DPA') ||
    cards.length > 1
  ) {
    mediaType = 'carousel';
  }

  const mediaThumbnail: string | null =
    snapshot.videos?.[0]?.video_preview_image_url ||
    snapshot.images?.[0]?.resized_image_url ||
    snapshot.images?.[0]?.original_image_url ||
    firstCard.resized_image_url ||
    firstCard.original_image_url ||
    firstCard.video_preview_image_url ||
    snapshot.page_profile_picture_url ||
    raw.imageUrl ||
    raw.thumbnailUrl ||
    null;

  const { startDate, daysActive } = calculateDaysActive(
    raw.startDate ??
      raw.startDateFormatted ??
      raw.start_date ??
      raw.ad_delivery_start_time ??
      raw.creationTime
  );

  const linkUrl: string | null =
    snapshot.link_url || firstCard.link_url || raw.linkUrl || raw.link_url || null;

  const ctaText: string | null =
    snapshot.cta_text || firstCard.cta_text || raw.ctaText || null;

  const categories = Array.isArray(snapshot.page_categories)
    ? snapshot.page_categories.filter(Boolean)
    : Array.isArray(raw.categories)
      ? raw.categories.filter(Boolean)
      : [];

  const pageCategory =
    categories[0] ||
    raw.pageCategory ||
    snapshot.page_category ||
    queryContext ||
    'Anunciante Meta';

  const platforms = normalizePlatforms(
    raw.publisherPlatform || raw.publisher_platform || raw.publisherPlatforms || raw.platforms
  );

  const currency = raw.currency || null;
  const estimatedSpend = formatRangeMetric(raw.spend, currency);
  const impressions = formatRangeMetric(raw.impressionsWithIndex?.impressionsText ?? raw.impressions);

  const adUrl =
    raw.adUrl ||
    raw.ad_snapshot_url ||
    (adId ? `https://www.facebook.com/ads/library/?id=${adId}` : 'https://www.facebook.com/ads/library/');

  const contacts = extractPublicContacts({
    bio: `${headline}\n${copy}`,
    externalUrl: linkUrl,
  });

  return {
    id: adId || `apify-ad-${pageId || 'unknown'}-${startDate || Date.now()}`,
    brandName: pageName || 'Anunciante não identificado',
    pageName: pageName || 'Anunciante não identificado',
    pageId,
    instagramHandle,
    pageCategory: String(pageCategory),
    headline: headline || 'Anúncio sem título textual',
    copy,
    mediaType,
    mediaThumbnail,
    startDate,
    daysActive,
    isActive: typeof raw.isActive === 'boolean' ? raw.isActive : typeof raw.is_active === 'boolean' ? raw.is_active : null,
    platforms: platforms.length > 0 ? platforms : ['facebook', 'instagram'],
    estimatedSpend,
    impressions,
    ctaText,
    linkUrl,
    adUrl,
    phone: contacts.phone,
    email: contacts.email,
    targetNiche: queryContext || String(pageCategory),
    sourceProvider: 'apify',
  };
}

export async function searchMetaAdsViaApify(
  params: MetaAdSearchParams,
  config: MetaAdsProviderConfig
): Promise<MetaAdSearchResult> {
  const token = config.apifyToken?.trim();
  if (!token) {
    throw new ProviderError('APIFY_API_TOKEN não configurado.', {
      statusCode: 503,
      code: 'PROVIDER_NOT_CONFIGURED',
      provider: 'apify',
      missingEnv: ['APIFY_API_TOKEN'],
    });
  }

  const actorId = normalizeApifyActorId(config.apifyActorId || DEFAULT_APIFY_META_ADS_ACTOR);
  const limit = Math.min(50, Math.max(1, Number(params.limit) || 12));
  const adLibraryUrl = buildMetaAdLibraryUrl(params);

  const isCuriousCoder = actorId.toLowerCase().includes('curious_coder');
  const input: Record<string, any> = isCuriousCoder
    ? {
        urls: [{ url: adLibraryUrl }],
        count: limit,
        scrapeAdDetails: false,
      }
    : {
        startUrls: [{ url: adLibraryUrl }],
        resultsLimit: limit,
        activeStatus: params.activeStatus === 'all' ? '' : (params.activeStatus || 'active'),
      };

  const items = await runApifyActorSync<any>({
    actorId,
    token,
    input,
    timeoutSeconds: 45,
    fetchImpl: config.fetchImpl,
  });

  const queryContext = params.query?.trim() || '';
  const normalized = items
    .map((item) => normalizeApifyMetaAd(item, queryContext))
    .filter((item): item is RealMetaAd => Boolean(item))
    .slice(0, limit);

  return {
    provider: 'apify',
    count: normalized.length,
    data: normalized,
  };
}

export async function searchMetaAdsViaGraphApi(
  params: MetaAdSearchParams,
  config: MetaAdsProviderConfig
): Promise<MetaAdSearchResult> {
  const accessToken = config.metaAccessToken?.trim();
  if (!accessToken) {
    throw new ProviderError('META_AD_LIBRARY_ACCESS_TOKEN não configurado.', {
      statusCode: 503,
      code: 'PROVIDER_NOT_CONFIGURED',
      provider: 'meta_ad_library_api',
      missingEnv: ['META_AD_LIBRARY_ACCESS_TOKEN'],
    });
  }

  const version = (config.metaGraphVersion || DEFAULT_META_GRAPH_VERSION).trim();
  const country = (params.country || 'BR').toUpperCase();
  const activeStatus = (params.activeStatus || 'active').toUpperCase();
  const limit = Math.min(50, Math.max(1, Number(params.limit) || 12));

  const queryParams = new URLSearchParams({
    access_token: accessToken,
    ad_reached_countries: JSON.stringify([country]),
    ad_active_status: activeStatus,
    ad_type: params.adType ? params.adType.toUpperCase() : 'ALL',
    limit: String(limit),
    fields: [
      'id',
      'ad_creation_time',
      'ad_delivery_start_time',
      'ad_delivery_stop_time',
      'ad_creative_bodies',
      'ad_creative_link_captions',
      'ad_creative_link_descriptions',
      'ad_creative_link_titles',
      'ad_snapshot_url',
      'page_id',
      'page_name',
      'publisher_platforms',
      'spend',
      'impressions',
      'currency',
    ].join(','),
  });

  if (params.pageId?.trim()) {
    queryParams.set('search_page_ids', JSON.stringify([params.pageId.trim()]));
  } else if (params.query?.trim()) {
    queryParams.set('search_terms', params.query.trim());
  } else {
    const adIdFromUrl = extractAdIdFromUrl(params.url);
    if (adIdFromUrl) {
      queryParams.set('search_terms', adIdFromUrl);
    }
  }

  const endpoint = `https://graph.facebook.com/${encodeURIComponent(version)}/ads_archive?${queryParams.toString()}`;
  const response = await fetchJsonWithTimeout<any>(
    endpoint,
    { method: 'GET' },
    25000,
    config.fetchImpl
  );

  if (!response.ok || response.data?.error) {
    const metaErr =
      response.data?.error?.message ||
      (typeof response.data === 'string' ? response.data.slice(0, 300) : `HTTP ${response.status}`);
    throw new ProviderError(`Erro na Meta Ad Library API: ${metaErr}`, {
      statusCode: 502,
      code: 'PROVIDER_REQUEST_FAILED',
      provider: 'meta_ad_library_api',
      details: metaErr,
    });
  }

  const rawItems = Array.isArray(response.data?.data) ? response.data.data : [];
  const queryContext = params.query?.trim() || '';

  const normalized: RealMetaAd[] = rawItems.map((item: any) => {
    const copy =
      item.ad_creative_bodies?.[0] ||
      item.ad_creative_link_descriptions?.[0] ||
      '';
    const headline =
      item.ad_creative_link_titles?.[0] ||
      item.ad_creative_link_captions?.[0] ||
      (copy ? copy.slice(0, 100) : '') ||
      item.page_name ||
      'Anúncio Meta Ad Library';

    const { startDate, daysActive } = calculateDaysActive(
      item.ad_delivery_start_time || item.ad_creation_time
    );

    const platforms = normalizePlatforms(item.publisher_platforms);
    const adUrl =
      item.ad_snapshot_url ||
      `https://www.facebook.com/ads/library/?id=${item.id}`;

    const contacts = extractPublicContacts({
      bio: `${headline}\n${copy}`,
      externalUrl: item.ad_creative_link_captions?.[0] || null,
    });

    return {
      id: String(item.id),
      brandName: item.page_name || 'Anunciante Meta',
      pageName: item.page_name || 'Anunciante Meta',
      pageId: item.page_id ? String(item.page_id) : null,
      instagramHandle: null,
      pageCategory: queryContext || 'Meta Ad Library',
      headline,
      copy,
      mediaType: 'image',
      mediaThumbnail: null,
      startDate,
      daysActive,
      isActive: !item.ad_delivery_stop_time,
      platforms: platforms.length > 0 ? platforms : ['facebook', 'instagram'],
      estimatedSpend: formatRangeMetric(item.spend, item.currency),
      impressions: formatRangeMetric(item.impressions),
      ctaText: null,
      linkUrl: item.ad_creative_link_captions?.[0] || null,
      adUrl,
      phone: contacts.phone,
      email: contacts.email,
      targetNiche: queryContext || 'Meta Ad Library',
      sourceProvider: 'meta_ad_library_api',
    };
  });

  return {
    provider: 'meta_ad_library_api',
    count: normalized.length,
    data: normalized,
  };
}

export async function searchMetaAds(
  params: MetaAdSearchParams,
  config: MetaAdsProviderConfig
): Promise<MetaAdSearchResult> {
  if (!params.query?.trim() && !params.url?.trim() && !params.pageId?.trim()) {
    throw new ProviderError(
      'Informe uma palavra-chave, URL da Biblioteca de Anúncios ou Page ID para realizar a busca real.',
      {
        statusCode: 400,
        code: 'INVALID_INPUT',
      }
    );
  }

  const choice: MetaAdsProviderChoice = params.provider || 'auto';
  const hasApify = Boolean(config.apifyToken?.trim());
  const hasMetaApi = Boolean(config.metaAccessToken?.trim());

  if (choice === 'apify') {
    return searchMetaAdsViaApify(params, config);
  }

  if (choice === 'meta_api') {
    return searchMetaAdsViaGraphApi(params, config);
  }

  if (!hasApify && !hasMetaApi) {
    throw new ProviderError(
      'Nenhum provedor real da Biblioteca de Anúncios da Meta está configurado. Configure APIFY_API_TOKEN ou META_AD_LIBRARY_ACCESS_TOKEN nas variáveis de ambiente.',
      {
        statusCode: 503,
        code: 'PROVIDER_NOT_CONFIGURED',
        missingEnv: ['APIFY_API_TOKEN', 'META_AD_LIBRARY_ACCESS_TOKEN'],
      }
    );
  }

  const errors: string[] = [];

  if (hasApify) {
    try {
      return await searchMetaAdsViaApify(params, config);
    } catch (err: any) {
      errors.push(`Apify: ${err?.message || 'falha desconhecida'}`);
    }
  }

  if (hasMetaApi) {
    try {
      return await searchMetaAdsViaGraphApi(params, config);
    } catch (err: any) {
      errors.push(`Meta Ad Library API: ${err?.message || 'falha desconhecida'}`);
    }
  }

  throw new ProviderError(
    `Não foi possível consultar a Biblioteca de Anúncios da Meta nos provedores reais configurados. ${errors.join(' | ')}`,
    {
      statusCode: 502,
      code: 'PROVIDER_REQUEST_FAILED',
      details: errors.join(' | '),
    }
  );
}
