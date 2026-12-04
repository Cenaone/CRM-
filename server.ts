import express from 'express';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { getPublicGoogleMapsApiKey, getSupabaseConfig, mountApiRoutes } from './api/_app.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;
const isProd = process.env.NODE_ENV === 'production';

// Mount shared API routes (health, auth check, Google Gemini + Search + Maps endpoints)
mountApiRoutes(app, { includePublicConfig: false });

// Public client configuration (exposes ONLY browser-safe Supabase URL/anon key & public Maps JS key)
app.get('/api/config/public', (_req, res) => {
  const { rawSupabaseUrl, rawSupabaseAnonKey, isRealSupabaseConfigured } = getSupabaseConfig();
  res.json({
    supabaseUrl: isRealSupabaseConfigured ? rawSupabaseUrl : '',
    supabaseAnonKey: isRealSupabaseConfigured ? rawSupabaseAnonKey : '',
    googleMapsApiKey: getPublicGoogleMapsApiKey(),
    configured: isRealSupabaseConfigured,
  });
});

// Setup dev server with Vite middlewares or serve static in production
async function startServer() {
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.resolve(__dirname, 'dist')));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(__dirname, 'dist', 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`🚀 AdLead CRM Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
