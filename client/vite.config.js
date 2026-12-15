import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
// The same Content-Security-Policy as the API (one list, server/src/security.js).
import { cspHeaderValue } from '../server/src/security.js';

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
  // "npm run build" then "npm run preview" serves the built app on port 4173
  // with the Content-Security-Policy. The development server above does not
  // send it: its live reload needs inline scripts that the policy blocks.
  preview: {
    port: 4173,
    proxy: {
      '/api': 'http://localhost:4000',
    },
    headers: {
      'Content-Security-Policy': cspHeaderValue(),
    },
  },
});
