import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// Use '/<repo>/' on GitHub Pages Actions builds, and '/' for local dev / Cloudflare Pages
const isGitHubPages = process.env.GITHUB_ACTIONS === 'true';
const repoName = process.env.GITHUB_REPOSITORY?.split('/')[1] || 'codewithme';

export default defineConfig(({ command }) => ({
  plugins: [react(), tailwindcss()],
  base: command === 'build' && isGitHubPages ? `/${repoName}/` : '/',
  build: {
    outDir: 'dist',
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/react') || id.includes('node_modules/react-dom')) {
            return 'react';
          }
          if (
            id.includes('node_modules/yjs') ||
            id.includes('node_modules/y-protocols') ||
            id.includes('node_modules/y-indexeddb') ||
            id.includes('node_modules/lib0')
          ) {
            return 'yjs';
          }
          if (
            id.includes('node_modules/codemirror') ||
            id.includes('node_modules/@codemirror') ||
            id.includes('node_modules/@lezer') ||
            id.includes('node_modules/y-codemirror.next')
          ) {
            return 'codemirror';
          }
        },
      },
    },
  },
}));
