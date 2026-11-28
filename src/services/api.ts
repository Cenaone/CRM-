import { supabase } from './supabase';

export interface AdAnalysisResponse {
  brandName: string;
  headline: string;
  creativeFormat: string;
  estimatedDaysActive: number | null;
  hookAngle: string;
  targetAudience: string;
  offerSummary: string;
  strengths: string[];
  weaknessesAndGaps: string[];
  pitchAngle: string;
  recommendedWhatsappMessage: string;
  instagramHandle?: string | null;
  phone?: string | null;
  email?: string | null;
  mediaThumbnail?: string | null;
  estimatedSpend?: string | null;
  sourceProvider?: 'apify' | 'meta_ad_library_api' | null;
}

export interface RealMetaAdResult {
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

export interface MetaAdsSearchResponse {
  provider: 'apify' | 'meta_ad_library_api';
  count: number;
  data: RealMetaAdResult[];
}

export interface PitchVariation {
  id: string;
  title: string;
  text: string;
  cta: string;
  explanation: string;
}

export interface ExtractedFollower {
  name: string;
  instagram: string;
  username?: string;
  company: string | null;
  phone: string | null;
  email: string | null;
  bio: string;
  externalLink?: string | null;
  followersCount: number | null;
  niche: string | null;
  isVerified?: boolean;
  isBusiness?: boolean;
  isPrivate?: boolean;
  profilePicture?: string | null;
  leadScore: number;
  sourceProvider?: 'apify' | 'rapidapi';
}

export interface ExtractFollowersResponse {
  provider: 'apify' | 'rapidapi';
  totalExtracted: number;
  count: number;
  data: ExtractedFollower[];
}

export interface InstagramProfileData {
  handle: string;
  username?: string;
  name: string;
  bio: string;
  phone?: string | null;
  email?: string | null;
  externalLink?: string | null;
  followersCount?: number | null;
  followingCount?: number | null;
  postsCount?: number | null;
  niche?: string | null;
  city?: string | null;
  isVerified?: boolean;
  isBusiness?: boolean;
  isPrivate?: boolean;
  profilePicture?: string | null;
  summary?: string | null;
  opportunity?: string | null;
  sourceProvider?: 'apify' | 'rapidapi';
}

export class ApiError extends Error {
  status: number;
  code?: string;
  missingEnv?: string[];
  details?: string;

  constructor(
    message: string,
    options: { status: number; code?: string; missingEnv?: string[]; details?: string }
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = options.status;
    this.code = options.code;
    this.missingEnv = options.missingEnv;
    this.details = options.details;
  }
}

async function parseErrorResponse(res: Response, fallbackMessage: string): Promise<ApiError> {
  const errBody = await res.json().catch(() => ({}));
  return new ApiError(errBody.error || fallbackMessage, {
    status: res.status,
    code: errBody.code,
    missingEnv: errBody.missingEnv,
    details: errBody.details,
  });
}

async function getAuthHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };

  try {
    if (supabase) {
      const { data } = await supabase.auth.getSession();
      if (data?.session?.access_token) {
        headers['Authorization'] = `Bearer ${data.session.access_token}`;
      }
    }
  } catch {
    // Graceful fallback
  }

  // Fallback demo user header if running locally without Supabase credentials
  if (!headers['Authorization']) {
    const demo = localStorage.getItem('adlead_crm_demo_user_session');
    if (demo) {
      try {
        const parsed = JSON.parse(demo);
        headers['Authorization'] = `Bearer demo-token-${parsed.id || 'usr'}`;
        headers['x-user-id'] = parsed.id || 'demo-user-123';
      } catch {}
    }
  }

  return headers;
}

export const ApiService = {
  async searchMetaAds(params: {
    query?: string;
    url?: string;
    pageId?: string;
    country?: string;
    activeStatus?: 'active' | 'inactive' | 'all';
    limit?: number;
    provider?: 'auto' | 'apify' | 'meta_api';
  }): Promise<MetaAdsSearchResponse> {
    const headers = await getAuthHeaders();
    const res = await fetch('/api/meta-ads/search', {
      method: 'POST',
      headers,
      body: JSON.stringify(params),
    });

    if (!res.ok) {
      throw await parseErrorResponse(res, 'Falha ao buscar anúncios na Biblioteca da Meta');
    }

    const json = await res.json();
    return {
      provider: json.provider,
      count: json.count ?? (json.data?.length || 0),
      data: json.data || [],
    };
  },

  async analyzeAd(params: {
    url?: string;
    rawText?: string;
    brandName?: string;
    niche?: string;
    daysActive?: number | null;
    fetchLive?: boolean;
  }): Promise<AdAnalysisResponse> {
    const headers = await getAuthHeaders();
    const res = await fetch('/api/analyze-ad', {
      method: 'POST',
      headers,
      body: JSON.stringify(params),
    });

    if (!res.ok) {
      throw await parseErrorResponse(res, 'Falha ao analisar anúncio');
    }

    const data = await res.json();
    return data.data;
  },

  async generatePitches(params: {
    contactName?: string;
    companyName?: string;
    instagram?: string;
    niche?: string;
    adReference?: string;
    customGoal?: string;
    tone?: string;
  }): Promise<PitchVariation[]> {
    const headers = await getAuthHeaders();
    const res = await fetch('/api/generate-whatsapp-pitch', {
      method: 'POST',
      headers,
      body: JSON.stringify(params),
    });

    if (!res.ok) {
      throw await parseErrorResponse(res, 'Falha ao gerar abordagens');
    }

    const data = await res.json();
    return data.data?.pitches || [];
  },

  async searchInstagramProfile(
    query: string,
    options?: { provider?: 'auto' | 'apify' | 'rapidapi' }
  ): Promise<InstagramProfileData> {
    const headers = await getAuthHeaders();
    const res = await fetch('/api/search-instagram-profile', {
      method: 'POST',
      headers,
      body: JSON.stringify({ query, provider: options?.provider || 'auto' }),
    });

    if (!res.ok) {
      throw await parseErrorResponse(res, 'Falha ao buscar perfil do Instagram');
    }

    const data = await res.json();
    return data.data;
  },

  async extractInstagramFollowers(params: {
    handle: string;
    count: number;
    niche?: string;
    onlyWithPhone?: boolean;
    onlyCommercial?: boolean;
    enrichProfiles?: boolean;
    provider?: 'auto' | 'apify' | 'rapidapi';
  }): Promise<ExtractFollowersResponse> {
    const headers = await getAuthHeaders();
    const res = await fetch('/api/extract-instagram-followers', {
      method: 'POST',
      headers,
      body: JSON.stringify(params),
    });

    if (!res.ok) {
      throw await parseErrorResponse(res, 'Falha ao extrair seguidores do Instagram');
    }

    const json = await res.json();
    return {
      provider: json.provider,
      totalExtracted: json.totalExtracted ?? (json.data?.length || 0),
      count: json.count ?? (json.data?.length || 0),
      data: json.data || [],
    };
  },
};
