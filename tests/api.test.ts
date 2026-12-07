/* Serverless function tests with a mocked network. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { GET as github } from '../api/github';
import { POST as ai } from '../api/ai';
import { GET as health } from '../api/health';

const realFetch = globalThis.fetch;
test.afterEach(() => {
  globalThis.fetch = realFetch;
  delete process.env.GROQ_API_KEY;
  delete process.env.GEMINI_API_KEY;
  delete process.env.GITHUB_TOKEN;
});

test('github proxy blocks endpoints outside the allow-list', async () => {
  for (const p of ['user', 'repos/a/b/issues', 'repos/a/b/../../user', 'orgs/x/members']) {
    const r = await github(new Request(`http://x/api/github?path=${encodeURIComponent(p)}`));
    assert.ok(r.status === 403 || r.status === 400, `${p} -> ${r.status}`);
  }
});

test('github proxy forwards allowed calls with token, link header and CDN caching', async () => {
  process.env.GITHUB_TOKEN = 'tok';
  let seen: { url: string; auth?: string } | null = null;
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    seen = { url, auth: (init.headers as Record<string, string>).authorization };
    return new Response('[{"login":"a"}]', { status: 200, headers: { link: '<x?page=3>; rel="last"' } });
  }) as typeof fetch;
  const r = await github(new Request(`http://x/api/github?path=${encodeURIComponent('repos/a/b/contributors?per_page=30')}`));
  assert.equal(r.status, 200);
  assert.equal(seen!.url, 'https://api.github.com/repos/a/b/contributors?per_page=30');
  assert.equal(seen!.auth, 'Bearer tok');
  assert.equal(r.headers.get('x-gh-link'), '<x?page=3>; rel="last"');
  assert.match(r.headers.get('cache-control') || '', /s-maxage=600/);
});

test('ai endpoint reports missing configuration', async () => {
  const r = await ai(new Request('http://x/api/ai', { method: 'POST', body: '{}' }));
  assert.equal(r.status, 503);
  const h = await (await health()).json();
  assert.equal(h.ai, false);
});

test('ai insights calls Groq, parses JSON and falls back to Gemini on failure', async () => {
  process.env.GROQ_API_KEY = 'g';
  process.env.GEMINI_API_KEY = 'm';
  const calls: string[] = [];
  globalThis.fetch = (async (url: string) => {
    calls.push(url);
    if (url.includes('groq')) return new Response('rate limited', { status: 429 });
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '```json\n{"summary":"hi"}\n```' }] } }] }), { status: 200 });
  }) as typeof fetch;
  const r = await ai(new Request('http://x/api/ai', { method: 'POST', headers: { 'x-forwarded-for': '1.1.1.1' }, body: JSON.stringify({ task: 'insights', digest: 'REPO: a/b '.repeat(20), cacheKey: 'a/b@1' }) }));
  const j = await r.json();
  assert.equal(r.status, 200, JSON.stringify(j));
  assert.deepEqual(j.insights, { summary: 'hi' });
  assert.match(j.provider, /^gemini:/);
  assert.equal(calls.length, 2);
});

test('ai chat streams plain text from Groq SSE', async () => {
  process.env.GROQ_API_KEY = 'g';
  const sse = ['data: {"choices":[{"delta":{"content":"Hel"}}]}', 'data: {"choices":[{"delta":{"content":"lo"}}]}', 'data: [DONE]', ''].join('\n');
  globalThis.fetch = (async () => new Response(sse, { status: 200 })) as unknown as typeof fetch;
  const r = await ai(new Request('http://x/api/ai', { method: 'POST', headers: { 'x-forwarded-for': '2.2.2.2' }, body: JSON.stringify({ task: 'chat', digest: 'REPO: a/b '.repeat(20), messages: [{ role: 'user', content: 'hi' }] }) }));
  assert.equal(r.status, 200);
  assert.equal(await r.text(), 'Hello');
});
