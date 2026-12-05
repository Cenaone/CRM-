import { ensureSupabaseClient } from './supabase';
import { AdLibraryItem, MapSearchArea, MapsProspect, MapsSearchEngine } from '../types';

export interface GroundingSource {
  title: string;
  url: string;
}

export interface MapsSearchResult {
  prospects: MapsProspect[];
  engine: MapsSearchEngine;
  query: string;
  sources?: GroundingSource[];
}

export interface AdAnalysisResponse {
  brandName: string;
  headline: string;
  creativeFormat: string;
  estimatedDaysActive: number;
  hookAngle: string;
  targetAudience: string;
  offerSummary: string;
  strengths: string[];
  weaknessesAndGaps: string[];
  pitchAngle: string;
  recommendedWhatsappMessage: string;
  sources?: GroundingSource[];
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
  company: string;
  phone: string;
  email: string;
  bio: string;
  followersCount: number;
  niche: string;
  leadScore: number;
}

export interface ExtractedFollowersResult {
  followers: ExtractedFollower[];
  detectedNiche?: string;
  sources?: GroundingSource[];
}

export interface InstagramProfileData {
  handle: string;
  name: string;
  bio: string;
  phone?: string;
  email?: string;
  externalLink?: string;
  followersCount?: number;
  niche?: string;
  city?: string;
  isVerified?: boolean;
  isBusiness?: boolean;
  profilePicture?: string;
  summary?: string;
  opportunity?: string;
  sources?: GroundingSource[];
}

export interface SearchAdsResult {
  ads: AdLibraryItem[];
  sources?: GroundingSource[];
}

async function getAuthHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };

  try {
    const client = await ensureSupabaseClient();
    if (client) {
      const { data } = await client.auth.getSession();
      if (data?.session?.access_token) {
        headers['Authorization'] = `Bearer ${data.session.access_token}`;
      }
    }
  } catch {
    // Session retrieval failed; server will enforce authentication
  }

  return headers;
}

async function parseApiResponse<T>(res: Response, fallbackError: string): Promise<T> {
  const contentType = res.headers.get('content-type') || '';
  const isJson = contentType.includes('application/json');

  if (!res.ok) {
    if (isJson) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || `${fallbackError} (HTTP ${res.status})`);
    }
    if (res.status === 404) {
      throw new Error(
        'Endpoint da API não encontrado (HTTP 404). Verifique se as funções em /api foram publicadas corretamente na Vercel.'
      );
    }
    if (res.status === 504) {
      throw new Error(
        'Tempo limite da consulta excedido no servidor (HTTP 504). Tente novamente com uma busca mais específica.'
      );
    }
    throw new Error(`${fallbackError} (HTTP ${res.status})`);
  }

  if (!isJson) {
    throw new Error(
      'Resposta inválida do servidor (esperado JSON). Verifique o deploy das rotas /api na Vercel.'
    );
  }

  return (await res.json()) as T;
}

export const ApiService = {
  async analyzeAd(params: {
    url?: string;
    rawText?: string;
    brandName?: string;
    niche?: string;
  }): Promise<AdAnalysisResponse> {
    const headers = await getAuthHeaders();
    const res = await fetch('/api/analyze-ad', {
      method: 'POST',
      headers,
      body: JSON.stringify(params),
    });

    const payload = await parseApiResponse<{ data: AdAnalysisResponse }>(
      res,
      'Falha ao analisar anúncio'
    );
    return payload.data;
  },

  async searchAds(params: { query?: string; niche?: string }): Promise<SearchAdsResult> {
    const headers = await getAuthHeaders();
    const res = await fetch('/api/search-ads', {
      method: 'POST',
      headers,
      body: JSON.stringify(params),
    });

    const payload = await parseApiResponse<{
      data: AdLibraryItem[];
      sources?: GroundingSource[];
    }>(res, 'Falha ao buscar anunciantes no Google');

    return {
      ads: payload.data || [],
      sources: payload.sources || [],
    };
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

    const payload = await parseApiResponse<{ data?: { pitches?: PitchVariation[] } }>(
      res,
      'Falha ao gerar abordagens'
    );
    return payload.data?.pitches || [];
  },

  async searchInstagramProfile(query: string): Promise<InstagramProfileData> {
    const headers = await getAuthHeaders();
    const res = await fetch('/api/search-instagram-profile', {
      method: 'POST',
      headers,
      body: JSON.stringify({ query }),
    });

    const payload = await parseApiResponse<{ data: InstagramProfileData }>(
      res,
      'Falha ao buscar perfil do Instagram'
    );
    return payload.data;
  },

  async extractInstagramFollowers(params: {
    handle: string;
    count: number;
    niche?: string;
    onlyWithPhone?: boolean;
    onlyCommercial?: boolean;
  }): Promise<ExtractedFollowersResult> {
    const headers = await getAuthHeaders();
    const res = await fetch('/api/extract-instagram-followers', {
      method: 'POST',
      headers,
      body: JSON.stringify(params),
    });

    const payload = await parseApiResponse<{
      data?: ExtractedFollower[];
      detectedNiche?: string;
      sources?: GroundingSource[];
    }>(res, 'Falha ao buscar perfis relacionados no Google');

    return {
      followers: payload.data || [],
      detectedNiche: payload.detectedNiche,
      sources: payload.sources || [],
    };
  },

  async searchGoogleMaps(params: {
    niche: string;
    city: string;
    maxResults?: number;
    enrichSocial?: boolean;
    provider?: 'auto' | MapsSearchEngine;
    onlyWithoutOwnSite?: boolean;
    area?: MapSearchArea;
  }): Promise<MapsSearchResult> {
    let authTimer: ReturnType<typeof setTimeout> | undefined;
    const headers = await Promise.race([
      getAuthHeaders(),
      new Promise<never>((_, reject) => { authTimer = setTimeout(() => reject(new Error('A sessão demorou para responder. Atualize a página e tente novamente.')), 10000); }),
    ]).finally(() => { if (authTimer) clearTimeout(authTimer); });
    const res = await fetch('/api/maps/search', {
      method: 'POST', headers, body: JSON.stringify(params), signal: AbortSignal.timeout(50000),
    }).catch((error: Error) => {
      if (error.name === 'TimeoutError' || error.name === 'AbortError') throw new Error('A busca no mapa demorou mais que o esperado. Tente novamente em alguns minutos.');
      throw error;
    });

    const payload = await parseApiResponse<{
      data?: MapsProspect[];
      engine?: MapsSearchEngine;
      query?: string;
      sources?: GroundingSource[];
    }>(res, 'Falha ao buscar empresas no mapa');

    const engine: MapsSearchEngine =
      payload.engine === 'serper' ||
      payload.engine === 'openstreetmap' ||
      payload.engine === 'google_search_gemini'
        ? payload.engine
        : 'places_api';

    return {
      prospects: payload.data || [],
      engine,
      query: payload.query || `${params.niche} em ${params.city}`,
      sources: payload.sources || [],
    };
  },

  async getPublicMapsApiKey(): Promise<string> {
    const buildKey =
      (typeof import.meta !== 'undefined' && (import.meta as any).env?.VITE_GOOGLE_MAPS_API_KEY) ||
      '';
    if (buildKey && !String(buildKey).includes('placeholder')) {
      return String(buildKey).trim();
    }
    try {
      const res = await fetch('/api/config/public', {
        method: 'GET',
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) return '';
      const data = await res.json();
      return typeof data?.googleMapsApiKey === 'string' ? data.googleMapsApiKey.trim() : '';
    } catch {
      return '';
    }
  },

  async getWhatsAppStatus(): Promise<{
    configured: boolean;
    provider: 'evolution' | 'zapi' | 'none';
    status: 'connected' | 'connecting' | 'disconnected';
    phoneNumber?: string;
    instanceName?: string;
    message?: string;
  }> {
    const headers = await getAuthHeaders();
    const res = await fetch('/api/whatsapp/status', { method: 'GET', headers });
    return parseApiResponse(res, 'Falha ao consultar status do WhatsApp');
  },

  async generateWhatsAppQr(): Promise<{
    provider: 'evolution' | 'zapi';
    status: 'connected' | 'connecting' | 'disconnected';
    qrCodeDataUrl?: string;
    pairingCode?: string;
    phoneNumber?: string;
    message?: string;
  }> {
    const headers = await getAuthHeaders();
    const res = await fetch('/api/whatsapp/qr', { method: 'POST', headers });
    return parseApiResponse(res, 'Falha ao gerar QR Code do WhatsApp');
  },

  async logoutWhatsApp(): Promise<{ success: boolean }> {
    const headers = await getAuthHeaders();
    const res = await fetch('/api/whatsapp/logout', { method: 'POST', headers });
    return parseApiResponse(res, 'Falha ao desconectar WhatsApp');
  },

  async sendWhatsAppMessage(params: {
    phone: string;
    text: string;
  }): Promise<{ success: boolean; provider?: string }> {
    const headers = await getAuthHeaders();
    const res = await fetch('/api/whatsapp/send', {
      method: 'POST',
      headers,
      body: JSON.stringify(params),
    });
    return parseApiResponse(res, 'Falha ao enviar mensagem pelo WhatsApp');
  },
};
