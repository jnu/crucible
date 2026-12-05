import path from 'node:path';
import {readFile} from 'node:fs/promises';
import {defineConfig, type Plugin} from 'vite';
import react from '@vitejs/plugin-react';
import {compression} from 'vite-plugin-compression2';

const SRC_ROOT = path.resolve(import.meta.dirname, 'src');
const DATA_ROOT = path.resolve(import.meta.dirname, 'data');

/**
 * Load `.dawg` wordlist chunks as raw strings (`export default "<b64>"`).
 *
 * The generated manifests in `data/dist` import these files without a `?raw`
 * suffix, so handle the extension directly.
 */
const dawgLoader = (): Plugin => ({
  name: 'crucible:dawg',
  enforce: 'pre',
  async load(id) {
    if (!id.endsWith('.dawg')) {
      return null;
    }
    const text = await readFile(id, 'utf8');
    return {code: `export default ${JSON.stringify(text)};`, map: null};
  },
});

export default defineConfig(({mode}) => {
  const PROD = mode === 'production';

  return {
    plugins: [dawgLoader(), react(), PROD && compression({algorithms: ['gzip']})],

    define: {
      DEBUG: JSON.stringify(!PROD),
    },

    resolve: {
      alias: {
        data: DATA_ROOT,
      },
    },

    worker: {
      format: 'es',
    },

    server: {
      port: 3000,
    },

    build: {
      outDir: 'build/app',
      emptyOutDir: true,
      sourcemap: !PROD,
      // Wordlist chunks are large by design; they're lazy-loaded.
      chunkSizeWarningLimit: 4096,
      rolldownOptions: {
        checks: {
          // Equivalent of the old CircularDependencyPlugin (failOnError).
          circularDependency: true,
        },
        onwarn(warning, defaultHandler) {
          if (
            warning.code === 'CIRCULAR_DEPENDENCY' &&
            warning.ids?.some((id) => id.startsWith(SRC_ROOT))
          ) {
            throw new Error(`Circular dependency in src: ${warning.message}`);
          }
          defaultHandler(warning);
        },
      },
    },
  };
});
