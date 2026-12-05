import { Lead, AdLibraryItem, MessageTemplate, WhatsAppConnection, Campaign } from '../types';
import {
  INITIAL_LEADS,
  INITIAL_AD_LIBRARY,
  INITIAL_TEMPLATES,
  INITIAL_WHATSAPP_CONFIG,
} from '../data/initialData';

const KEYS = {
  LEADS: 'adlead_leads_v1',
  AD_LIBRARY: 'adlead_ads_v1',
  TEMPLATES: 'adlead_templates_v1',
  WHATSAPP: 'adlead_whatsapp_v1',
  CAMPAIGNS: 'adlead_campaigns_v1',
};

export const StorageService = {
  getLeads(): Lead[] {
    try {
      const data = localStorage.getItem(KEYS.LEADS);
      if (data) return JSON.parse(data);
    } catch (e) {
      console.error('Error reading leads from localStorage:', e);
    }
    this.saveLeads(INITIAL_LEADS);
    return INITIAL_LEADS;
  },

  saveLeads(leads: Lead[]): void {
    try {
      localStorage.setItem(KEYS.LEADS, JSON.stringify(leads));
    } catch (e) {
      console.error('Error saving leads to localStorage:', e);
    }
  },

  getAdLibrary(): AdLibraryItem[] {
    const legacyMockIds = new Set(['ad-01', 'ad-02', 'ad-03', 'ad-04', 'ad-05']);
    try {
      const data = localStorage.getItem(KEYS.AD_LIBRARY);
      if (data) {
        const parsed = JSON.parse(data);
        if (Array.isArray(parsed)) {
          const cleaned = parsed.filter((ad: any) => ad && !legacyMockIds.has(ad.id));
          if (cleaned.length !== parsed.length) {
            this.saveAdLibrary(cleaned);
          }
          return cleaned;
        }
      }
    } catch (e) {
      console.error('Error reading ads from localStorage:', e);
    }
    this.saveAdLibrary(INITIAL_AD_LIBRARY);
    return INITIAL_AD_LIBRARY;
  },

  saveAdLibrary(ads: AdLibraryItem[]): void {
    try {
      localStorage.setItem(KEYS.AD_LIBRARY, JSON.stringify(ads));
    } catch (e) {
      console.error('Error saving ads to localStorage:', e);
    }
  },

  getTemplates(): MessageTemplate[] {
    try {
      const data = localStorage.getItem(KEYS.TEMPLATES);
      if (data) return JSON.parse(data);
    } catch (e) {
      console.error('Error reading templates from localStorage:', e);
    }
    this.saveTemplates(INITIAL_TEMPLATES);
    return INITIAL_TEMPLATES;
  },

  saveTemplates(templates: MessageTemplate[]): void {
    try {
      localStorage.setItem(KEYS.TEMPLATES, JSON.stringify(templates));
    } catch (e) {
      console.error('Error saving templates to localStorage:', e);
    }
  },

  getWhatsAppConnection(): WhatsAppConnection {
    try {
      const data = localStorage.getItem(KEYS.WHATSAPP);
      if (data) {
        const parsed = JSON.parse(data);
        if (parsed && parsed.phoneNumber === '+55 11 99281-4420') {
          this.saveWhatsAppConnection(INITIAL_WHATSAPP_CONFIG);
          return INITIAL_WHATSAPP_CONFIG;
        }
        return parsed;
      }
    } catch (e) {
      console.error('Error reading WhatsApp config:', e);
    }
    this.saveWhatsAppConnection(INITIAL_WHATSAPP_CONFIG);
    return INITIAL_WHATSAPP_CONFIG;
  },

  saveWhatsAppConnection(config: WhatsAppConnection): void {
    try {
      localStorage.setItem(KEYS.WHATSAPP, JSON.stringify(config));
    } catch (e) {
      console.error('Error saving WhatsApp config:', e);
    }
  },

  getCampaigns(): Campaign[] {
    try {
      const data = localStorage.getItem(KEYS.CAMPAIGNS);
      if (data) return JSON.parse(data);
    } catch (e) {
      console.error('Error reading campaigns:', e);
    }
    return [
      {
        id: 'camp-01',
        title: 'Disparo Anúncios Ativos (>30 dias)',
        targetStage: 'new',
        targetSource: 'ad_library',
        templateId: 'tmpl-ad-hook',
        status: 'completed',
        totalLeads: 8,
        sentCount: 8,
        repliedCount: 5,
        createdAt: '2026-10-25T14:00:00Z',
        delayPerMessage: 20,
      },
    ];
  },

  saveCampaigns(campaigns: Campaign[]): void {
    try {
      localStorage.setItem(KEYS.CAMPAIGNS, JSON.stringify(campaigns));
    } catch (e) {
      console.error('Error saving campaigns:', e);
    }
  },

  resetAll(): void {
    localStorage.clear();
  },
};
