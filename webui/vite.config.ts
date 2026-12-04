import path from 'path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

const webuiRoot = __dirname;
const outputRoot = path.resolve(__dirname, '..', 'scripts', 'webui');

function classicScriptHtmlPlugin(): Plugin {
  return {
    name: 'probhub-classic-script-html',
    enforce: 'post',
    apply: 'build',
    transformIndexHtml(html) {
      return html
        .replace(
          /<script\s+type="module"\s+(?:crossorigin\s+)?src="(\/webui\/assets\/app\.js)"\s*><\/script>/g,
          '<script defer src="$1"></script>'
        )
        .replace(
          /<link\s+rel="stylesheet"\s+(?:crossorigin\s+)?href="(\/webui\/assets\/app\.css)"\s*>/g,
          '<link rel="stylesheet" href="$1">'
        );
    },
  };
}

export default defineConfig({
  root: webuiRoot,
  base: '/webui/assets/',
  plugins: [react(), classicScriptHtmlPlugin()],
  css: {
    postcss: path.join(webuiRoot, 'postcss.config.cjs'),
  },
  build: {
    outDir: outputRoot,
    emptyOutDir: false,
    assetsDir: '',
    sourcemap: false,
    cssCodeSplit: false,
    rollupOptions: {
      input: path.join(webuiRoot, 'index.html'),
      output: {
        format: 'iife',
        name: 'ProbHubWebUI',
        inlineDynamicImports: true,
        entryFileNames: 'app.js',
        chunkFileNames: 'chunks/[name].js',
        assetFileNames: (assetInfo) => {
          if (assetInfo.name && assetInfo.name.endsWith('.css')) {
            return 'app.css';
          }
          return 'assets/[name][extname]';
        },
        manualChunks: undefined,
      },
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://127.0.0.1:33933',
      '/webui/assets/vendor': 'http://127.0.0.1:33933',
      '/webui/assets/theme.js': 'http://127.0.0.1:33933',
      '/webui/assets/markdown-sanitizer.js': 'http://127.0.0.1:33933',
      '/webui/assets/mathjax-config.js': 'http://127.0.0.1:33933',
    },
  },
});
