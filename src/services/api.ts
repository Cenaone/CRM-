import { supabase } from './supabase';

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

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Falha ao analisar anúncio');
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
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Falha ao gerar abordagens');
    }

    const data = await res.json();
    return data.data?.pitches || [];
  },

  async searchInstagramProfile(query: string): Promise<InstagramProfileData> {
    const headers = await getAuthHeaders();
    const res = await fetch('/api/search-instagram-profile', {
      method: 'POST',
      headers,
      body: JSON.stringify({ query }),
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Falha ao buscar perfil do Instagram');
    }

    const data = await res.json();
    return data.data;
  },

  async extractInstagramFollowers(params: {
    handle: string;
    count: number;
    niche?: string;
  }): Promise<ExtractedFollower[]> {
    const headers = await getAuthHeaders();
    const res = await fetch('/api/extract-instagram-followers', {
      method: 'POST',
      headers,
      body: JSON.stringify(params),
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Falha ao extrair seguidores do Instagram');
    }

    const data = await res.json();
    return data.data || [];
  },
};
