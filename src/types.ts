export type LeadStage = 'new' | 'qualified' | 'contacted' | 'negotiation' | 'won' | 'lost';

export type LeadSource = 'ad_library' | 'instagram_scrape' | 'csv_import' | 'manual' | 'google_maps';

export interface MapsData {
  googlePlaceId?: string;
  address?: string;
  city?: string;
  website?: string;
  googleMapsUrl?: string;
  rating?: number;
  reviewsCount?: number;
  category?: string;
  latitude?: number;
  longitude?: number;
}

export type MapsSearchEngine = 'places_api' | 'serper' | 'openstreetmap' | 'google_search_gemini';

export type MapSearchArea =
  | {
      type: 'bounds';
      south: number;
      west: number;
      north: number;
      east: number;
    }
  | {
      type: 'circle';
      lat: number;
      lng: number;
      radiusMeters: number;
    };

export interface MapsProspect {
  id: string;
  googlePlaceId?: string;
  name: string;
  category: string;
  phone: string;
  website: string;
  hasOwnWebsite?: boolean;
  socialHandle: string;
  socialUrl?: string;
  address: string;
  city: string;
  rating?: number;
  reviewsCount?: number;
  googleMapsUrl: string;
  latitude?: number;
  longitude?: number;
  coordsExpiresAt?: string;
  outreachMessage?: string;
  importedToCrm?: boolean;
}

export interface MapsProspectReport {
  id: string;
  title: string;
  niche: string;
  city: string;
  query: string;
  engine: MapsSearchEngine;
  totalResults: number;
  createdAt: string;
  prospects: MapsProspect[];
}

export interface AdData {
  url?: string;
  adId?: string;
  headline?: string;
  copy?: string;
  creativeFormat?: 'Vídeo Reel' | 'Carrossel' | 'Imagem Única' | 'Stories';
  daysActive?: number;
  hookAngle?: string;
  targetAudience?: string;
  offerSummary?: string;
  weaknessesAndGaps?: string[];
  recommendedPitch?: string;
  estimatedSpend?: string;
}

export interface InstagramData {
  handle: string;
  bio?: string;
  followersCount?: number;
  followingCount?: number;
  isVerified?: boolean;
  businessCategory?: string;
  recentPostTopic?: string;
}

export interface MessageLog {
  id: string;
  sender: 'user' | 'lead';
  text: string;
  timestamp: string;
  status: 'sent' | 'delivered' | 'read';
}

export interface Lead {
  id: string;
  name: string;
  company: string;
  instagram: string; // e.g. @clinica_vitta
  phone: string; // WhatsApp phone e.g. +55 11 98765-4321
  email: string;
  niche: string;
  nicho?: string;
  stage: LeadStage;
  source: LeadSource;
  leadScore: number; // 0 - 100
  estimatedValue?: number; // R$
  createdAt: string;
  lastContactAt?: string;
  notes: string;
  tags: string[];
  website?: string;
  address?: string;
  googlePlaceId?: string;
  mapsData?: MapsData;
  adData?: AdData;
  instagramData?: InstagramData;
  messagesHistory: MessageLog[];
}

export interface WhatsAppConnection {
  status: 'disconnected' | 'connecting' | 'connected';
  phoneNumber: string;
  deviceModel: string;
  connectedAt: string | null;
  dailySentCount: number;
  dailyLimit: number;
  minDelaySeconds: number;
  maxDelaySeconds: number;
  antiBanSafeMode: boolean;
}

export interface AdLibraryItem {
  id: string;
  brandName: string;
  instagramHandle: string;
  pageName: string;
  pageCategory: string;
  headline: string;
  copy: string;
  mediaType: 'video' | 'carousel' | 'image';
  mediaThumbnail: string;
  startDate: string;
  daysActive: number;
  platforms: ('instagram' | 'facebook' | 'messenger')[];
  estimatedSpend: string;
  hookAngle: string;
  targetNiche: string;
  adUrl: string;
  weaknesses: string[];
  suggestedAngle: string;
  suggestedPitch: string;
}

export interface MessageTemplate {
  id: string;
  title: string;
  category: 'ad_hook' | 'instagram_direct' | 'followup' | 'quick_question';
  content: string;
  variables: string[];
}

export interface Campaign {
  id: string;
  title: string;
  targetStage: LeadStage | 'all';
  targetSource: LeadSource | 'all';
  templateId: string;
  customMessage?: string;
  status: 'draft' | 'running' | 'completed' | 'paused';
  totalLeads: number;
  sentCount: number;
  repliedCount: number;
  createdAt: string;
  delayPerMessage: number; // seconds
}
