import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig, loadEnv} from 'vite';

export default defineConfig(({mode}) => {
  const env = loadEnv(mode, process.cwd(), '');
  const tmdbFallbackKey =
    env.VITE_TMDB_API_KEY ||
    process.env.VITE_TMDB_API_KEY ||
    env.TMDB_API_KEY ||
    process.env.TMDB_API_KEY ||
    '';

  const omdbFallbackKey =
    env.VITE_OMDB_API_KEY ||
    process.env.VITE_OMDB_API_KEY ||
    env.OMDB_API_KEY ||
    process.env.OMDB_API_KEY ||
    '';

  return {
    plugins: [react(), tailwindcss()],
    define: {
      __TMDB_ENV_FALLBACK__: JSON.stringify(tmdbFallbackKey),
      __OMDB_ENV_FALLBACK__: JSON.stringify(omdbFallbackKey),
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
