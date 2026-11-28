export type LeadStage = 'new' | 'qualified' | 'contacted' | 'negotiation' | 'won' | 'lost';

export type LeadSource = 'ad_library' | 'instagram_scrape' | 'csv_import' | 'manual';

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
  phone?: string;
  email?: string;
  sourceProvider?: 'apify' | 'meta_ad_library_api';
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
