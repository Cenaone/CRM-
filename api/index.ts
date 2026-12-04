import { createApiApp } from './_app.js';

export const config = {
  maxDuration: 60,
};

const app = createApiApp({ includePublicConfig: true });

export default app;
