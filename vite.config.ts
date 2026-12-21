import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { cloudflare } from '@cloudflare/vite-plugin';

const useLocalNodeProxy = process.env.LOCAL_NODE_SERVER === '1';
const isGitHubPages = process.env.GITHUB_PAGES === '1';

export default defineConfig({
  base: isGitHubPages ? './' : '/',
  plugins: [
    react(),
    tailwindcss(),
    ...(!useLocalNodeProxy && !isGitHubPages ? [cloudflare()] : []),
  ],
  server: {
    port: 5173,
    proxy: useLocalNodeProxy
      ? {
          '/api': {
            target: 'http://127.0.0.1:3456',
            changeOrigin: true,
          },
        }
      : undefined,
  },
  build: {
    outDir: isGitHubPages ? 'dist-pages' : 'dist',
    emptyOutDir: true,
  },
});
