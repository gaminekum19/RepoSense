/* Unit tests. Run with `npm test` (bundles with Vite, then runs node:test). */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseRepoInput, similarQuery } from '../src/lib/github';
import { analyze, buildDigest, classifyPath, readmeSections } from '../src/lib/analyzer';
import { mergeInsights } from '../src/lib/ai';
import { offlineAnswer } from '../src/lib/offlineChat';
import { toReport } from '../src/lib/pipeline';
import { fixtureToBundle, type Fixture } from '../scripts/fixture';

const load = (name: string) => JSON.parse(fs.readFileSync(`tests/fixtures/${name}.json`, 'utf8')) as Fixture;
const taxonomyPkg = JSON.stringify({
  name: 'taxonomy',
  private: true,
  scripts: { dev: 'next dev', build: 'next build' },
  dependencies: { next: '13', react: '18', 'next-auth': '4', '@prisma/client': '4', tailwindcss: '3' },
  devDependencies: { typescript: '5', eslint: '8', prettier: '2' },
});
const taxonomy = () => fixtureToBundle(load('taxonomy'), '# Taxonomy\n\n## Features\n\n- New /app dir\n- Route handlers\n- Authentication using NextAuth\n\n## Running Locally\n\n1. Install dependencies using pnpm:\n\n```sh\npnpm install\n```\n', { 'package.json': taxonomyPkg });
const nano = () => fixtureToBundle(load('nanogpt'), '# nanoGPT\n\nThe simplest, fastest repository for training/finetuning medium-sized GPTs. It is a rewrite of minGPT.\n\n## install\n\n```\npip install torch numpy transformers datasets tiktoken wandb tqdm\n```\n\n## quick start\n\nTrain a character-level GPT.\n', {});

test('parseRepoInput accepts common URL shapes', () => {
  for (const s of ['https://github.com/vercel/next.js', 'github.com/vercel/next.js/', 'vercel/next.js', 'git@github.com:vercel/next.js.git', 'https://www.github.com/vercel/next.js/tree/canary/packages?x=1#readme']) {
    assert.deepEqual(parseRepoInput(s), { owner: 'vercel', name: 'next.js' }, s);
  }
});

test('parseRepoInput rejects junk', () => {
  for (const s of ['', 'hello', 'https://gitlab.com/a/b', 'github.com/-bad/x', 'github.com/a/..']) assert.throws(() => parseRepoInput(s), s);
});

test('classifyPath maps folders to layers', () => {
  assert.equal(classifyPath('src/components/Button.tsx', false), 'client');
  assert.equal(classifyPath('server/routes/user.js', false), 'api');
  assert.equal(classifyPath('prisma/schema.prisma', false), 'data');
  assert.equal(classifyPath('tests/test_app.py', false), 'tests');
  assert.equal(classifyPath('src/utils/math.test.ts', false), 'tests');
  assert.equal(classifyPath('.github/workflows/ci.yml', false), 'infra');
  assert.equal(classifyPath('train.py', true), 'ml');
});

test('full-stack Next.js repo is understood', () => {
  const a = analyze(taxonomy());
  const names = a.techs.map((t) => t.name);
  for (const n of ['Next.js', 'React', 'Prisma', 'NextAuth', 'TypeScript']) assert.ok(names.includes(n), n);
  assert.equal(a.repoType, 'Full-stack web app');
  const kinds = a.arch.nodes.map((n) => n.kind);
  for (const k of ['client', 'api', 'core', 'data'] as const) assert.ok(kinds.includes(k), k);
  assert.ok(a.arch.edges.some((e) => e.from === 'client' && e.to === 'api'));
  assert.ok(a.complexity.score > 35 && a.complexity.score < 80, String(a.complexity.score));
  assert.deepEqual(a.runCommands.slice(-2), ['pnpm install', 'pnpm dev']);
  assert.ok(a.insights.keyFeatures.includes('Route handlers'));
  assert.ok(a.keyFiles.some((k) => k.path === 'prisma/schema.prisma'));
});

test('ML repo is detected from README install steps', () => {
  const a = analyze(nano());
  assert.equal(a.repoType, 'Machine learning project');
  assert.ok(a.techs.some((t) => t.name === 'PyTorch'));
  assert.ok(a.runCommands.some((c) => c.startsWith('pip install torch')));
  assert.equal(a.complexity.level, 'Beginner');
  assert.equal(a.busFactor, 1);
});

test('scores stay within bounds and factors add up', () => {
  for (const b of [taxonomy(), nano()]) {
    const a = analyze(b);
    assert.equal(a.complexity.score, Math.min(100, a.complexity.factors.reduce((x, f) => x + f.points, 0)));
    for (const d of a.dna) assert.ok(d.value >= 0 && d.value <= 100, `${d.axis}=${d.value}`);
    assert.ok(a.health.score >= 0 && a.health.score <= 100);
    assert.ok(a.insights.fyp.score >= 0 && a.insights.fyp.score <= 100);
    assert.equal(a.activity.weekly.length, 12);
  }
});

test('digest is bounded for the LLM', () => {
  const b = taxonomy();
  b.readme = 'x '.repeat(100_000);
  const d = buildDigest(b, analyze(b));
  assert.ok(d.length <= 13_000, String(d.length));
  assert.match(d, /REPO: shadcn-ui\/taxonomy/);
});

test('mergeInsights keeps valid AI fields and rejects junk', () => {
  const base = analyze(taxonomy()).insights;
  const merged = mergeInsights(base, {
    summary: 'AI summary.',
    keyFeatures: ['A', 42, null, 'B'],
    improvements: [{ title: 'Do X', detail: 'Because', impact: 'nonsense' }, { title: '' }],
    fyp: { score: 500, verdict: 'Great' },
    learningPath: [{ phase: 'only one', steps: ['x'] }],
    uniqueIdeas: 'not an array',
  });
  assert.equal(merged.summary, 'AI summary.');
  assert.deepEqual(merged.keyFeatures, ['A', 'B']);
  assert.equal(merged.improvements.length, 1);
  assert.equal(merged.improvements[0].impact, 'medium');
  assert.equal(merged.fyp.score, Math.round(100 * 0.6 + base.fyp.score * 0.4));
  assert.deepEqual(merged.learningPath, base.learningPath, 'too-short AI roadmap falls back');
  assert.deepEqual(merged.uniqueIdeas, base.uniqueIdeas);
  assert.equal(mergeInsights(base, 'garbage'), base);
});

test('offline assistant answers common questions', () => {
  const r = toReport(taxonomy());
  assert.match(offlineAnswer(r, 'How do I run it locally?'), /pnpm install/);
  assert.match(offlineAnswer(r, 'what is the tech stack'), /Next\.js/);
  assert.match(offlineAnswer(r, 'where is the schema file?'), /prisma\/schema\.prisma/);
  assert.match(offlineAnswer(r, 'is this good for my final year project'), /Final-year project fit/);
});

test('similar-repo query prefers topics, then meaningful words', () => {
  const m = taxonomy().meta;
  assert.match(similarQuery(m), /^topic:nextauthjs topic:nextjs language:"TypeScript"/);
  const n = nano().meta;
  const q = similarQuery(n);
  assert.doesNotMatch(q, /simplest|fastest|repository/);
  assert.match(q, /language:"Python"/);
});

test('readmeSections splits by headings', () => {
  const s = readmeSections('# A\nintro\n## B\nbody b\n### C\nbody c');
  assert.deepEqual(s.map((x) => x.title), ['A', 'B', 'C']);
  assert.equal(s[1].body, 'body b');
});
