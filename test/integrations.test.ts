import { describe, it } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import vercelApp from '../api/index.js';
import { createApp, DEFAULT_GEMINI_MODEL } from '../server/app.js';
import { extractPublicContacts, ProviderError } from '../server/services/providers.js';
import { searchMetaAds } from '../server/services/metaAdLibrary.js';
import {
  extractInstagramFollowers,
  searchInstagramProfile,
} from '../server/services/instagram.js';

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

async function withServer(
  app: ReturnType<typeof createApp>,
  fn: (baseUrl: string) => Promise<void>
) {
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const { port } = server.address() as AddressInfo;
  try {
    await fn(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve()))
    );
  }
}

describe('1. Vercel Integration (api/index.ts & vercel.json)', () => {
  it('should have vercel.json routing /api/* to /api/index and SPA routes to /index.html', () => {
    const vercelConfigPath = path.resolve(process.cwd(), 'vercel.json');
    assert.ok(fs.existsSync(vercelConfigPath), 'vercel.json must exist');

    const config = JSON.parse(fs.readFileSync(vercelConfigPath, 'utf8'));
    assert.strictEqual(config.outputDirectory, 'dist');
    assert.ok(Array.isArray(config.rewrites), 'rewrites must be an array');

    const apiRewrite = config.rewrites.find((r: any) => r.source === '/api/(.*)');
    assert.ok(apiRewrite, 'must have /api/(.*) rewrite');
    assert.strictEqual(apiRewrite.destination, '/api/index');

    const spaRewrite = config.rewrites.find((r: any) => r.destination === '/index.html');
    assert.ok(spaRewrite, 'must have SPA fallback rewrite to /index.html');
    assert.ok(
      !spaRewrite.source.startsWith('/api'),
      'SPA fallback must not swallow /api/* routes'
    );
  });

  it('should export Express app cleanly from api/index.ts without starting a listener', () => {
    assert.strictEqual(typeof vercelApp, 'function');
  });
});

describe('2. Gemini Model Configuration (gemini-2.5-flash)', () => {
  it('should default to gemini-2.5-flash', () => {
    assert.strictEqual(DEFAULT_GEMINI_MODEL, 'gemini-2.5-flash');
  });

  it('should not reference deprecated/invalid gemini-3.8-flash anywhere in server or src', () => {
    const filesToCheck = [
      'server/app.ts',
      'server.ts',
      'src/components/AdLibraryView.tsx',
      'src/components/AiPitchGeneratorView.tsx',
    ];
    for (const rel of filesToCheck) {
      const content = fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');
      assert.strictEqual(
        content.includes('3.8-flash') || content.includes('3.8 Flash'),
        false,
        `${rel} must not reference Gemini 3.8 Flash`
      );
    }
  });
});

describe('3. Public Contact Extraction (Zero Fake Data)', () => {
  it('should extract real WhatsApp/phone and email from bio and externalUrl', () => {
    const contacts = extractPublicContacts({
      bio: 'Clínica Odonto SP • E-mail: atendimento@clinicareal.com.br',
      externalUrl: 'https://wa.me/5511987654321',
    });
    assert.strictEqual(contacts.phone, '+5511987654321');
    assert.strictEqual(contacts.email, 'atendimento@clinicareal.com.br');
  });

  it('should return null when no phone or email is publicly present (never invent contacts)', () => {
    const contacts = extractPublicContacts({
      bio: 'Apenas uma bio institucional sem contatos.',
      externalUrl: 'https://example.com',
    });
    assert.strictEqual(contacts.phone, null);
    assert.strictEqual(contacts.email, null);
  });
});

describe('4. Real Meta Ad Library Search (Apify + Meta Ad Library API)', () => {
  it('should fail with 503 PROVIDER_NOT_CONFIGURED when neither Apify nor Meta API token is set', async () => {
    await assert.rejects(
      () => searchMetaAds({ query: 'odontologia' }, {}),
      (err: unknown) => {
        assert.ok(err instanceof ProviderError);
        assert.strictEqual(err.statusCode, 503);
        assert.strictEqual(err.code, 'PROVIDER_NOT_CONFIGURED');
        return true;
      }
    );
  });

  it('should parse real ads returned by Apify Facebook Ads Scraper', async () => {
    let calledUrl = '';
    const mockFetch: typeof fetch = async (input) => {
      calledUrl = String(input);
      return jsonResponse([
        {
          adArchiveID: '1234567890',
          pageName: 'Clínica Sorriso Real',
          pageID: '998877',
          startDate: Math.floor((Date.now() - 10 * 86400 * 1000) / 1000),
          isActive: true,
          publisherPlatform: ['FACEBOOK', 'INSTAGRAM'],
          snapshot: {
            title: 'Implantes com escaneamento digital',
            body: { text: 'Agende pelo WhatsApp (11) 98888-7777' },
            display_format: 'VIDEO',
            instagram_actor_name: 'clinicasorrisoreal',
            page_categories: ['Dentist & Dental Office'],
            videos: [{ video_preview_image_url: 'https://cdn.example.com/thumb.jpg' }],
            link_url: 'https://wa.me/5511988887777',
            cta_text: 'Enviar mensagem',
          },
        },
      ]);
    };

    const result = await searchMetaAds(
      { query: 'implante dentário', country: 'BR', limit: 5, provider: 'apify' },
      { apifyToken: 'test-apify-token', fetchImpl: mockFetch }
    );

    assert.ok(calledUrl.includes('api.apify.com/v2/actors/apify~facebook-ads-scraper'));
    assert.equal(new URL(calledUrl).searchParams.get('maxTotalChargeUsd'), '0.10');
    assert.equal(new URL(calledUrl).searchParams.get('maxItems'), '50');
    assert.strictEqual(result.provider, 'apify');
    assert.strictEqual(result.count, 1);
    assert.strictEqual(result.data[0].brandName, 'Clínica Sorriso Real');
    assert.strictEqual(result.data[0].instagramHandle, '@clinicasorrisoreal');
    assert.strictEqual(result.data[0].mediaType, 'video');
    assert.strictEqual(result.data[0].phone, '+5511988887777');
    assert.strictEqual(result.data[0].email, null);
    assert.ok((result.data[0].daysActive ?? 0) >= 9);
  });

  it('should fallback from Apify to Meta Ad Library API when Apify fails in auto mode', async () => {
    const mockFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.includes('api.apify.com')) {
        return jsonResponse({ error: { message: 'Apify quota exceeded' } }, 402);
      }
      if (url.includes('graph.facebook.com')) {
        return jsonResponse({
          data: [
            {
              id: '555666777',
              page_id: '42',
              page_name: 'Imobiliária Horizonte',
              ad_delivery_start_time: '2026-11-01',
              ad_creative_bodies: ['Apartamentos prontos para morar em Curitiba.'],
              ad_creative_link_titles: ['Conheça o Residencial Horizonte'],
              ad_snapshot_url: 'https://www.facebook.com/ads/archive/render_ad/?id=555666777',
              publisher_platforms: ['facebook', 'instagram'],
            },
          ],
        });
      }
      return jsonResponse({}, 404);
    };

    const result = await searchMetaAds(
      { query: 'apartamentos curitiba', country: 'BR', provider: 'auto' },
      {
        apifyToken: 'test-apify',
        metaAccessToken: 'test-meta-token',
        fetchImpl: mockFetch,
      }
    );

    assert.strictEqual(result.provider, 'meta_ad_library_api');
    assert.strictEqual(result.count, 1);
    assert.strictEqual(result.data[0].brandName, 'Imobiliária Horizonte');
    assert.strictEqual(result.data[0].instagramHandle, null);
    assert.strictEqual(result.data[0].phone, null);
    assert.strictEqual(result.data[0].estimatedSpend, null);
  });
});

describe('5. Real Instagram Profile & Followers Search (Apify + RapidAPI)', () => {
  it('should return 503 when neither Apify nor RapidAPI is configured (never invent profiles)', async () => {
    await assert.rejects(
      () => searchInstagramProfile('@qualquerperfil', {}, {}),
      (err: unknown) => {
        assert.ok(err instanceof ProviderError);
        assert.strictEqual(err.statusCode, 503);
        assert.strictEqual(err.code, 'PROVIDER_NOT_CONFIGURED');
        return true;
      }
    );

    await assert.rejects(
      () => extractInstagramFollowers({ handle: '@qualquerperfil', count: 5 }, {}),
      (err: unknown) => {
        assert.ok(err instanceof ProviderError);
        assert.strictEqual(err.statusCode, 503);
        assert.strictEqual(err.code, 'PROVIDER_NOT_CONFIGURED');
        return true;
      }
    );
  });

  it('should fetch real Instagram profile via RapidAPI without fabricating missing contacts', async () => {
    const mockFetch: typeof fetch = async (input, init) => {
      const url = String(input);
      assert.ok(url.includes('instagram-scraper-api2.p.rapidapi.com/v1/info'));
      const headers = init?.headers as Record<string, string>;
      assert.strictEqual(headers['x-rapidapi-key'], 'rapid-key-123');
      return jsonResponse({
        data: {
          username: 'clinica_real_sp',
          full_name: 'Clínica Real SP',
          biography: 'Harmonização facial • São Paulo',
          follower_count: 14200,
          following_count: 350,
          is_verified: false,
          is_business: true,
          category: 'Medical & Health',
          external_url: 'https://clinicareal.com.br',
          public_email: 'contato@clinicareal.com.br',
          profile_pic_url_hd: 'https://cdn.ig.example.com/pic.jpg',
        },
      });
    };

    const profile = await searchInstagramProfile(
      '@clinica_real_sp',
      { provider: 'rapidapi' },
      { rapidApiKey: 'rapid-key-123', fetchImpl: mockFetch }
    );

    assert.strictEqual(profile.sourceProvider, 'rapidapi');
    assert.strictEqual(profile.handle, '@clinica_real_sp');
    assert.strictEqual(profile.followersCount, 14200);
    assert.strictEqual(profile.email, 'contato@clinicareal.com.br');
    assert.strictEqual(profile.phone, null);
  });

  it('should extract and enrich real Instagram followers via Apify and apply onlyWithPhone filter', async () => {
    const mockFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.includes('instagram-scraper-followers-following-no-cookies')) {
        return jsonResponse([
          { username: 'dr_carlos_real', full_name: 'Dr. Carlos', is_private: false, is_verified: false },
          { username: 'sem_contato_real', full_name: 'Usuário Sem Telefone', is_private: false, is_verified: false },
        ]);
      }
      if (url.includes('instagram-profile-scraper')) {
        return jsonResponse([
          {
            username: 'dr_carlos_real',
            fullName: 'Dr. Carlos Mendes',
            biography: 'Odontologia estética • WhatsApp (11) 97777-6666',
            followersCount: 8500,
            isBusinessAccount: true,
            businessCategoryName: 'Dentist',
          },
          {
            username: 'sem_contato_real',
            fullName: 'Usuário Sem Telefone',
            biography: 'Perfil pessoal',
            followersCount: 120,
            isBusinessAccount: false,
          },
        ]);
      }
      return jsonResponse([], 404);
    };

    const res = await extractInstagramFollowers(
      {
        handle: '@perfil_concorrente',
        count: 10,
        onlyWithPhone: true,
        enrichProfiles: true,
        provider: 'apify',
      },
      { apifyToken: 'apify-token-test', fetchImpl: mockFetch }
    );

    assert.strictEqual(res.provider, 'apify');
    assert.strictEqual(res.totalExtracted, 2);
    assert.strictEqual(res.count, 1);
    assert.strictEqual(res.data[0].instagram, '@dr_carlos_real');
    assert.strictEqual(res.data[0].phone, '(11) 97777-6666');
    assert.strictEqual(res.data[0].email, null);
  });
});

describe('6. Express API Routes End-to-End', () => {
  it('should report health, use gemini-2.5-flash, and enforce real provider responses on HTTP routes', async () => {
    let capturedModel = '';
    const fakeAiClient: any = {
      models: {
        generateContent: async (args: any) => {
          capturedModel = args.model;
          if (String(args.contents).includes('pitches')) {
            return {
              text: JSON.stringify({
                pitches: [
                  {
                    id: 'ad_focused',
                    title: 'Gancho Direto',
                    text: 'Olá! Vi o anúncio de vocês.',
                    cta: 'Podemos conversar?',
                    explanation: 'Abordagem direta baseada no anúncio.',
                  },
                ],
              }),
            };
          }
          return {
            text: JSON.stringify({
              brandName: 'Marca Real',
              headline: 'Oferta Real',
              creativeFormat: 'Vídeo',
              estimatedDaysActive: null,
              hookAngle: 'Dor/Alívio',
              targetAudience: 'Empresas B2B',
              offerSummary: 'Consultoria comercial',
              strengths: ['Copy clara'],
              weaknessesAndGaps: ['Falta qualificação no WhatsApp'],
              pitchAngle: 'Foco em velocidade de atendimento',
              recommendedWhatsappMessage: 'Olá Marca Real, vi seu anúncio.',
            }),
          };
        },
      },
    };

    const app = createApp({
      env: {
        GEMINI_API_KEY: 'test-gemini-key',
      },
      aiClient: fakeAiClient,
      verifyAccessToken: async token => token === 'valid-test-session' ? { id: 'verified-user' } : null,
    });

    await withServer(app, async (baseUrl) => {
      // 1. /api/health
      const healthRes = await fetch(`${baseUrl}/api/health`);
      assert.strictEqual(healthRes.status, 200);
      const health = await healthRes.json();
      assert.strictEqual(health.status, 'ok');
      assert.strictEqual(health.geminiModel, 'gemini-2.5-flash');
      assert.strictEqual(health.geminiConfigured, true);
      assert.strictEqual(health.providers.metaAdsRealSearchReady, false);
      assert.strictEqual(health.providers.instagramRealSearchReady, false);

      // 2. /api/analyze-ad uses gemini-2.5-flash
      const analyzeRes = await fetch(`${baseUrl}/api/analyze-ad`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer valid-test-session' },
        body: JSON.stringify({
          brandName: 'Marca Real',
          rawText: 'Consultoria comercial para empresas B2B.',
        }),
      });
      assert.strictEqual(analyzeRes.status, 200);
      const analyzeJson = await analyzeRes.json();
      assert.strictEqual(capturedModel, 'gemini-2.5-flash');
      assert.strictEqual(analyzeJson.model, 'gemini-2.5-flash');
      assert.strictEqual(analyzeJson.data.estimatedDaysActive, null);

      // 3. /api/generate-whatsapp-pitch uses gemini-2.5-flash
      const pitchRes = await fetch(`${baseUrl}/api/generate-whatsapp-pitch`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer valid-test-session' },
        body: JSON.stringify({ contactName: 'Ana', companyName: 'Marca Real' }),
      });
      assert.strictEqual(pitchRes.status, 200);
      const pitchJson = await pitchRes.json();
      assert.strictEqual(capturedModel, 'gemini-2.5-flash');
      assert.strictEqual(pitchJson.data.pitches.length, 1);

      // 4. /api/meta-ads/search returns 503 instead of fake ads when unconfigured
      const metaRes = await fetch(`${baseUrl}/api/meta-ads/search`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer valid-test-session' },
        body: JSON.stringify({ query: 'odontologia' }),
      });
      assert.strictEqual(metaRes.status, 503);
      const metaJson = await metaRes.json();
      assert.strictEqual(metaJson.code, 'PROVIDER_NOT_CONFIGURED');

      // 5. /api/search-instagram-profile returns 503 instead of fake profile when unconfigured
      const igProfileRes = await fetch(`${baseUrl}/api/search-instagram-profile`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer valid-test-session' },
        body: JSON.stringify({ query: '@marca_real' }),
      });
      assert.strictEqual(igProfileRes.status, 503);
      const igProfileJson = await igProfileRes.json();
      assert.strictEqual(igProfileJson.code, 'PROVIDER_NOT_CONFIGURED');

      // 6. /api/extract-instagram-followers returns 503 instead of fake followers when unconfigured
      const igFollowersRes = await fetch(`${baseUrl}/api/extract-instagram-followers`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer valid-test-session' },
        body: JSON.stringify({ handle: '@marca_real', count: 5 }),
      });
      assert.strictEqual(igFollowersRes.status, 503);
      const igFollowersJson = await igFollowersRes.json();
      assert.strictEqual(igFollowersJson.code, 'PROVIDER_NOT_CONFIGURED');
    });
  });
});
