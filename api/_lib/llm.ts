/**
 * Minimal, dependency-free LLM client for free-tier providers.
 * Keys are read from server-side env vars only and never sent to the browser.
 *  - Groq (OpenAI-compatible):  GROQ_API_KEY,   GROQ_MODEL   (default openai/gpt-oss-120b)
 *  - Google Gemini:             GEMINI_API_KEY, GEMINI_MODEL (default gemini-flash-latest)
 * AI_PROVIDER=gemini makes Gemini the first choice; the other is used as automatic fallback.
 */

export interface LlmMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

interface Provider {
  id: 'groq' | 'gemini';
  model: string;
  key: string;
}

const env = (k: string) => (typeof process !== 'undefined' ? process.env[k] : undefined)?.trim() || undefined;

export function providers(): Provider[] {
  const list: Provider[] = [];
  const groq = env('GROQ_API_KEY');
  const gemini = env('GEMINI_API_KEY');
  if (groq) list.push({ id: 'groq', key: groq, model: env('GROQ_MODEL') || 'openai/gpt-oss-120b' });
  if (gemini) list.push({ id: 'gemini', key: gemini, model: env('GEMINI_MODEL') || 'gemini-flash-latest' });
  if (env('AI_PROVIDER') === 'gemini') list.sort((a) => (a.id === 'gemini' ? -1 : 1));
  return list;
}

export class LlmError extends Error {
  constructor(
    message: string,
    public status = 502,
  ) {
    super(message);
  }
}

function withTimeout(ms: number, outer?: AbortSignal) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(new Error('timeout')), ms);
  outer?.addEventListener('abort', () => ctl.abort(outer.reason));
  return { signal: ctl.signal, done: () => clearTimeout(t) };
}

function toGemini(messages: LlmMessage[]) {
  const system = messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n\n');
  const contents = messages
    .filter((m) => m.role !== 'system')
    .map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] }));
  return { system, contents };
}

async function describeFailure(res: Response, p: Provider) {
  let detail = '';
  try {
    detail = (await res.text()).slice(0, 300);
  } catch {
    /* ignore */
  }
  if (res.status === 429) return new LlmError(`${p.id} free-tier rate limit reached. Try again in a minute.`, 429);
  if (res.status === 401 || res.status === 403) return new LlmError(`${p.id} rejected the API key. Check the server configuration.`, 502);
  return new LlmError(`${p.id} error ${res.status}: ${detail}`, 502);
}

async function callOnce(p: Provider, messages: LlmMessage[], opts: { json: boolean; maxTokens: number; temperature: number; stream: boolean }, signal: AbortSignal) {
  if (p.id === 'groq') {
    const body: Record<string, unknown> = {
      model: p.model,
      messages,
      temperature: opts.temperature,
      max_completion_tokens: opts.maxTokens,
      stream: opts.stream,
    };
    if (opts.json) body.response_format = { type: 'json_object' };
    if (/gpt-oss/.test(p.model)) body.reasoning_effort = 'low';
    return fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      signal,
      headers: { 'content-type': 'application/json', authorization: `Bearer ${p.key}` },
      body: JSON.stringify(body),
    });
  }
  const { system, contents } = toGemini(messages);
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(p.model)}:${opts.stream ? 'streamGenerateContent?alt=sse' : 'generateContent'}`;
  return fetch(url, {
    method: 'POST',
    signal,
    headers: { 'content-type': 'application/json', 'x-goog-api-key': p.key },
    body: JSON.stringify({
      systemInstruction: system ? { parts: [{ text: system }] } : undefined,
      contents,
      generationConfig: {
        temperature: opts.temperature,
        maxOutputTokens: opts.maxTokens + 4096, // headroom for "thinking" tokens on newer models
        ...(opts.json ? { responseMimeType: 'application/json' } : {}),
      },
    }),
  });
}

/** Non-streaming completion with automatic provider fallback. */
export async function complete(
  messages: LlmMessage[],
  opts: { json?: boolean; maxTokens?: number; temperature?: number; timeoutMs?: number } = {},
): Promise<{ text: string; provider: string }> {
  const list = providers();
  if (!list.length) throw new LlmError('No AI provider configured', 503);
  let lastErr: unknown;
  for (const p of list) {
    const t = withTimeout(opts.timeoutMs ?? 45_000);
    try {
      const res = await callOnce(p, messages, { json: !!opts.json, maxTokens: opts.maxTokens ?? 2500, temperature: opts.temperature ?? 0.4, stream: false }, t.signal);
      if (!res.ok) throw await describeFailure(res, p);
      const data = (await res.json()) as any; // eslint-disable-line @typescript-eslint/no-explicit-any
      const text =
        p.id === 'groq'
          ? data?.choices?.[0]?.message?.content
          : (data?.candidates?.[0]?.content?.parts || []).map((x: { text?: string; thought?: boolean }) => (x.thought ? '' : x.text || '')).join('');
      if (!text) throw new LlmError(`${p.id} returned an empty response`);
      return { text, provider: `${p.id}:${p.model}` };
    } catch (e) {
      lastErr = e;
    } finally {
      t.done();
    }
  }
  throw lastErr instanceof LlmError ? lastErr : new LlmError((lastErr as Error)?.message || 'AI request failed');
}

/** Streaming chat; returns a plain-text ReadableStream of tokens. Falls back to the next provider if the first fails to start. */
export async function stream(messages: LlmMessage[], opts: { maxTokens?: number; temperature?: number } = {}): Promise<{ body: ReadableStream<Uint8Array>; provider: string }> {
  const list = providers();
  if (!list.length) throw new LlmError('No AI provider configured', 503);
  let lastErr: unknown;
  for (const p of list) {
    const t = withTimeout(60_000);
    try {
      const res = await callOnce(p, messages, { json: false, maxTokens: opts.maxTokens ?? 1200, temperature: opts.temperature ?? 0.5, stream: true }, t.signal);
      if (!res.ok || !res.body) throw await describeFailure(res, p);
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      const enc = new TextEncoder();
      let buf = '';
      const body = new ReadableStream<Uint8Array>({
        async pull(controller) {
          for (;;) {
            const { value, done } = await reader.read();
            if (done) {
              t.done();
              controller.close();
              return;
            }
            buf += dec.decode(value, { stream: true });
            const lines = buf.split('\n');
            buf = lines.pop() ?? '';
            let emitted = false;
            for (const line of lines) {
              const s = line.trim();
              if (!s.startsWith('data:')) continue;
              const payload = s.slice(5).trim();
              if (!payload || payload === '[DONE]') continue;
              try {
                const j = JSON.parse(payload);
                const piece =
                  p.id === 'groq'
                    ? j?.choices?.[0]?.delta?.content
                    : (j?.candidates?.[0]?.content?.parts || []).map((x: { text?: string; thought?: boolean }) => (x.thought ? '' : x.text || '')).join('');
                if (piece) {
                  controller.enqueue(enc.encode(piece));
                  emitted = true;
                }
              } catch {
                /* partial line */
              }
            }
            if (emitted) return;
          }
        },
        cancel() {
          t.done();
          reader.cancel().catch(() => {});
        },
      });
      return { body, provider: `${p.id}:${p.model}` };
    } catch (e) {
      t.done();
      lastErr = e;
    }
  }
  throw lastErr instanceof LlmError ? lastErr : new LlmError((lastErr as Error)?.message || 'AI request failed');
}
