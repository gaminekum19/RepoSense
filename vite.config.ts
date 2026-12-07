import { defineConfig, loadEnv, type Plugin, type ViteDevServer } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Serves the Vercel-style functions in /api during `npm run dev`,
 * so the whole app (UI + GitHub proxy + AI) runs locally with one command.
 */
function devApi(): Plugin {
  return {
    name: 'reposense-dev-api',
    configureServer(server: ViteDevServer) {
      server.middlewares.use('/api', async (req, res, next) => {
        try {
          const url = new URL(req.url || '/', 'http://localhost');
          const name = url.pathname.replace(/^\/+/, '').split('/')[0];
          const file = path.resolve('api', `${name}.ts`);
          if (!name || name.startsWith('_') || !fs.existsSync(file)) return next();
          const mod = await server.ssrLoadModule(file);
          const handler = mod[req.method || 'GET'];
          if (typeof handler !== 'function') {
            res.statusCode = 405;
            return res.end('Method not allowed');
          }
          const chunks: Buffer[] = [];
          for await (const c of req) chunks.push(c as Buffer);
          const headers = new Headers();
          for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers.set(k, v);
          const request = new Request(`http://localhost/api${url.pathname}${url.search}`, {
            method: req.method,
            headers,
            body: chunks.length && req.method !== 'GET' ? Buffer.concat(chunks) : undefined,
          });
          const response: Response = await handler(request);
          res.statusCode = response.status;
          response.headers.forEach((v, k) => res.setHeader(k, v));
          if (response.body) {
            const reader = response.body.getReader();
            for (;;) {
              const { value, done } = await reader.read();
              if (done) break;
              res.write(value);
            }
          }
          res.end();
        } catch (e) {
          console.error('[api]', e);
          res.statusCode = 500;
          res.end(JSON.stringify({ error: 'Dev API crashed', detail: String(e) }));
        }
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  // expose server-only secrets from .env to the dev API (never to the client bundle)
  const env = loadEnv(mode, process.cwd(), '');
  for (const k of ['GROQ_API_KEY', 'GROQ_MODEL', 'GEMINI_API_KEY', 'GEMINI_MODEL', 'AI_PROVIDER', 'GITHUB_TOKEN']) {
    if (env[k] && !process.env[k]) process.env[k] = env[k];
  }
  const demo = mode === 'demo';
  return {
    plugins: [react(), devApi(), ...(demo ? [viteSingleFile()] : [])],
    define: { __DEMO__: JSON.stringify(demo) },
    build: demo ? { outDir: 'dist-demo', assetsInlineLimit: 100_000_000 } : { outDir: 'dist' },
  };
});
