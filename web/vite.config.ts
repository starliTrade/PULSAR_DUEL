import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';

import { defineConfig } from 'vite';

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: [{ find: '@', replacement: import.meta.dirname }],
      // The pilot engine lives in server/src and imports './rules.js'
      // (NodeNext style). Map .js → .ts so Vite can bundle it for the browser
      // demo mode (GitHub Pages has no server).
      extensionAlias: { '.js': ['.ts', '.js'] },
    },
    server: {
      port: 3000,
      strictPort: true,
      // Dual-stack bind: '::' accepts IPv6 AND IPv4-mapped clients. A proxy
      // that dials `localhost` (→ ::1 first) gets connection-refused → 502
      // when the server listens on 0.0.0.0 only.
      host: '::',
      // Dev-server host allowlist (DNS-rebinding guard). A proxied Arena
      // preview needs its own host: set VITE_ALLOWED_HOSTS=comma,separated
      // or VITE_ALLOWED_HOSTS='*' to allow any host knowingly.
      allowedHosts: (() => {
        const raw = process.env.VITE_ALLOWED_HOSTS;
        if (!raw) return true; // sandbox preview: any host (dev only)
        if (raw.trim() === '*') return true as const;
        return raw.split(',').map((h) => h.trim()).filter(Boolean);
      })(),
      // The browser must never call localhost: for the game API — the dev
      // server proxies /api to the Node game server (default :8787).
      proxy: {
        '/api': {
          target: process.env.VITE_API_PROXY_TARGET || 'http://127.0.0.1:8787',
          changeOrigin: true,
        },
      },
    },
  };
});
