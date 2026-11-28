export type FetchLike = typeof fetch;

export type ProviderErrorCode =
  | 'PROVIDER_NOT_CONFIGURED'
  | 'PROVIDER_REQUEST_FAILED'
  | 'NOT_FOUND'
  | 'INVALID_INPUT';

export class ProviderError extends Error {
  statusCode: number;
  code: ProviderErrorCode;
  provider?: string;
  missingEnv?: string[];
  details?: string;

  constructor(
    message: string,
    options: {
      statusCode: number;
      code: ProviderErrorCode;
      provider?: string;
      missingEnv?: string[];
      details?: string;
    }
  ) {
    super(message);
    this.name = 'ProviderError';
    this.statusCode = options.statusCode;
    this.code = options.code;
    this.provider = options.provider;
    this.missingEnv = options.missingEnv;
    this.details = options.details;
  }
}

export function normalizeApifyActorId(actorId: string): string {
  return actorId.trim().replace('/', '~');
}

export async function fetchJsonWithTimeout<T = any>(
  url: string,
  init: RequestInit = {},
  timeoutMs = 45000,
  fetchImpl: FetchLike = fetch
): Promise<{ status: number; ok: boolean; data: T; rawText: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetchImpl(url, {
      ...init,
      signal: controller.signal,
    });
    const rawText = await response.text();
    let data: any = null;
    if (rawText) {
      try {
        data = JSON.parse(rawText);
      } catch {
        data = rawText;
      }
    }
    return {
      status: response.status,
      ok: response.ok,
      data: data as T,
      rawText,
    };
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      throw new ProviderError(`Tempo limite excedido ao consultar provedor externo (${timeoutMs}ms).`, {
        statusCode: 504,
        code: 'PROVIDER_REQUEST_FAILED',
        details: `Timeout after ${timeoutMs}ms`,
      });
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export async function runApifyActorSync<T = any>(params: {
  actorId: string;
  token: string;
  input: Record<string, any>;
  timeoutSeconds?: number;
  memoryMbytes?: number;
  fetchImpl?: FetchLike;
}): Promise<T[]> {
  const {
    actorId,
    token,
    input,
    timeoutSeconds = 45,
    memoryMbytes = 1024,
    fetchImpl = fetch,
  } = params;

  const normalizedActor = normalizeApifyActorId(actorId);
  const url = `https://api.apify.com/v2/actors/${encodeURIComponent(
    normalizedActor
  )}/run-sync-get-dataset-items?timeout=${timeoutSeconds}&memory=${memoryMbytes}&format=json&maxItems=50&maxTotalChargeUsd=0.10`;

  const result = await fetchJsonWithTimeout<any>(
    url,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(input),
    },
    (timeoutSeconds + 5) * 1000,
    fetchImpl
  );

  if (!result.ok) {
    const apiMessage =
      result.data?.error?.message ||
      (typeof result.data === 'string' ? result.data.slice(0, 300) : `HTTP ${result.status}`);
    throw new ProviderError(`Erro na API da Apify (${normalizedActor}): ${apiMessage}`, {
      statusCode: result.status === 401 || result.status === 403 ? 502 : 502,
      code: 'PROVIDER_REQUEST_FAILED',
      provider: 'apify',
      details: apiMessage,
    });
  }

  if (Array.isArray(result.data)) {
    return result.data as T[];
  }

  if (Array.isArray(result.data?.items)) {
    return result.data.items as T[];
  }

  return [];
}

/**
 * Extracts ONLY genuinely present phone/WhatsApp and email from real scraped text/fields.
 * Never fabricates or guesses contact info.
 */
export function extractPublicContacts(sources: {
  bio?: string | null;
  externalUrl?: string | null;
  publicPhone?: string | null;
  publicEmail?: string | null;
}): { phone: string | null; email: string | null } {
  const bio = typeof sources.bio === 'string' ? sources.bio : '';
  const externalUrl = typeof sources.externalUrl === 'string' ? sources.externalUrl : '';

  // 1. Phone: prefer explicit business/public phone field
  let phone: string | null =
    typeof sources.publicPhone === 'string' && sources.publicPhone.trim()
      ? sources.publicPhone.trim()
      : null;

  // 2. Check wa.me / api.whatsapp.com links in externalUrl or bio
  if (!phone) {
    const combinedLinks = `${externalUrl} ${bio}`;
    const waLinkMatch = combinedLinks.match(
      /(?:wa\.me\/|api\.whatsapp\.com\/send\?[^ \n]*phone=)(\+?\d{10,15})/i
    );
    if (waLinkMatch && waLinkMatch[1]) {
      const digits = waLinkMatch[1].replace(/\D/g, '');
      phone = digits.startsWith('55') && digits.length >= 12 ? `+${digits}` : `+${digits}`;
    }
  }

  // 3. Check explicit phone number pattern in bio
  if (!phone && bio) {
    const phoneRegex = /(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{2}\)?[\s.-]?)9?\d{4}[\s.-]?\d{4}/;
    const match = bio.match(phoneRegex);
    if (match && match[0]) {
      const digits = match[0].replace(/\D/g, '');
      if (digits.length >= 10 && digits.length <= 15) {
        phone = match[0].trim();
      }
    }
  }

  // 4. Email: prefer explicit business/public email field
  let email: string | null =
    typeof sources.publicEmail === 'string' && sources.publicEmail.trim()
      ? sources.publicEmail.trim()
      : null;

  if (!email && bio) {
    const emailMatch = bio.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
    if (emailMatch && emailMatch[0]) {
      email = emailMatch[0].trim().toLowerCase();
    }
  }

  return { phone, email };
}

export function calculateDaysActive(startDateValue: unknown): {
  startDate: string | null;
  daysActive: number | null;
} {
  if (startDateValue === null || startDateValue === undefined || startDateValue === '') {
    return { startDate: null, daysActive: null };
  }

  let date: Date | null = null;
  if (typeof startDateValue === 'number' && Number.isFinite(startDateValue)) {
    // Apify / Meta often return Unix timestamp in seconds (< 10^12) or ms
    const ms = startDateValue < 1_000_000_000_000 ? startDateValue * 1000 : startDateValue;
    date = new Date(ms);
  } else if (typeof startDateValue === 'string') {
    const trimmed = startDateValue.trim();
    if (/^\d{10,13}$/.test(trimmed)) {
      const num = Number(trimmed);
      const ms = num < 1_000_000_000_000 ? num * 1000 : num;
      date = new Date(ms);
    } else {
      date = new Date(trimmed);
    }
  }

  if (!date || Number.isNaN(date.getTime())) {
    return { startDate: null, daysActive: null };
  }

  const diffMs = Math.max(0, Date.now() - date.getTime());
  const daysActive = Math.max(1, Math.floor(diffMs / (1000 * 60 * 60 * 24)));
  return {
    startDate: date.toISOString().slice(0, 10),
    daysActive,
  };
}
