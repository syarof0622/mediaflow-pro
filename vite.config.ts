import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';

const timestamp = Date.now();

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
      // Local development calls cPanel through Vite so browser CORS does not
      // block authenticated multipart uploads. Production remains same-origin.
      proxy: {
        '/api': {
          target: process.env.VITE_CPANEL_PROXY_TARGET || 'https://management.mdrsh.web.id',
          changeOrigin: true,
          secure: true,
        },
        '/__cpanel_proxy': {
          target: process.env.VITE_CPANEL_PROXY_TARGET || 'https://management.mdrsh.web.id',
          changeOrigin: true,
          secure: true,
          rewrite: requestPath => requestPath.replace(/^\/__cpanel_proxy/, ''),
        },
      },
    },
    build: {
      rollupOptions: {
        output: {
          entryFileNames: `assets/[name]-[hash]-${timestamp}.js`,
          chunkFileNames: `assets/[name]-[hash]-${timestamp}.js`,
          assetFileNames: `assets/[name]-[hash]-${timestamp}.[ext]`,
          manualChunks: {
            'react-vendor': ['react', 'react-dom', 'react-router-dom', 'react-router'],
            'supabase-vendor': ['@supabase/supabase-js']
          }
        }
      }
    }
  };
});
