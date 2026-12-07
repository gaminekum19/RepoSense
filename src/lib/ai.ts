import type { Analysis, ChatMessage, Idea, Improvement, Insights, RoadmapPhase, Skill } from './types';

export interface Health {
  ai: boolean;
  providers: string[];
  githubToken: boolean;
  server: boolean;
}

let healthPromise: Promise<Health> | null = null;

export function getHealth(): Promise<Health> {
  if (__DEMO__) return Promise.resolve({ ai: false, providers: [], githubToken: false, server: false });
  healthPromise ??= fetch('/api/health')
    .then(async (r) => {
      if (!(r.headers.get('content-type') || '').includes('json')) throw new Error('no api');
      const j = await r.json();
      return { ai: !!j.ai, providers: j.providers ?? [], githubToken: !!j.githubToken, server: true };
    })
    .catch(() => ({ ai: false, providers: [], githubToken: false, server: false }));
  return healthPromise;
}

/* ---------------------------------------------------------- validation */

const str = (v: unknown, max = 1200) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
const strArr = (v: unknown, n = 10, max = 300) =>
  Array.isArray(v) ? (v.map((x) => str(x, max)).filter(Boolean) as string[]).slice(0, n) : null;

function ideas(v: unknown, n = 6): Idea[] | null {
  if (!Array.isArray(v)) return null;
  const out: Idea[] = [];
  for (const x of v) {
    if (!x || typeof x !== 'object') continue;
    const title = str((x as Idea).title, 90);
    const detail = str((x as Idea).detail, 400);
    if (title && detail) out.push({ title, detail, tag: str((x as Idea).tag, 20) ?? undefined });
  }
  return out.length ? out.slice(0, n) : null;
}

/** Validates untrusted LLM JSON and merges it over the deterministic insights. */
export function mergeInsights(base: Insights, raw: unknown): Insights {
  if (!raw || typeof raw !== 'object') return base;
  const r = raw as Record<string, unknown>;
  const improvements = Array.isArray(r.improvements)
    ? (r.improvements
        .map((x: any) => ({ title: str(x?.title, 90), detail: str(x?.detail, 400), impact: ['high', 'medium', 'low'].includes(x?.impact) ? x.impact : 'medium' })) // eslint-disable-line @typescript-eslint/no-explicit-any
        .filter((x) => x.title && x.detail) as Improvement[])
    : [];
  const skills = Array.isArray(r.skills)
    ? (r.skills
        .map((x: any) => ({ name: str(x?.name, 60), level: ['basic', 'intermediate', 'advanced'].includes(x?.level) ? x.level : 'intermediate', why: str(x?.why, 200) ?? '' })) // eslint-disable-line @typescript-eslint/no-explicit-any
        .filter((x) => x.name) as Skill[])
    : [];
  const lp = Array.isArray(r.learningPath)
    ? (r.learningPath
        .map((x: any) => ({ phase: str(x?.phase, 80), goal: str(x?.goal, 200) ?? '', steps: strArr(x?.steps, 6, 240) ?? [] })) // eslint-disable-line @typescript-eslint/no-explicit-any
        .filter((x) => x.phase && x.steps.length) as RoadmapPhase[])
    : [];
  // keep official docs links from the deterministic roadmap
  const resources = base.learningPath.flatMap((p) => p.resources ?? []);
  if (lp.length && resources.length) lp[0].resources = resources.slice(0, 4);
  const fy = r.fyp as Record<string, unknown> | undefined;
  const fScore = typeof fy?.score === 'number' && isFinite(fy.score) ? Math.round(Math.max(0, Math.min(100, fy.score))) : null;
  const comparisons = Array.isArray(r.comparisons)
    ? (r.comparisons as any[]).map((x) => ({ repo: str(x?.repo, 120), difference: str(x?.difference, 300) })).filter((x) => x.repo && x.difference) // eslint-disable-line @typescript-eslint/no-explicit-any
    : [];
  return {
    summary: str(r.summary, 900) ?? base.summary,
    purpose: str(r.purpose, 400) ?? base.purpose,
    audience: str(r.audience, 300) ?? base.audience,
    eli5: str(r.eli5, 400) ?? base.eli5,
    keyFeatures: strArr(r.keyFeatures, 8, 160) ?? base.keyFeatures,
    howItWorks: strArr(r.howItWorks, 6, 300) ?? base.howItWorks,
    architectureNarrative: str(r.architectureNarrative, 900) ?? base.architectureNarrative,
    featureSuggestions: ideas(r.featureSuggestions) ?? base.featureSuggestions,
    uniqueIdeas: ideas(r.uniqueIdeas, 5) ?? base.uniqueIdeas,
    improvements: improvements.length ? improvements.slice(0, 6) : base.improvements,
    skills: skills.length ? skills.slice(0, 10) : base.skills,
    learningPath: lp.length >= 3 ? lp.slice(0, 6) : base.learningPath,
    fyp: {
      // blend AI judgement with the deterministic score so it stays explainable
      score: fScore === null ? base.fyp.score : Math.round(fScore * 0.6 + base.fyp.score * 0.4),
      verdict: str(fy?.verdict, 60) ?? base.fyp.verdict,
      rationale: str(fy?.rationale, 600) ?? base.fyp.rationale,
      extensions: strArr(fy?.extensions, 4, 200) ?? base.fyp.extensions,
    },
    comparisons: comparisons.length ? (comparisons as Insights['comparisons']) : base.comparisons,
  };
}

export async function fetchInsights(digest: string, cacheKey: string, signal?: AbortSignal): Promise<{ raw: unknown; provider: string }> {
  const res = await fetch('/api/ai', {
    method: 'POST',
    signal,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ task: 'insights', digest, cacheKey }),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(j.error || `AI request failed (${res.status})`);
  return { raw: j.insights, provider: j.provider };
}

export async function streamChat(
  digest: string,
  messages: ChatMessage[],
  onToken: (t: string) => void,
  signal?: AbortSignal,
): Promise<string> {
  const res = await fetch('/api/ai', {
    method: 'POST',
    signal,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ task: 'chat', digest, messages }),
  });
  if (!res.ok || !res.body) {
    const j = await res.json().catch(() => ({}));
    throw new Error(j.error || `Chat failed (${res.status})`);
  }
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let full = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    const t = dec.decode(value, { stream: true });
    full += t;
    onToken(t);
  }
  return full;
}

export const aiLabel = (a: Analysis) => (a.aiProvider ? a.aiProvider.split(':')[0].replace(/^\w/, (c) => c.toUpperCase()) : 'Heuristic engine');
