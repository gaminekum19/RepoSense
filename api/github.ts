import { json } from './_lib/ratelimit.js';

/**
 * Read-only GitHub REST proxy.
 * - Adds GITHUB_TOKEN (optional) so visitors share a 5,000 req/h budget instead of 60/h each.
 * - Successful responses are CDN-cached for 10 minutes, which also saves quota.
 * - Only a strict allow-list of public, read-only endpoints is reachable.
 */
const SEG = '[A-Za-z0-9._-]+';
const ALLOWED = [
  new RegExp(`^repos/${SEG}/${SEG}$`),
  new RegExp(`^repos/${SEG}/${SEG}/(languages|contributors|commits|readme)$`),
  new RegExp(`^repos/${SEG}/${SEG}/git/trees/[A-Za-z0-9._%/-]+$`),
  /^search\/repositories$/,
];

export async function GET(req: Request): Promise<Response> {
  const raw = new URL(req.url).searchParams.get('path') || '';
  if (raw.length > 600 || raw.includes('..')) return json({ message: 'Bad path' }, 400);
  const [pathname, query = ''] = raw.split('?');
  if (!ALLOWED.some((re) => re.test(pathname))) return json({ message: 'Endpoint not allowed' }, 403);

  const headers: Record<string, string> = {
    accept: 'application/vnd.github+json',
    'user-agent': 'RepoSense',
    'x-github-api-version': '2022-11-28',
  };
  const token = process.env.GITHUB_TOKEN?.trim();
  if (token) headers.authorization = `Bearer ${token}`;

  const url = `https://api.github.com/${pathname}${query ? `?${query}` : ''}`;
  let res: Response;
  try {
    res = await fetch(url, { headers });
    // An expired or revoked GITHUB_TOKEN should never take the site down: retry anonymously.
    if (res.status === 401 && headers.authorization) {
      delete headers.authorization;
      res = await fetch(url, { headers });
    }
  } catch {
    return json({ message: 'Could not reach GitHub' }, 502);
  }
  const text = await res.text();
  const out: Record<string, string> = {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': res.ok ? 'public, s-maxage=600, stale-while-revalidate=3600' : 'public, s-maxage=30',
  };
  const link = res.headers.get('link');
  if (link) out['x-gh-link'] = link;
  const remaining = res.headers.get('x-ratelimit-remaining');
  if (remaining) out['x-gh-remaining'] = remaining;
  return new Response(text || '{}', { status: res.status, headers: out });
}
