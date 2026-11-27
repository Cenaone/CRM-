import { Lead, LeadStage } from '../types';

export function formatWhatsAppPhone(phone: string): string {
  if (!phone) return '';
  // Remove non digits
  const cleaned = phone.replace(/\D/g, '');
  if (cleaned.startsWith('55') && cleaned.length >= 12) {
    const ddd = cleaned.slice(2, 4);
    const firstPart = cleaned.slice(4, 9);
    const secondPart = cleaned.slice(9);
    return `+55 (${ddd}) ${firstPart}-${secondPart}`;
  }
  return phone;
}

export function cleanPhoneForWa(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (!digits) return '';
  if (!digits.startsWith('55') && (digits.length === 10 || digits.length === 11)) {
    return `55${digits}`;
  }
  return digits;
}

export function createWhatsAppWebUrl(phone: string, text?: string): string {
  const cleanNumber = cleanPhoneForWa(phone);
  const encodedText = text ? encodeURIComponent(text) : '';
  return `https://wa.me/${cleanNumber}${encodedText ? `?text=${encodedText}` : ''}`;
}

export function formatCurrencyBRL(value?: number): string {
  if (value === undefined || value === null) return 'R$ 0';
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    maximumFractionDigits: 0,
  }).format(value);
}

export function formatRelativeDate(isoDate?: string): string {
  if (!isoDate) return 'Sem contato';
  try {
    const date = new Date(isoDate);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMs / 3600000);
    const diffDays = Math.floor(diffMs / (3600000 * 24));

    if (diffMins < 1) return 'Agora mesmo';
    if (diffMins < 60) return `Há ${diffMins} min`;
    if (diffHours < 24) return `Há ${diffHours} h`;
    if (diffDays === 1) return 'Ontem';
    if (diffDays < 30) return `Há ${diffDays} dias`;
    return date.toLocaleDateString('pt-BR');
  } catch {
    return isoDate;
  }
}

export const STAGE_CONFIG: Record<LeadStage, { label: string; bg: string; text: string; border: string; dot: string }> = {
  new: {
    label: 'Novo Lead',
    bg: 'bg-blue-500/10',
    text: 'text-blue-400',
    border: 'border-blue-500/20',
    dot: 'bg-blue-400',
  },
  qualified: {
    label: 'Qualificado',
    bg: 'bg-purple-500/10',
    text: 'text-purple-400',
    border: 'border-purple-500/20',
    dot: 'bg-purple-400',
  },
  contacted: {
    label: 'Contato Feito',
    bg: 'bg-amber-500/10',
    text: 'text-amber-400',
    border: 'border-amber-500/20',
    dot: 'bg-amber-400',
  },
  negotiation: {
    label: 'Negociação',
    bg: 'bg-indigo-500/10',
    text: 'text-indigo-400',
    border: 'border-indigo-500/20',
    dot: 'bg-indigo-400',
  },
  won: {
    label: 'Fechado (Ganho)',
    bg: 'bg-emerald-500/10',
    text: 'text-emerald-400',
    border: 'border-emerald-500/20',
    dot: 'bg-emerald-400',
  },
  lost: {
    label: 'Perdido',
    bg: 'bg-rose-500/10',
    text: 'text-rose-400',
    border: 'border-rose-500/20',
    dot: 'bg-rose-400',
  },
};

export function renderMessageTemplate(templateContent: string, lead: Lead): string {
  const firstName = lead.name ? lead.name.split(' ')[0] : 'tudo bem';
  return templateContent
    .replace(/{nome}/g, firstName)
    .replace(/{nome_completo}/g, lead.name)
    .replace(/{empresa}/g, lead.company || 'sua empresa')
    .replace(/{instagram}/g, lead.instagram || '')
    .replace(/{nicho}/g, lead.niche || lead.nicho || 'seu segmento')
    .replace(/{anuncio_titulo}/g, lead.adData?.headline || 'anúncios ativos na Meta')
    .replace(/{dias_ativo}/g, String(lead.adData?.daysActive || '15'));
}
