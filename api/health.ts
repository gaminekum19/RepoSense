import { providers } from './_lib/llm.js';
import { json } from './_lib/ratelimit.js';

export function GET(): Response {
  const p = providers();
  return json(
    {
      ok: true,
      ai: p.length > 0,
      providers: p.map((x) => `${x.id}:${x.model}`),
      githubToken: !!process.env.GITHUB_TOKEN?.trim(),
    },
    200,
    { 'cache-control': 'public, s-maxage=60' },
  );
}
