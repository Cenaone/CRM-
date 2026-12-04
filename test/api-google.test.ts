import { describe, it } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import app from '../api/index.js';
import { getGoogleApiKey, extractJsonFromText } from '../api/_app.js';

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

  it('should serve /api/health and /api/config/public without leaking secrets', async () => {
    const prevGoogle = process.env.GOOGLE_API_KEY;
    process.env.GOOGLE_API_KEY = 'AIzaSySecretTestKeyForCheck';

    try {
      await withServer(async (baseUrl) => {
        const healthRes = await fetch(`${baseUrl}/api/health`);
        assert.strictEqual(healthRes.status, 200);
        const healthJson = await healthRes.json();
        assert.strictEqual(healthJson.status, 'ok');
        assert.strictEqual(healthJson.geminiConfigured, true);
        assert.strictEqual(healthJson.googleTokenConfigured, true);
        assert.strictEqual(JSON.stringify(healthJson).includes('AIzaSySecretTestKeyForCheck'), false);

        const configRes = await fetch(`${baseUrl}/api/config/public`);
        assert.strictEqual(configRes.status, 200);
        const configText = await configRes.text();
        assert.strictEqual(configText.includes('AIzaSySecretTestKeyForCheck'), false);
      });
    } finally {
      if (prevGoogle === undefined) delete process.env.GOOGLE_API_KEY;
      else process.env.GOOGLE_API_KEY = prevGoogle;
    }
  });

  it('should require authentication on all Google AI query endpoints', async () => {
    const endpoints = [
      '/api/extract-instagram-followers',
      '/api/search-instagram-profile',
      '/api/analyze-ad',
      '/api/search-ads',
      '/api/generate-whatsapp-pitch',
    ];

    await withServer(async (baseUrl) => {
      for (const ep of endpoints) {
        const res = await fetch(`${baseUrl}${ep}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ query: 'teste', handle: 'teste' }),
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
});
