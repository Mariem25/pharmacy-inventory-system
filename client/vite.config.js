import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The React dev server runs on http://localhost:5173.
// Every request that starts with /api is forwarded to the Express server
// (PORT in server/.env, 4000 by default). To the browser, the page and
// the API then come from the same address, so the login cookie is sent
// automatically and no CORS setup is needed.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://localhost:4000',
    },
  },
});
