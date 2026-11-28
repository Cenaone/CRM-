import {
  FetchLike,
  ProviderError,
  extractPublicContacts,
  fetchJsonWithTimeout,
  normalizeApifyActorId,
  runApifyActorSync,
} from './providers.js';

export type InstagramProviderChoice = 'auto' | 'apify' | 'rapidapi';

export interface InstagramProviderConfig {
  apifyToken?: string;
  apifyProfileActorId?: string;
  apifySearchActorId?: string;
  apifyFollowersActorId?: string;
  rapidApiKey?: string;
  rapidApiHost?: string;
  rapidApiProfilePath?: string;
  rapidApiSearchPath?: string;
  rapidApiFollowersPath?: string;
  fetchImpl?: FetchLike;
}

export interface RealInstagramProfile {
  handle: string;
  username: string;
  name: string;
  bio: string;
  phone: string | null;
  email: string | null;
  externalLink: string | null;
  followersCount: number | null;
  followingCount: number | null;
  postsCount: number | null;
  niche: string | null;
  city: string | null;
  isVerified: boolean;
  isBusiness: boolean;
  isPrivate: boolean;
  profilePicture: string | null;
  summary?: string | null;
  opportunity?: string | null;
  sourceProvider: 'apify' | 'rapidapi';
}

export interface RealInstagramFollower {
  name: string;
  instagram: string;
  username: string;
  company: string | null;
  phone: string | null;
  email: string | null;
  bio: string;
  externalLink: string | null;
  followersCount: number | null;
  niche: string | null;
  isVerified: boolean;
  isBusiness: boolean;
  isPrivate: boolean;
  profilePicture: string | null;
  leadScore: number;
  sourceProvider: 'apify' | 'rapidapi';
}

export interface InstagramFollowersOptions {
  handle: string;
  count?: number;
  niche?: string;
  onlyWithPhone?: boolean;
  onlyCommercial?: boolean;
  enrichProfiles?: boolean;
  provider?: InstagramProviderChoice;
}

export const DEFAULT_APIFY_IG_PROFILE_ACTOR = 'apify~instagram-profile-scraper';
export const DEFAULT_APIFY_IG_SEARCH_ACTOR = 'apify~instagram-search-scraper';
export const DEFAULT_APIFY_IG_FOLLOWERS_ACTOR =
  'scraping_solutions~instagram-scraper-followers-following-no-cookies';
export const DEFAULT_RAPIDAPI_IG_HOST = 'instagram-scraper-api2.p.rapidapi.com';

export function cleanInstagramUsername(input: string): string {
  const trimmed = input.trim();
  const withoutUrl = trimmed
    .replace(/^https?:\/\/(www\.)?instagram\.com\//i, '')
    .split('?')[0]
    .split('#')[0]
    .replace(/^@+/, '')
    .replace(/\/+$/, '');
  return withoutUrl.split('/')[0].trim();
}

function looksLikeUsername(rawQuery: string): boolean {
  const trimmed = rawQuery.trim();
  if (trimmed.startsWith('@') || /^https?:\/\/(www\.)?instagram\.com\//i.test(trimmed)) {
    return true;
  }
  return /^[a-zA-Z0-9._]{1,30}$/.test(trimmed);
}

function parseNumberOrNull(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && val.trim() && !Number.isNaN(Number(val))) {
    return Number(val);
  }
  return null;
}

function parseCityFromBusinessAddress(addressRaw: unknown): string | null {
  if (!addressRaw) return null;
  if (typeof addressRaw === 'string') {
    try {
      const parsed = JSON.parse(addressRaw);
      const parts = [parsed.city_name, parsed.region_name].filter(Boolean);
      return parts.length > 0 ? parts.join(', ') : null;
    } catch {
      return addressRaw.trim() || null;
    }
  }
  if (typeof addressRaw === 'object') {
    const obj = addressRaw as Record<string, any>;
    const parts = [obj.city_name || obj.city, obj.region_name || obj.state].filter(Boolean);
    return parts.length > 0 ? parts.join(', ') : null;
  }
  return null;
}

function computeRealLeadScore(profile: {
  phone: string | null;
  email: string | null;
  bio: string;
  isBusiness: boolean;
  isVerified: boolean;
  followersCount: number | null;
  externalLink: string | null;
}): number {
  let score = 40;
  if (profile.phone) score += 25;
  if (profile.email) score += 15;
  if (profile.isBusiness) score += 8;
  if (profile.isVerified) score += 4;
  if (profile.externalLink) score += 4;
  if (profile.bio && profile.bio.length > 20) score += 4;
  if (profile.followersCount && profile.followersCount >= 1000) score += 4;
  return Math.min(100, score);
}

function normalizeProfileItem(
  raw: any,
  provider: 'apify' | 'rapidapi'
): RealInstagramProfile | null {
  if (!raw || typeof raw !== 'object') return null;

  const username = String(raw.username || raw.userName || raw.handle || '')
    .replace(/^@+/, '')
    .trim();
  if (!username) return null;

  const fullName = String(raw.fullName || raw.full_name || raw.name || username).trim();
  const bio = String(raw.biography || raw.bio || '').trim();
  const externalLink =
    typeof raw.externalUrl === 'string' && raw.externalUrl.trim()
      ? raw.externalUrl.trim()
      : typeof raw.external_url === 'string' && raw.external_url.trim()
        ? raw.external_url.trim()
        : Array.isArray(raw.externalUrls) && raw.externalUrls[0]
          ? String(raw.externalUrls[0])
          : Array.isArray(raw.bio_links) && raw.bio_links[0]?.url
            ? String(raw.bio_links[0].url)
            : null;

  const publicPhone =
    raw.businessPhoneNumber ||
    raw.public_phone_number ||
    raw.contact_phone_number ||
    raw.phone ||
    null;
  const publicEmail =
    raw.businessEmail || raw.public_email || raw.email || null;

  const contacts = extractPublicContacts({
    bio,
    externalUrl: externalLink,
    publicPhone,
    publicEmail,
  });

  const followersCount = parseNumberOrNull(
    raw.followersCount ??
      raw.follower_count ??
      raw.followers ??
      raw.edge_followed_by?.count
  );
  const followingCount = parseNumberOrNull(
    raw.followsCount ??
      raw.following_count ??
      raw.following ??
      raw.edge_follow?.count
  );
  const postsCount = parseNumberOrNull(
    raw.postsCount ??
      raw.media_count ??
      raw.edge_owner_to_timeline_media?.count
  );

  const niche =
    (typeof raw.businessCategoryName === 'string' && raw.businessCategoryName.trim()) ||
    (typeof raw.category === 'string' && raw.category.trim()) ||
    (typeof raw.category_name === 'string' && raw.category_name.trim()) ||
    null;

  const city =
    (typeof raw.city_name === 'string' && raw.city_name.trim()) ||
    parseCityFromBusinessAddress(raw.businessAddressJson || raw.business_address_json) ||
    null;

  const profilePicture =
    raw.profilePicUrlHD ||
    raw.profile_pic_url_hd ||
    raw.profilePicUrl ||
    raw.profile_pic_url ||
    raw.hd_profile_pic_url_info?.url ||
    null;

  return {
    handle: `@${username}`,
    username,
    name: fullName,
    bio,
    phone: contacts.phone,
    email: contacts.email,
    externalLink,
    followersCount,
    followingCount,
    postsCount,
    niche,
    city,
    isVerified: Boolean(raw.verified ?? raw.is_verified),
    isBusiness: Boolean(
      raw.isBusinessAccount ?? raw.is_business ?? raw.is_business_account ?? raw.is_professional_account ?? niche
    ),
    isPrivate: Boolean(raw.private ?? raw.is_private),
    profilePicture: typeof profilePicture === 'string' && profilePicture.trim() ? profilePicture.trim() : null,
    sourceProvider: provider,
  };
}

function profileToFollower(
  profile: RealInstagramProfile,
  fallbackNiche?: string
): RealInstagramFollower {
  const leadScore = computeRealLeadScore({
    phone: profile.phone,
    email: profile.email,
    bio: profile.bio,
    isBusiness: profile.isBusiness,
    isVerified: profile.isVerified,
    followersCount: profile.followersCount,
    externalLink: profile.externalLink,
  });

  return {
    name: profile.name,
    instagram: profile.handle,
    username: profile.username,
    company: profile.isBusiness ? profile.name : null,
    phone: profile.phone,
    email: profile.email,
    bio: profile.bio,
    externalLink: profile.externalLink,
    followersCount: profile.followersCount,
    niche: profile.niche || fallbackNiche || null,
    isVerified: profile.isVerified,
    isBusiness: profile.isBusiness,
    isPrivate: profile.isPrivate,
    profilePicture: profile.profilePicture,
    leadScore,
    sourceProvider: profile.sourceProvider,
  };
}

export async function searchInstagramProfileViaApify(
  rawQuery: string,
  config: InstagramProviderConfig
): Promise<RealInstagramProfile> {
  const token = config.apifyToken?.trim();
  if (!token) {
    throw new ProviderError('APIFY_API_TOKEN não configurado.', {
      statusCode: 503,
      code: 'PROVIDER_NOT_CONFIGURED',
      provider: 'apify',
      missingEnv: ['APIFY_API_TOKEN'],
    });
  }

  let targetUsername = cleanInstagramUsername(rawQuery);

  // If the user searched by keyword/business name rather than handle, resolve username via Apify Instagram Search Scraper
  if (!looksLikeUsername(rawQuery)) {
    const searchActor = normalizeApifyActorId(
      config.apifySearchActorId || DEFAULT_APIFY_IG_SEARCH_ACTOR
    );
    const searchItems = await runApifyActorSync<any>({
      actorId: searchActor,
      token,
      input: {
        search: rawQuery.trim(),
        searchType: 'user',
        searchLimit: 5,
      },
      timeoutSeconds: 35,
      fetchImpl: config.fetchImpl,
    });

    const firstUser = searchItems.find((item) => item?.username || item?.user?.username);
    const resolvedUsername = firstUser?.username || firstUser?.user?.username;
    if (!resolvedUsername) {
      throw new ProviderError(
        `Nenhum perfil público encontrado no Instagram para "${rawQuery.trim()}".`,
        {
          statusCode: 404,
          code: 'NOT_FOUND',
          provider: 'apify',
        }
      );
    }
    targetUsername = cleanInstagramUsername(resolvedUsername);
  }

  const profileActor = normalizeApifyActorId(
    config.apifyProfileActorId || DEFAULT_APIFY_IG_PROFILE_ACTOR
  );

  const items = await runApifyActorSync<any>({
    actorId: profileActor,
    token,
    input: {
      usernames: [targetUsername],
    },
    timeoutSeconds: 45,
    fetchImpl: config.fetchImpl,
  });

  const normalized = items
    .map((item) => normalizeProfileItem(item, 'apify'))
    .find((item): item is RealInstagramProfile => Boolean(item));

  if (!normalized) {
    throw new ProviderError(
      `Perfil @${targetUsername} não encontrado no Instagram ou indisponível publicamente.`,
      {
        statusCode: 404,
        code: 'NOT_FOUND',
        provider: 'apify',
      }
    );
  }

  return normalized;
}

function buildRapidApiHeaders(config: InstagramProviderConfig): Record<string, string> {
  const host = (config.rapidApiHost || DEFAULT_RAPIDAPI_IG_HOST).trim();
  return {
    'x-rapidapi-key': config.rapidApiKey!.trim(),
    'x-rapidapi-host': host,
    Accept: 'application/json',
  };
}

export async function searchInstagramProfileViaRapidApi(
  rawQuery: string,
  config: InstagramProviderConfig
): Promise<RealInstagramProfile> {
  const rapidApiKey = config.rapidApiKey?.trim();
  if (!rapidApiKey) {
    throw new ProviderError('RAPIDAPI_KEY não configurado.', {
      statusCode: 503,
      code: 'PROVIDER_NOT_CONFIGURED',
      provider: 'rapidapi',
      missingEnv: ['RAPIDAPI_KEY'],
    });
  }

  const host = (config.rapidApiHost || DEFAULT_RAPIDAPI_IG_HOST).trim();
  const headers = buildRapidApiHeaders(config);
  let targetUsername = cleanInstagramUsername(rawQuery);

  // Keyword lookup first if input isn't a direct handle/URL
  if (!looksLikeUsername(rawQuery)) {
    const searchPath = (config.rapidApiSearchPath || '/v1/search_users').trim();
    const searchUrl = `https://${host}${searchPath}?search_query=${encodeURIComponent(rawQuery.trim())}`;
    const searchRes = await fetchJsonWithTimeout<any>(
      searchUrl,
      { method: 'GET', headers },
      20000,
      config.fetchImpl
    );

    if (!searchRes.ok) {
      const msg =
        searchRes.data?.message ||
        searchRes.data?.detail ||
        `HTTP ${searchRes.status}`;
      throw new ProviderError(`Erro na RapidAPI ao buscar usuários: ${msg}`, {
        statusCode: 502,
        code: 'PROVIDER_REQUEST_FAILED',
        provider: 'rapidapi',
        details: msg,
      });
    }

    const candidates =
      searchRes.data?.data?.items ||
      searchRes.data?.users ||
      searchRes.data?.items ||
      [];
    const first = Array.isArray(candidates)
      ? candidates.find((u: any) => u?.username || u?.user?.username)
      : null;

    if (!first) {
      throw new ProviderError(
        `Nenhum perfil público encontrado no Instagram para "${rawQuery.trim()}".`,
        {
          statusCode: 404,
          code: 'NOT_FOUND',
          provider: 'rapidapi',
        }
      );
    }
    targetUsername = cleanInstagramUsername(first.username || first.user?.username);
  }

  const profilePath = (config.rapidApiProfilePath || '/v1/info').trim();
  const profileUrl = `https://${host}${profilePath}?username_or_id_or_url=${encodeURIComponent(targetUsername)}`;
  const profileRes = await fetchJsonWithTimeout<any>(
    profileUrl,
    { method: 'GET', headers },
    20000,
    config.fetchImpl
  );

  if (profileRes.status === 404) {
    throw new ProviderError(`Perfil @${targetUsername} não encontrado no Instagram.`, {
      statusCode: 404,
      code: 'NOT_FOUND',
      provider: 'rapidapi',
    });
  }

  if (!profileRes.ok) {
    const msg =
      profileRes.data?.message ||
      profileRes.data?.detail ||
      `HTTP ${profileRes.status}`;
    throw new ProviderError(`Erro na RapidAPI ao consultar perfil: ${msg}`, {
      statusCode: 502,
      code: 'PROVIDER_REQUEST_FAILED',
      provider: 'rapidapi',
      details: msg,
    });
  }

  const rawProfile =
    profileRes.data?.data || profileRes.data?.user || profileRes.data;
  const normalized = normalizeProfileItem(rawProfile, 'rapidapi');

  if (!normalized) {
    throw new ProviderError(`Perfil @${targetUsername} não encontrado no Instagram.`, {
      statusCode: 404,
      code: 'NOT_FOUND',
      provider: 'rapidapi',
    });
  }

  return normalized;
}

export async function searchInstagramProfile(
  rawQuery: string,
  options: { provider?: InstagramProviderChoice } = {},
  config: InstagramProviderConfig
): Promise<RealInstagramProfile> {
  if (!rawQuery || !rawQuery.trim()) {
    throw new ProviderError(
      'Informe o @ do perfil, URL do Instagram ou palavra-chave para busca.',
      {
        statusCode: 400,
        code: 'INVALID_INPUT',
      }
    );
  }

  const choice: InstagramProviderChoice = options.provider || 'auto';
  const hasApify = Boolean(config.apifyToken?.trim());
  const hasRapidApi = Boolean(config.rapidApiKey?.trim());

  if (choice === 'apify') {
    return searchInstagramProfileViaApify(rawQuery, config);
  }
  if (choice === 'rapidapi') {
    return searchInstagramProfileViaRapidApi(rawQuery, config);
  }

  if (!hasApify && !hasRapidApi) {
    throw new ProviderError(
      'Nenhum provedor real do Instagram está configurado. Configure APIFY_API_TOKEN ou RAPIDAPI_KEY nas variáveis de ambiente.',
      {
        statusCode: 503,
        code: 'PROVIDER_NOT_CONFIGURED',
        missingEnv: ['APIFY_API_TOKEN', 'RAPIDAPI_KEY'],
      }
    );
  }

  const errors: string[] = [];
  let notFoundError: ProviderError | null = null;

  if (hasApify) {
    try {
      return await searchInstagramProfileViaApify(rawQuery, config);
    } catch (err: any) {
      if (err instanceof ProviderError && err.code === 'NOT_FOUND') {
        notFoundError = err;
      } else {
        errors.push(`Apify: ${err?.message || 'falha desconhecida'}`);
      }
    }
  }

  if (hasRapidApi) {
    try {
      return await searchInstagramProfileViaRapidApi(rawQuery, config);
    } catch (err: any) {
      if (err instanceof ProviderError && err.code === 'NOT_FOUND') {
        notFoundError = err;
      } else {
        errors.push(`RapidAPI: ${err?.message || 'falha desconhecida'}`);
      }
    }
  }

  if (notFoundError && errors.length === 0) {
    throw notFoundError;
  }

  throw new ProviderError(
    `Falha ao consultar o perfil do Instagram nos provedores reais configurados. ${errors.join(' | ')}`,
    {
      statusCode: 502,
      code: 'PROVIDER_REQUEST_FAILED',
      details: errors.join(' | '),
    }
  );
}

function buildApifyFollowersInput(actorId: string, username: string, count: number): Record<string, any> {
  const lower = actorId.toLowerCase();
  if (lower.includes('scraping_solutions')) {
    return {
      Account: [username],
      dataToScrape: 'Followers',
      resultsLimit: Math.max(25, count),
    };
  }
  if (lower.includes('devil_port369') || lower.includes('instagram-follower')) {
    return {
      username,
      max_records: count,
    };
  }
  return {
    usernames: [username],
    username,
    resultsLimit: count,
  };
}

export async function extractInstagramFollowersViaApify(
  options: InstagramFollowersOptions,
  config: InstagramProviderConfig
): Promise<{ provider: 'apify'; data: RealInstagramFollower[] }> {
  const token = config.apifyToken?.trim();
  if (!token) {
    throw new ProviderError('APIFY_API_TOKEN não configurado.', {
      statusCode: 503,
      code: 'PROVIDER_NOT_CONFIGURED',
      provider: 'apify',
      missingEnv: ['APIFY_API_TOKEN'],
    });
  }

  const targetUsername = cleanInstagramUsername(options.handle);
  const targetCount = Math.min(50, Math.max(1, Number(options.count) || 10));
  const followersActor = normalizeApifyActorId(
    config.apifyFollowersActorId || DEFAULT_APIFY_IG_FOLLOWERS_ACTOR
  );

  const rawFollowers = await runApifyActorSync<any>({
    actorId: followersActor,
    token,
    input: buildApifyFollowersInput(followersActor, targetUsername, targetCount),
    timeoutSeconds: 45,
    fetchImpl: config.fetchImpl,
  });

  const baseProfiles = rawFollowers
    .map((item) => normalizeProfileItem(item, 'apify'))
    .filter((item): item is RealInstagramProfile => Boolean(item))
    .slice(0, targetCount);

  let finalProfiles = baseProfiles;

  // Optional single batch enrichment via apify/instagram-profile-scraper to obtain real bios/contacts
  if (options.enrichProfiles && baseProfiles.length > 0) {
    const usernamesToEnrich = baseProfiles
      .filter((p) => !p.isPrivate && !p.bio)
      .slice(0, 15)
      .map((p) => p.username);

    if (usernamesToEnrich.length > 0) {
      try {
        const profileActor = normalizeApifyActorId(
          config.apifyProfileActorId || DEFAULT_APIFY_IG_PROFILE_ACTOR
        );
        const enrichedRaw = await runApifyActorSync<any>({
          actorId: profileActor,
          token,
          input: { usernames: usernamesToEnrich },
          timeoutSeconds: 40,
          fetchImpl: config.fetchImpl,
        });

        const enrichedByUsername = new Map<string, RealInstagramProfile>();
        for (const item of enrichedRaw) {
          const normalized = normalizeProfileItem(item, 'apify');
          if (normalized) {
            enrichedByUsername.set(normalized.username.toLowerCase(), normalized);
          }
        }

        finalProfiles = baseProfiles.map(
          (base) => enrichedByUsername.get(base.username.toLowerCase()) || base
        );
      } catch (enrichErr) {
        console.warn('Apify follower profile enrichment skipped:', enrichErr);
      }
    }
  }

  return {
    provider: 'apify',
    data: finalProfiles.map((p) => profileToFollower(p, options.niche)),
  };
}

export async function extractInstagramFollowersViaRapidApi(
  options: InstagramFollowersOptions,
  config: InstagramProviderConfig
): Promise<{ provider: 'rapidapi'; data: RealInstagramFollower[] }> {
  const rapidApiKey = config.rapidApiKey?.trim();
  if (!rapidApiKey) {
    throw new ProviderError('RAPIDAPI_KEY não configurado.', {
      statusCode: 503,
      code: 'PROVIDER_NOT_CONFIGURED',
      provider: 'rapidapi',
      missingEnv: ['RAPIDAPI_KEY'],
    });
  }

  const targetUsername = cleanInstagramUsername(options.handle);
  const targetCount = Math.min(50, Math.max(1, Number(options.count) || 10));
  const host = (config.rapidApiHost || DEFAULT_RAPIDAPI_IG_HOST).trim();
  const followersPath = (config.rapidApiFollowersPath || '/v1/followers').trim();
  const headers = buildRapidApiHeaders(config);

  const url = `https://${host}${followersPath}?username_or_id_or_url=${encodeURIComponent(
    targetUsername
  )}&amount=${targetCount}`;

  const response = await fetchJsonWithTimeout<any>(
    url,
    { method: 'GET', headers },
    25000,
    config.fetchImpl
  );

  if (!response.ok) {
    const msg =
      response.data?.message ||
      response.data?.detail ||
      `HTTP ${response.status}`;
    throw new ProviderError(`Erro na RapidAPI ao extrair seguidores: ${msg}`, {
      statusCode: 502,
      code: 'PROVIDER_REQUEST_FAILED',
      provider: 'rapidapi',
      details: msg,
    });
  }

  const rawItems =
    response.data?.data?.items ||
    response.data?.items ||
    response.data?.followers ||
    (Array.isArray(response.data) ? response.data : []);

  const baseProfiles: RealInstagramProfile[] = (Array.isArray(rawItems) ? rawItems : [])
    .map((item: any) => normalizeProfileItem(item, 'rapidapi'))
    .filter((item): item is RealInstagramProfile => Boolean(item))
    .slice(0, targetCount);

  let finalProfiles = baseProfiles;

  // Optional lightweight enrichment for public profiles (max 8 concurrent/batched to respect Vercel limits)
  if (options.enrichProfiles && baseProfiles.length > 0) {
    const toEnrich = baseProfiles.filter((p) => !p.isPrivate && !p.bio).slice(0, 8);
    if (toEnrich.length > 0) {
      const enrichedResults = await Promise.allSettled(
        toEnrich.map((p) => searchInstagramProfileViaRapidApi(p.username, config))
      );
      const enrichedMap = new Map<string, RealInstagramProfile>();
      for (const res of enrichedResults) {
        if (res.status === 'fulfilled') {
          enrichedMap.set(res.value.username.toLowerCase(), res.value);
        }
      }
      finalProfiles = baseProfiles.map(
        (base) => enrichedMap.get(base.username.toLowerCase()) || base
      );
    }
  }

  return {
    provider: 'rapidapi',
    data: finalProfiles.map((p) => profileToFollower(p, options.niche)),
  };
}

function applyFollowerFilters(
  followers: RealInstagramFollower[],
  options: InstagramFollowersOptions
): RealInstagramFollower[] {
  let result = followers;

  if (options.onlyWithPhone) {
    result = result.filter((f) => Boolean(f.phone));
  }

  if (options.onlyCommercial) {
    const commercial = result.filter((f) => f.isBusiness || f.isVerified || Boolean(f.email));
    // Only narrow if commercial metadata was actually present on the dataset; otherwise keep sorted by commercial likelihood
    if (commercial.length > 0) {
      result = commercial;
    }
  }

  return result.sort((a, b) => b.leadScore - a.leadScore);
}

export async function extractInstagramFollowers(
  options: InstagramFollowersOptions,
  config: InstagramProviderConfig
): Promise<{
  provider: 'apify' | 'rapidapi';
  totalExtracted: number;
  count: number;
  data: RealInstagramFollower[];
}> {
  if (!options.handle || !cleanInstagramUsername(options.handle)) {
    throw new ProviderError('Informe o @ do perfil alvo no Instagram.', {
      statusCode: 400,
      code: 'INVALID_INPUT',
    });
  }

  const choice: InstagramProviderChoice = options.provider || 'auto';
  const hasApify = Boolean(config.apifyToken?.trim());
  const hasRapidApi = Boolean(config.rapidApiKey?.trim());

  let result: { provider: 'apify' | 'rapidapi'; data: RealInstagramFollower[] };

  if (choice === 'apify') {
    result = await extractInstagramFollowersViaApify(options, config);
  } else if (choice === 'rapidapi') {
    result = await extractInstagramFollowersViaRapidApi(options, config);
  } else {
    if (!hasApify && !hasRapidApi) {
      throw new ProviderError(
        'Nenhum provedor real do Instagram está configurado. Configure APIFY_API_TOKEN ou RAPIDAPI_KEY nas variáveis de ambiente.',
        {
          statusCode: 503,
          code: 'PROVIDER_NOT_CONFIGURED',
          missingEnv: ['APIFY_API_TOKEN', 'RAPIDAPI_KEY'],
        }
      );
    }

    const errors: string[] = [];
    let succeeded: { provider: 'apify' | 'rapidapi'; data: RealInstagramFollower[] } | null = null;

    if (hasApify) {
      try {
        succeeded = await extractInstagramFollowersViaApify(options, config);
      } catch (err: any) {
        errors.push(`Apify: ${err?.message || 'falha desconhecida'}`);
      }
    }

    if (!succeeded && hasRapidApi) {
      try {
        succeeded = await extractInstagramFollowersViaRapidApi(options, config);
      } catch (err: any) {
        errors.push(`RapidAPI: ${err?.message || 'falha desconhecida'}`);
      }
    }

    if (!succeeded) {
      throw new ProviderError(
        `Falha ao extrair seguidores reais do Instagram. ${errors.join(' | ')}`,
        {
          statusCode: 502,
          code: 'PROVIDER_REQUEST_FAILED',
          details: errors.join(' | '),
        }
      );
    }

    result = succeeded;
  }

  const totalExtracted = result.data.length;
  const filtered = applyFollowerFilters(result.data, options);

  return {
    provider: result.provider,
    totalExtracted,
    count: filtered.length,
    data: filtered,
  };
}
