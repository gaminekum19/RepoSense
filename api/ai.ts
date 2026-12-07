import { CHAT_SYSTEM, INSIGHTS_SYSTEM } from './_lib/prompts.js';
import { complete, LlmError, providers, stream, type LlmMessage } from './_lib/llm.js';
import { clientIp, json, rateLimit } from './_lib/ratelimit.js';

const MAX_DIGEST = 16_000;
const insightCache = new Map<string, { at: number; data: unknown; provider: string }>();
const CACHE_MS = 6 * 60 * 60 * 1000;

function extractJson(text: string): unknown {
  const t = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
  try {
    return JSON.parse(t);
  } catch {
    const s = t.indexOf('{');
    const e = t.lastIndexOf('}');
    if (s >= 0 && e > s) return JSON.parse(t.slice(s, e + 1));
    throw new LlmError('AI returned malformed JSON');
  }
}

export async function POST(req: Request): Promise<Response> {
  if (!providers().length) return json({ error: 'AI is not configured on this server', code: 'no_ai' }, 503);

  let body: { task?: string; digest?: string; cacheKey?: string; messages?: { role: string; content: string }[] };
  try {
    body = await req.json();
  } catch {
    return json({ error: 'Invalid JSON body' }, 400);
  }
  const digest = String(body.digest || '').slice(0, MAX_DIGEST);
  if (digest.length < 50) return json({ error: 'Missing repository digest' }, 400);
  const ip = clientIp(req);

  if (body.task === 'insights') {
    const key = String(body.cacheKey || '').slice(0, 200);
    const hit = key && insightCache.get(key);
    if (hit && Date.now() - hit.at < CACHE_MS) return json({ insights: hit.data, provider: hit.provider, cached: true });
    const rl = rateLimit(`ins:${ip}`, 6, 60_000);
    if (!rl.ok) return json({ error: `Slow down: try again in ${rl.retryAfter}s`, code: 'rate_limited' }, 429, { 'retry-after': String(rl.retryAfter) });
    try {
      const { text, provider } = await complete(
        [
          { role: 'system', content: INSIGHTS_SYSTEM },
          { role: 'user', content: `DIGEST:\n${digest}` },
        ],
        { json: true, maxTokens: 3000, temperature: 0.35, timeoutMs: 50_000 },
      );
      const data = extractJson(text);
      if (key) {
        insightCache.set(key, { at: Date.now(), data, provider });
        if (insightCache.size > 300) insightCache.delete(insightCache.keys().next().value as string);
      }
      return json({ insights: data, provider });
    } catch (e) {
      const err = e instanceof LlmError ? e : new LlmError((e as Error).message);
      return json({ error: err.message, code: err.status === 429 ? 'rate_limited' : 'ai_failed' }, err.status);
    }
  }

  if (body.task === 'chat') {
    const rl = rateLimit(`chat:${ip}`, 20, 60_000);
    if (!rl.ok) return json({ error: `Slow down: try again in ${rl.retryAfter}s`, code: 'rate_limited' }, 429);
    const history = (Array.isArray(body.messages) ? body.messages : [])
      .filter((m) => (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
      .slice(-10)
      .map((m) => ({ role: m.role as 'user' | 'assistant', content: m.content.slice(0, 2500) }));
    if (!history.length || history[history.length - 1].role !== 'user') return json({ error: 'Missing question' }, 400);
    const messages: LlmMessage[] = [{ role: 'system', content: `${CHAT_SYSTEM}\n\nCONTEXT:\n${digest}` }, ...history];
    try {
      const { body: out, provider } = await stream(messages, { maxTokens: 1200 });
      return new Response(out, {
        headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'x-ai-provider': provider },
      });
    } catch (e) {
      const err = e instanceof LlmError ? e : new LlmError((e as Error).message);
      return json({ error: err.message, code: err.status === 429 ? 'rate_limited' : 'ai_failed' }, err.status);
    }
  }

  return json({ error: 'Unknown task' }, 400);
}

export function GET(): Response {
  return json({ error: 'Use POST' }, 405);
}
