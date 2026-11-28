import express, { Request, Response, NextFunction } from 'express';
import dotenv from 'dotenv';
import cookieParser from 'cookie-parser';
import { GoogleGenAI } from '@google/genai';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { FetchLike, ProviderError } from './services/providers.js';
import {
  MetaAdActiveStatus,
  MetaAdsProviderChoice,
  MetaAdsProviderConfig,
  RealMetaAd,
  searchMetaAds,
} from './services/metaAdLibrary.js';
import {
  InstagramProviderChoice,
  InstagramProviderConfig,
  extractInstagramFollowers,
  searchInstagramProfile,
} from './services/instagram.js';

dotenv.config();

export const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash';

export interface AppDependencies {
  env?: NodeJS.ProcessEnv;
  fetchImpl?: FetchLike;
  aiClient?: GoogleGenAI | null;
  verifyAccessToken?: (token: string) => Promise<{ id: string } | null>;
}

// Timeout wrapper to guarantee fast response without hanging UI or serverless functions
function withTimeout<T>(promise: Promise<T>, timeoutMs = 20000): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<T>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`Timeout after ${timeoutMs}ms`)), timeoutMs);
  });

  return Promise.race([promise, timeoutPromise]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

// Bulletproof JSON Extractor from model output
export function extractJsonFromText(text: string): any {
  if (!text) return null;
  try {
    return JSON.parse(text.trim());
  } catch {}

  const jsonBlock = text.match(/```(?:json)?\s*([\s\S]*?)\s*```/);
  if (jsonBlock && jsonBlock[1]) {
    try {
      return JSON.parse(jsonBlock[1].trim());
    } catch {}
  }

  const firstBrace = text.indexOf('{');
  const lastBrace = text.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    try {
      return JSON.parse(text.slice(firstBrace, lastBrace + 1));
    } catch {}
  }

  const firstBracket = text.indexOf('[');
  const lastBracket = text.lastIndexOf(']');
  if (firstBracket !== -1 && lastBracket > firstBracket) {
    try {
      return JSON.parse(text.slice(firstBracket, lastBracket + 1));
    } catch {}
  }

  return null;
}

function sendProviderError(res: Response, err: unknown, fallbackMessage: string) {
  if (err instanceof ProviderError) {
    return res.status(err.statusCode).json({
      success: false,
      error: err.message,
      code: err.code,
      provider: err.provider,
      missingEnv: err.missingEnv,
      details: err.details,
    });
  }

  const message = err instanceof Error ? err.message : fallbackMessage;
  return res.status(502).json({
    success: false,
    error: message || fallbackMessage,
    code: 'PROVIDER_REQUEST_FAILED',
  });
}

// Select one complete pair; never mix projects between frontend and API.
export function resolveSupabaseConfig(env: Record<string, string | undefined>) {
  if (env.VITE_SUPABASE_URL && env.VITE_SUPABASE_ANON_KEY) {
    return { url: env.VITE_SUPABASE_URL.trim(), key: env.VITE_SUPABASE_ANON_KEY.trim() };
  }
  return { url: (env.SUPABASE_URL || '').trim(), key: (env.SUPABASE_ANON_KEY || '').trim() };
}

export function createApp(deps: AppDependencies = {}) {
  const env = deps.env || process.env;
  const fetchImpl = deps.fetchImpl || fetch;
  const geminiModel = (env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL).trim();

  const app = express();
  app.use(express.json({ limit: '2mb' }));
  app.use(cookieParser());

  // Initialize Google GenAI
  const apiKey = env.GEMINI_API_KEY?.trim();
  let ai: GoogleGenAI | null = deps.aiClient !== undefined ? deps.aiClient : null;
  if (deps.aiClient === undefined && apiKey) {
    try {
      ai = new GoogleGenAI({ apiKey });
    } catch (err) {
      console.warn('Failed to initialize GoogleGenAI with key:', err);
    }
  }

  // Initialize Supabase Server Client only if real, valid credentials are provided
  const { url: rawSupabaseUrl, key: rawSupabaseAnonKey } = resolveSupabaseConfig(env);

  const isRealSupabaseConfigured = Boolean(
    rawSupabaseUrl &&
      rawSupabaseUrl.startsWith('https://') &&
      !rawSupabaseUrl.includes('your-project-id') &&
      !rawSupabaseUrl.includes('placeholder') &&
      rawSupabaseAnonKey &&
      !rawSupabaseAnonKey.includes('placeholder') &&
      !rawSupabaseAnonKey.includes('your-anon-key')
  );

  let supabaseServer: SupabaseClient | null = null;
  if (isRealSupabaseConfigured) {
    try {
      supabaseServer = createClient(rawSupabaseUrl, rawSupabaseAnonKey, {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
      });
    } catch (err) {
      console.warn('Failed to initialize Supabase server client:', err);
    }
  }

  function getMetaAdsConfig(): MetaAdsProviderConfig {
    return {
      apifyToken: env.APIFY_API_TOKEN,
      apifyActorId: env.APIFY_META_ADS_ACTOR_ID,
      metaAccessToken: env.META_AD_LIBRARY_ACCESS_TOKEN,
      metaGraphVersion: env.META_GRAPH_API_VERSION,
      fetchImpl,
    };
  }

  function getInstagramConfig(): InstagramProviderConfig {
    return {
      apifyToken: env.APIFY_API_TOKEN,
      apifyProfileActorId: env.APIFY_INSTAGRAM_PROFILE_ACTOR_ID,
      apifySearchActorId: env.APIFY_INSTAGRAM_SEARCH_ACTOR_ID,
      apifyFollowersActorId: env.APIFY_INSTAGRAM_FOLLOWERS_ACTOR_ID,
      rapidApiKey: env.RAPIDAPI_KEY,
      rapidApiHost: env.RAPIDAPI_INSTAGRAM_HOST,
      rapidApiProfilePath: env.RAPIDAPI_INSTAGRAM_PROFILE_PATH,
      rapidApiSearchPath: env.RAPIDAPI_INSTAGRAM_SEARCH_PATH,
      rapidApiFollowersPath: env.RAPIDAPI_INSTAGRAM_FOLLOWERS_PATH,
      fetchImpl,
    };
  }

  // Paid provider routes require a server-verified identity. Never trust client IDs.
  async function requireAuth(req: Request, res: Response, next: NextFunction) {
    const authorization = req.headers.authorization;
    const token = authorization?.startsWith('Bearer ')
      ? authorization.slice(7).trim()
      : typeof req.cookies?.['sb-access-token'] === 'string'
        ? req.cookies['sb-access-token'] : '';
    if (!token || token.startsWith('demo-token-')) {
      return res.status(401).json({ error: 'Entre na sua conta para continuar.', code: 'AUTH_REQUIRED' });
    }
    if (!supabaseServer && !deps.verifyAccessToken) {
      return res.status(503).json({ error: 'Autenticação indisponível. Configure o Supabase.', code: 'AUTH_NOT_CONFIGURED' });
    }
    try {
      const user = deps.verifyAccessToken
        ? await deps.verifyAccessToken(token)
        : await withTimeout(supabaseServer!.auth.getUser(token), 10000).then(({ data, error }) => error ? null : data.user);
      if (!user?.id) {
        return res.status(401).json({ error: 'Sessão inválida ou expirada. Entre novamente.', code: 'INVALID_SESSION' });
      }
      (req as any).userId = user.id;
      return next();
    } catch {
      return res.status(503).json({ error: 'Não foi possível validar sua sessão. Tente novamente.', code: 'AUTH_UNAVAILABLE' });
    }
  }

  // Public health endpoint
  app.get('/api/health', (_req, res) => {
    const apifyConfigured = Boolean(env.APIFY_API_TOKEN?.trim());
    const metaAdLibraryConfigured = Boolean(env.META_AD_LIBRARY_ACCESS_TOKEN?.trim());
    const rapidApiConfigured = Boolean(env.RAPIDAPI_KEY?.trim());

    res.json({
      status: 'ok',
      runtime: process.env.VERCEL ? 'vercel-serverless' : 'node-express',
      supabaseConfigured: Boolean(supabaseServer),
      geminiConfigured: Boolean(ai),
      geminiModel,
      providers: {
        apifyConfigured,
        metaAdLibraryConfigured,
        rapidApiConfigured,
        metaAdsRealSearchReady: apifyConfigured || metaAdLibraryConfigured,
        instagramRealSearchReady: apifyConfigured || rapidApiConfigured,
      },
      timestamp: new Date().toISOString(),
    });
  });

  // Protected: Session check
  app.get('/api/auth/me', requireAuth, (req, res) => {
    res.json({
      authenticated: true,
      userId: (req as any).userId,
    });
  });

  // Endpoint: Real Search in Meta Ad Library (Apify + Meta Ad Library Graph API)
  async function handleMetaAdsSearch(req: Request, res: Response) {
    const source = req.method === 'GET' ? req.query : req.body;
    const query = typeof source.query === 'string' ? source.query.trim() : '';
    const url = typeof source.url === 'string' ? source.url.trim() : '';
    const pageId = typeof source.pageId === 'string' ? source.pageId.trim() : '';
    const country = typeof source.country === 'string' ? source.country.trim().toUpperCase() : 'BR';
    const activeStatusRaw = typeof source.activeStatus === 'string' ? source.activeStatus.toLowerCase() : 'active';
    const activeStatus: MetaAdActiveStatus =
      activeStatusRaw === 'inactive' || activeStatusRaw === 'all' ? activeStatusRaw : 'active';
    const adType = typeof source.adType === 'string' ? source.adType.trim() : 'all';
    const limit = Math.min(50, Math.max(1, Number(source.limit) || 12));
    const providerRaw = typeof source.provider === 'string' ? source.provider.toLowerCase() : 'auto';
    const provider: MetaAdsProviderChoice =
      providerRaw === 'apify' || providerRaw === 'meta_api' ? providerRaw : 'auto';

    try {
      const result = await searchMetaAds(
        {
          query,
          url,
          pageId,
          country,
          activeStatus,
          adType,
          limit,
          provider,
        },
        getMetaAdsConfig()
      );

      return res.json({
        success: true,
        provider: result.provider,
        count: result.count,
        data: result.data,
      });
    } catch (err) {
      return sendProviderError(res, err, 'Falha ao buscar anúncios reais na Biblioteca de Anúncios da Meta.');
    }
  }

  app.post('/api/meta-ads/search', requireAuth, handleMetaAdsSearch);
  app.get('/api/meta-ads/search', requireAuth, handleMetaAdsSearch);

  // Endpoint: Analyze Ad from Meta Ad Library / Competitor Ad using Gemini 2.5 Flash
  app.post('/api/analyze-ad', requireAuth, async (req, res) => {
    const { url, rawText, brandName, niche, daysActive, fetchLive } = req.body || {};

    const cleanUrl = typeof url === 'string' ? url.trim() : '';
    let cleanRawText = typeof rawText === 'string' ? rawText.trim() : '';
    let cleanBrandName = typeof brandName === 'string' ? brandName.trim() : '';
    const cleanNiche = typeof niche === 'string' && niche.trim() ? niche.trim() : 'Geral';
    let realDaysActive: number | null =
      typeof daysActive === 'number' && Number.isFinite(daysActive) ? daysActive : null;
    let liveAd: RealMetaAd | null = null;

    if (!cleanUrl && !cleanRawText && !cleanBrandName) {
      return res.status(400).json({
        success: false,
        error: 'Informe a URL do anúncio, texto/copy ou nome da marca para análise.',
      });
    }

    // If a Meta Ad Library URL is provided and copy is missing (or fetchLive=true), try fetching real ad details first
    const metaConfig = getMetaAdsConfig();
    const hasMetaProvider = Boolean(metaConfig.apifyToken?.trim() || metaConfig.metaAccessToken?.trim());
    if (cleanUrl && hasMetaProvider && (fetchLive || !cleanRawText)) {
      try {
        const searchRes = await searchMetaAds(
          { url: cleanUrl, limit: 1, provider: 'auto' },
          metaConfig
        );
        if (searchRes.data.length > 0) {
          liveAd = searchRes.data[0];
          if (!cleanBrandName && liveAd.brandName) cleanBrandName = liveAd.brandName;
          if (!cleanRawText && liveAd.copy) cleanRawText = liveAd.copy;
          if (realDaysActive === null && liveAd.daysActive !== null) {
            realDaysActive = liveAd.daysActive;
          }
        }
      } catch (liveErr) {
        console.warn('Optional live ad fetch before Gemini analysis skipped:', liveErr);
      }
    }

    if (!ai) {
      return res.status(503).json({
        success: false,
        error:
          'GEMINI_API_KEY não configurada no servidor. Configure a variável GEMINI_API_KEY na Vercel ou no arquivo .env para executar a análise com Gemini 2.5 Flash.',
        code: 'PROVIDER_NOT_CONFIGURED',
        missingEnv: ['GEMINI_API_KEY'],
      });
    }

    try {
      const prompt = `Você é um estrategista sênior em Mídia Paga (Meta Ads) e Prospecção B2B via WhatsApp.
Analise ESTRITAMENTE as informações reais fornecidas abaixo sobre um anúncio da Biblioteca de Anúncios da Meta (Facebook / Instagram Ads) e extraia inteligência tática para prospecção comercial.
IMPORTANTE: NÃO invente métricas, telefones, e-mails, valores de investimento ou dias ativos que não foram informados. Se o número de dias ativos não foi informado, retorne null em "estimatedDaysActive".

Dados fornecidos:
- URL ou ID do Anúncio: ${cleanUrl || 'Não informado'}
- Nome da Marca / Anunciante: ${cleanBrandName || 'Não informado'}
- Nicho / Segmento: ${cleanNiche}
- Dias ativos confirmados: ${realDaysActive !== null ? realDaysActive : 'Não informado'}
- Texto / Copy / Descrição do Anúncio:
${cleanRawText || 'Nenhum texto de copy informado.'}

Responda ESTRITAMENTE em formato JSON com o seguinte schema:
{
  "brandName": "Nome da marca informado ou identificado no texto",
  "headline": "Gancho principal extraído do anúncio",
  "creativeFormat": "Vídeo | Carrossel | Imagem Única | Não informado",
  "estimatedDaysActive": ${realDaysActive !== null ? realDaysActive : 'null'},
  "hookAngle": "Dor/Alívio | Oferta Irrecusável | Prova Social | Urgência | Curiosidade",
  "targetAudience": "Descrição do público-alvo inferido a partir da copy",
  "offerSummary": "Resumo fiel da oferta anunciada",
  "strengths": ["Ponto forte 1 baseado no texto", "Ponto forte 2"],
  "weaknessesAndGaps": ["Oportunidade de melhoria 1", "Oportunidade 2"],
  "pitchAngle": "Melhor ângulo para abordar o decisor via WhatsApp com base no anúncio real",
  "recommendedWhatsappMessage": "Mensagem persuasiva e humana para WhatsApp citando apenas fatos reais do anúncio fornecido."
}`;

      const response = await withTimeout(
        ai.models.generateContent({
          model: geminiModel,
          contents: prompt,
          config: {
            responseMimeType: 'application/json',
            temperature: 0.35,
          },
        }),
        20000
      );

      const responseText = response.text?.trim() || '{}';
      const parsed = extractJsonFromText(responseText);
      if (!parsed || !parsed.brandName || !parsed.headline) {
        return res.status(502).json({
          success: false,
          error: 'O Gemini retornou uma resposta inválida ao analisar o anúncio.',
          code: 'PROVIDER_REQUEST_FAILED',
        });
      }

      return res.json({
        success: true,
        model: geminiModel,
        liveAdFetched: Boolean(liveAd),
        data: {
          ...parsed,
          estimatedDaysActive: realDaysActive !== null ? realDaysActive : parsed.estimatedDaysActive ?? null,
          instagramHandle: liveAd?.instagramHandle || null,
          phone: liveAd?.phone || null,
          email: liveAd?.email || null,
          mediaThumbnail: liveAd?.mediaThumbnail || null,
          estimatedSpend: liveAd?.estimatedSpend || null,
          sourceProvider: liveAd?.sourceProvider || null,
        },
      });
    } catch (aiErr: any) {
      console.error('Gemini AI ad analysis failed:', aiErr);
      return res.status(502).json({
        success: false,
        error: `Falha ao analisar anúncio com ${geminiModel}: ${aiErr?.message || 'erro desconhecido'}`,
        code: 'PROVIDER_REQUEST_FAILED',
      });
    }
  });

  // Endpoint: Generate Tailored WhatsApp Cold Outreach Pitches using Gemini 2.5 Flash
  app.post('/api/generate-whatsapp-pitch', requireAuth, async (req, res) => {
    const { contactName, companyName, instagram, niche, adReference, customGoal, tone } =
      req.body || {};

    const safeContact = typeof contactName === 'string' ? contactName.trim() : 'Contato';
    const safeCompany = typeof companyName === 'string' ? companyName.trim() : 'Empresa';
    const safeInstagram = typeof instagram === 'string' ? instagram.trim() : 'Não informado';
    const safeNiche = typeof niche === 'string' ? niche.trim() : 'Geral';
    const safeAdRef = typeof adReference === 'string' ? adReference.trim() : 'Não informado';
    const safeGoal =
      typeof customGoal === 'string' ? customGoal.trim() : 'Demonstração de solução';
    const safeTone =
      typeof tone === 'string' ? tone.trim() : 'Profissional e cordial';

    if (!ai) {
      return res.status(503).json({
        success: false,
        error:
          'GEMINI_API_KEY não configurada no servidor. Configure GEMINI_API_KEY na Vercel ou no arquivo .env para gerar abordagens com Gemini 2.5 Flash.',
        code: 'PROVIDER_NOT_CONFIGURED',
        missingEnv: ['GEMINI_API_KEY'],
      });
    }

    try {
      const prompt = `Você é um copywriter mestre em Cold Outreach via WhatsApp no mercado brasileiro.
Crie 3 abordagens personalizadas de WhatsApp para prospecção usando APENAS os dados fornecidos abaixo (não invente métricas ou informações não fornecidas).

Dados do Lead:
- Nome do contato: ${safeContact}
- Empresa: ${safeCompany}
- Instagram: ${safeInstagram}
- Nicho: ${safeNiche}
- Referência de Anúncio / O que eles vendem: ${safeAdRef}
- Objetivo da prospecção: ${safeGoal}
- Tom de voz desejado: ${safeTone}

Retorne ESTRITAMENTE em formato JSON:
{
  "pitches": [
    {
      "id": "ad_focused",
      "title": "Gancho de Biblioteca de Anúncios",
      "text": "Texto completo da mensagem",
      "cta": "Pergunta final",
      "explanation": "Por que essa mensagem funciona"
    },
    {
      "id": "social_proof",
      "title": "Gancho de Instagram & Presença",
      "text": "Texto completo da mensagem",
      "cta": "Pergunta final",
      "explanation": "Por que essa mensagem funciona"
    },
    {
      "id": "direct_short",
      "title": "Ultra Direta (Low Friction)",
      "text": "Texto completo da mensagem",
      "cta": "Pergunta final",
      "explanation": "Por que essa mensagem funciona"
    }
  ]
}`;

      const response = await withTimeout(
        ai.models.generateContent({
          model: geminiModel,
          contents: prompt,
          config: {
            responseMimeType: 'application/json',
            temperature: 0.5,
          },
        }),
        20000
      );

      const responseText = response.text?.trim() || '{}';
      const parsed = extractJsonFromText(responseText);
      if (!parsed || !Array.isArray(parsed.pitches) || parsed.pitches.length === 0) {
        return res.status(502).json({
          success: false,
          error: 'O Gemini não retornou variações válidas de abordagem.',
          code: 'PROVIDER_REQUEST_FAILED',
        });
      }

      return res.json({
        success: true,
        model: geminiModel,
        data: parsed,
      });
    } catch (pitchErr: any) {
      console.error('Gemini pitch generation failed:', pitchErr);
      return res.status(502).json({
        success: false,
        error: `Falha ao gerar abordagens com ${geminiModel}: ${pitchErr?.message || 'erro desconhecido'}`,
        code: 'PROVIDER_REQUEST_FAILED',
      });
    }
  });

  // Endpoint: Real Search and Investigation of Instagram Profile (Apify + RapidAPI)
  // NEVER invents fake profiles, fake phones, fake emails, or fake follower counts.
  app.post('/api/search-instagram-profile', requireAuth, async (req, res) => {
    const { query, handle, provider } = req.body || {};
    const rawQuery = (
      typeof query === 'string' ? query : typeof handle === 'string' ? handle : ''
    ).trim();

    if (!rawQuery) {
      return res.status(400).json({
        success: false,
        error: 'Informe o @ do perfil, URL do Instagram ou palavra-chave para busca.',
      });
    }

    const providerChoice: InstagramProviderChoice =
      provider === 'apify' || provider === 'rapidapi' ? provider : 'auto';

    try {
      const profile = await searchInstagramProfile(
        rawQuery,
        { provider: providerChoice },
        getInstagramConfig()
      );

      // Optional strategic analysis via Gemini 2.5 Flash based STRICTLY on real scraped data
      let summary: string | null = null;
      let opportunity: string | null = null;

      if (ai) {
        try {
          const analysisPrompt = `Analise este perfil REAL coletado do Instagram e retorne JSON com "summary" (resumo objetivo do posicionamento comercial em 1-2 frases) e "opportunity" (sugestão de abordagem comercial no WhatsApp em 1-2 frases).
NÃO invente nenhum dado adicional além do fornecido.

Dados reais do perfil:
- Handle: ${profile.handle}
- Nome: ${profile.name}
- Bio: ${profile.bio || 'Sem bio pública'}
- Categoria/Nicho: ${profile.niche || 'Não informado'}
- Seguidores: ${profile.followersCount ?? 'Não informado'}
- Conta comercial: ${profile.isBusiness ? 'Sim' : 'Não'}
- Link externo: ${profile.externalLink || 'Nenhum'}
- Telefone público: ${profile.phone || 'Não divulgado'}
- E-mail público: ${profile.email || 'Não divulgado'}

Responda ESTRITAMENTE em JSON:
{"summary": "...", "opportunity": "..."}`;

          const aiRes = await withTimeout(
            ai.models.generateContent({
              model: geminiModel,
              contents: analysisPrompt,
              config: {
                responseMimeType: 'application/json',
                temperature: 0.3,
              },
            }),
            10000
          );

          const parsed = extractJsonFromText(aiRes.text || '');
          if (parsed && typeof parsed.summary === 'string') {
            summary = parsed.summary.trim();
          }
          if (parsed && typeof parsed.opportunity === 'string') {
            opportunity = parsed.opportunity.trim();
          }
        } catch (aiErr) {
          console.warn('Optional Gemini enrichment for real Instagram profile skipped:', aiErr);
        }
      }

      return res.json({
        success: true,
        provider: profile.sourceProvider,
        data: {
          ...profile,
          summary,
          opportunity,
        },
      });
    } catch (err) {
      return sendProviderError(res, err, 'Falha ao buscar perfil real do Instagram.');
    }
  });

  // Endpoint: Real Extraction of Instagram Followers (Apify + RapidAPI)
  // NEVER generates fake followers or fake contact data.
  app.post('/api/extract-instagram-followers', requireAuth, async (req, res) => {
    const {
      handle,
      count = 10,
      niche,
      onlyWithPhone = false,
      onlyCommercial = false,
      enrichProfiles = true,
      provider = 'auto',
    } = req.body || {};

    const target = typeof handle === 'string' ? handle.trim() : '';
    if (!target) {
      return res.status(400).json({
        success: false,
        error: 'Informe o @ do perfil alvo do Instagram.',
      });
    }

    const targetCount = Math.min(50, Math.max(1, parseInt(String(count), 10) || 10));
    const providerChoice: InstagramProviderChoice =
      provider === 'apify' || provider === 'rapidapi' ? provider : 'auto';

    try {
      const result = await extractInstagramFollowers(
        {
          handle: target,
          count: targetCount,
          niche: typeof niche === 'string' && niche.trim() ? niche.trim() : undefined,
          onlyWithPhone: Boolean(onlyWithPhone),
          onlyCommercial: Boolean(onlyCommercial),
          enrichProfiles: Boolean(enrichProfiles),
          provider: providerChoice,
        },
        getInstagramConfig()
      );

      return res.json({
        success: true,
        provider: result.provider,
        totalExtracted: result.totalExtracted,
        count: result.count,
        data: result.data,
      });
    } catch (err) {
      return sendProviderError(res, err, 'Falha ao extrair seguidores reais do Instagram.');
    }
  });

  // JSON 404 for unknown /api/* routes
  app.all('/api/*', (_req, res) => {
    res.status(404).json({
      success: false,
      error: 'Rota de API não encontrada.',
    });
  });

  return app;
}

const app = createApp();
export default app;
