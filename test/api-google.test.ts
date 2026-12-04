import { describe, it } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import app from '../api/index.js';
import {
  getGoogleApiKey,
  getGoogleMapsApiKey,
  getSerperApiKey,
  hasOwnWebsite,
  extractInstagramFromUrl,
  extractJsonFromText,
  isPrivateOrReservedIp,
  isSafePublicUrl,
  parseMapSearchArea,
  parseMetaAdLibraryUrl,
} from '../api/_app.js';

async function withServer(fn: (baseUrl: string) => Promise<void>) {
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}`;
  try {
    await fn(baseUrl);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

describe('4. Vercel API & Google Token Integration Tests', () => {
  it('should have valid vercel.json routing /api/* to the serverless function', () => {
    const raw = fs.readFileSync(path.resolve(process.cwd(), 'vercel.json'), 'utf8');
    const parsed = JSON.parse(raw);
    assert.ok(Array.isArray(parsed.rewrites), 'vercel.json must define rewrites');
    const apiRewrite = parsed.rewrites.find((r: any) => r.source === '/api/(.*)');
    assert.ok(apiRewrite, 'vercel.json must rewrite /api/(.*)');
    assert.strictEqual(apiRewrite.destination, '/api');
  });

  it('should accept GEMINI_API_KEY or GOOGLE_API_KEY and ignore placeholders', () => {
    const prevGemini = process.env.GEMINI_API_KEY;
    const prevGoogle = process.env.GOOGLE_API_KEY;
    try {
      delete process.env.GEMINI_API_KEY;
      delete process.env.GOOGLE_API_KEY;
      assert.strictEqual(getGoogleApiKey(), '');

      process.env.GEMINI_API_KEY = 'your_gemini_api_key_here';
      assert.strictEqual(getGoogleApiKey(), '');

      delete process.env.GEMINI_API_KEY;
      process.env.GOOGLE_API_KEY = ' "AIzaSyTestGoogleToken123" ';
      assert.strictEqual(getGoogleApiKey(), 'AIzaSyTestGoogleToken123');

      process.env.GEMINI_API_KEY = "'AIzaSyPreferredGemini456'";
      assert.strictEqual(getGoogleApiKey(), 'AIzaSyPreferredGemini456');
    } finally {
      if (prevGemini === undefined) delete process.env.GEMINI_API_KEY;
      else process.env.GEMINI_API_KEY = prevGemini;
      if (prevGoogle === undefined) delete process.env.GOOGLE_API_KEY;
      else process.env.GOOGLE_API_KEY = prevGoogle;
    }
  });

  it('should distinguish real websites from Instagram/Linktree/WhatsApp links', () => {
    assert.strictEqual(hasOwnWebsite('https://clinicaexemplo.com.br'), true);
    assert.strictEqual(hasOwnWebsite('https://www.instagram.com/clinica_sp/'), false);
    assert.strictEqual(hasOwnWebsite('https://linktr.ee/clinica_sp'), false);
    assert.strictEqual(hasOwnWebsite('https://wa.me/5511999999999'), false);
    assert.strictEqual(hasOwnWebsite(''), false);

    assert.deepStrictEqual(extractInstagramFromUrl('https://www.instagram.com/zensegurosbr/'), {
      socialHandle: '@zensegurosbr',
      socialUrl: 'https://www.instagram.com/zensegurosbr/',
    });
    assert.deepStrictEqual(extractInstagramFromUrl('https://instagram.com/reel/abc123/'), {
      socialHandle: '',
      socialUrl: '',
    });
  });

  it('should parse raw, markdown-fenced, and embedded JSON payloads', () => {
    assert.deepStrictEqual(extractJsonFromText('{"ok":true}'), { ok: true });
    assert.deepStrictEqual(
      extractJsonFromText('Aqui está o resultado:\n```json\n{"name":"Acme"}\n```'),
      { name: 'Acme' }
    );
    assert.deepStrictEqual(extractJsonFromText('Texto antes {"ads":[1,2]} texto depois'), {
      ads: [1, 2],
    });
  });

  it('should serve /api/health and /api/config/public without leaking private server secrets', async () => {
    const prevGoogle = process.env.GOOGLE_API_KEY;
    const prevMaps = process.env.GOOGLE_MAPS_API_KEY;
    const prevSerper = process.env.SERPER_API_KEY;
    process.env.GOOGLE_API_KEY = 'AIzaSySecretTestKeyForCheck';
    process.env.GOOGLE_MAPS_API_KEY = 'AIzaSyPrivateServerMapsKey999';
    process.env.SERPER_API_KEY = 'serper_secret_key_777';

    try {
      assert.strictEqual(getGoogleMapsApiKey(), 'AIzaSyPrivateServerMapsKey999');
      assert.strictEqual(getSerperApiKey(), 'serper_secret_key_777');

      await withServer(async (baseUrl) => {
        const healthRes = await fetch(`${baseUrl}/api/health`);
        assert.strictEqual(healthRes.status, 200);
        const healthJson = await healthRes.json();
        assert.strictEqual(healthJson.status, 'ok');
        assert.strictEqual(healthJson.geminiConfigured, true);
        assert.strictEqual(healthJson.googleTokenConfigured, true);
        assert.strictEqual(healthJson.googleMapsConfigured, true);
        assert.strictEqual(healthJson.serperConfigured, true);
        assert.strictEqual(healthJson.osmAvailable, true);
        assert.strictEqual(JSON.stringify(healthJson).includes('AIzaSySecretTestKeyForCheck'), false);
        assert.strictEqual(JSON.stringify(healthJson).includes('AIzaSyPrivateServerMapsKey999'), false);
        assert.strictEqual(JSON.stringify(healthJson).includes('serper_secret_key_777'), false);

        const configRes = await fetch(`${baseUrl}/api/config/public`);
        assert.strictEqual(configRes.status, 200);
        const configText = await configRes.text();
        assert.strictEqual(configText.includes('AIzaSySecretTestKeyForCheck'), false);
        assert.strictEqual(configText.includes('AIzaSyPrivateServerMapsKey999'), false);
        assert.strictEqual(configText.includes('serper_secret_key_777'), false);
      });
    } finally {
      if (prevGoogle === undefined) delete process.env.GOOGLE_API_KEY;
      else process.env.GOOGLE_API_KEY = prevGoogle;
      if (prevMaps === undefined) delete process.env.GOOGLE_MAPS_API_KEY;
      else process.env.GOOGLE_MAPS_API_KEY = prevMaps;
      if (prevSerper === undefined) delete process.env.SERPER_API_KEY;
      else process.env.SERPER_API_KEY = prevSerper;
    }
  });

  it('should require authentication on all Google AI and Google Maps query endpoints', async () => {
    const endpoints = [
      '/api/extract-instagram-followers',
      '/api/search-instagram-profile',
      '/api/analyze-ad',
      '/api/search-ads',
      '/api/generate-whatsapp-pitch',
      '/api/maps/search',
    ];

    await withServer(async (baseUrl) => {
      for (const ep of endpoints) {
        const res = await fetch(`${baseUrl}${ep}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ query: 'teste', handle: 'teste', niche: 'odonto', city: 'SP' }),
        });
        assert.ok(
          res.status === 401 || res.status === 503,
          `Endpoint ${ep} should reject unauthenticated requests (got ${res.status})`
        );
        const body = await res.json();
        assert.ok(typeof body.error === 'string' && body.error.length > 0);
      }
    });
  });

  it('should block private/loopback/metadata IPs and non-http schemes in SSRF URL guard', async () => {
    assert.strictEqual(isPrivateOrReservedIp('127.0.0.1'), true);
    assert.strictEqual(isPrivateOrReservedIp('10.0.0.1'), true);
    assert.strictEqual(isPrivateOrReservedIp('169.254.169.254'), true);
    assert.strictEqual(isPrivateOrReservedIp('192.168.1.10'), true);
    assert.strictEqual(isPrivateOrReservedIp('::1'), true);
    assert.strictEqual(isPrivateOrReservedIp('8.8.8.8'), false);

    assert.strictEqual(await isSafePublicUrl('http://localhost:3000'), null);
    assert.strictEqual(await isSafePublicUrl('http://169.254.169.254/latest/meta-data/'), null);
    assert.strictEqual(await isSafePublicUrl('file:///etc/passwd'), null);
  });

  it('should enforce RLS and 30-day coordinate expiry in Google Maps SQL migration', () => {
    const sqlPath = path.resolve(
      process.cwd(),
      'supabase/migrations/20261204_google_maps_prospecting_rls.sql'
    );
    assert.ok(fs.existsSync(sqlPath), 'Google Maps SQL migration must exist');
    const sql = fs.readFileSync(sqlPath, 'utf8');
    assert.ok(/ALTER\s+TABLE\s+public\.maps_prospect_reports\s+ENABLE\s+ROW\s+LEVEL\s+SECURITY/i.test(sql));
    assert.ok(/ALTER\s+TABLE\s+public\.maps_prospects\s+ENABLE\s+ROW\s+LEVEL\s+SECURITY/i.test(sql));
    assert.ok(sql.includes('auth.uid() = user_id'));
    assert.ok(sql.includes("INTERVAL '30 days'"));
  });

  it('should validate and clamp interactive map circle and bounds search areas', () => {
    assert.deepStrictEqual(
      parseMapSearchArea({ type: 'circle', lat: -23.55, lng: -46.63, radiusMeters: 999999 }),
      { type: 'circle', lat: -23.55, lng: -46.63, radiusMeters: 25000 }
    );
    assert.deepStrictEqual(
      parseMapSearchArea({ type: 'bounds', south: -23.6, west: -46.7, north: -23.5, east: -46.6 }),
      { type: 'bounds', south: -23.6, west: -46.7, north: -23.5, east: -46.6 }
    );
    assert.strictEqual(
      parseMapSearchArea({ type: 'bounds', south: -23.4, west: -46.7, north: -23.5, east: -46.6 }),
      undefined
    );
    assert.strictEqual(parseMapSearchArea({ type: 'circle', lat: 999, lng: 0, radiusMeters: 1000 }), undefined);
  });

  it('should parse Meta Ad Library single ad URLs, search URLs, and raw IDs', () => {
    const single = parseMetaAdLibraryUrl('https://www.facebook.com/ads/library/?id=2951765275179542');
    assert.strictEqual(single.isMetaAdLibraryUrl, true);
    assert.strictEqual(single.adId, '2951765275179542');

    const search = parseMetaAdLibraryUrl(
      'https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=BR&q=zen+seguros'
    );
    assert.strictEqual(search.isMetaAdLibraryUrl, true);
    assert.strictEqual(search.searchQuery, 'zen seguros');
    assert.strictEqual(search.country, 'BR');

    const rawId = parseMetaAdLibraryUrl('2951765275179542');
    assert.strictEqual(rawId.isMetaAdLibraryUrl, true);
    assert.strictEqual(rawId.normalizedUrl, 'https://www.facebook.com/ads/library/?id=2951765275179542');
  });
});
