/**
 * Deterministic repository analysis engine.
 * Everything here is computed from real GitHub data, so it works with no AI key
 * and gives the AI layer grounded facts (scores stay explainable and reproducible).
 */
import { FILE_HINTS, LANGUAGE_DOCS, MANIFEST_HINTS, NPM, PY, type TechDef } from './techdb';
import type {
  Analysis,
  ArchEdge,
  ArchNode,
  HealthCheck,
  Idea,
  Improvement,
  Insights,
  KeyFile,
  LayerKind,
  Level,
  ModuleStat,
  RepoBundle,
  RoadmapPhase,
  ScoreFactor,
  Skill,
  Tech,
} from './types';

export const ANALYSIS_VERSION = 3;

const clamp = (n: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, n));
const round = (n: number) => Math.round(n);
export const daysSince = (iso: string | null | undefined) =>
  iso ? Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000)) : null;

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/* ------------------------------------------------------------------ techs */

function safeJson(s: string): Record<string, unknown> | null {
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
}

export function detectTechs(b: RepoBundle): { techs: Tech[]; deps: number } {
  const out = new Map<string, Tech>();
  const add = (def: TechDef, evidence: string) => {
    if (!out.has(def.name)) out.set(def.name, { ...def, evidence });
  };
  let deps = 0;

  const totalLang = Object.values(b.languages).reduce((a, c) => a + c, 0) || 1;
  for (const [lang, bytes] of Object.entries(b.languages)) {
    if (bytes / totalLang >= 0.03) add({ name: lang, category: 'Language', docs: LANGUAGE_DOCS[lang] }, `${((bytes / totalLang) * 100).toFixed(1)}% of code`);
  }

  for (const [path, body] of Object.entries(b.manifests)) {
    if (path.endsWith('package.json')) {
      const pkg = safeJson(body);
      if (!pkg) continue;
      const all = {
        ...((pkg.dependencies as object) || {}),
        ...((pkg.devDependencies as object) || {}),
        ...((pkg.peerDependencies as object) || {}),
      };
      deps += Object.keys(all).length;
      for (const name of Object.keys(all)) {
        const def = NPM[name];
        if (def) add(def, `${name} in ${path}`);
      }
      if (pkg.name && Object.prototype.hasOwnProperty.call(NPM, pkg.name as string)) {
        // The repo *is* this tech (e.g. facebook/react)
        add(NPM[pkg.name as string], `package name in ${path}`);
      }
    } else if (/requirements[^/]*\.txt$|pyproject\.toml$|setup\.py$|environment\.ya?ml$/.test(path)) {
      const lines = body.split('\n').filter((l) => l.trim() && !l.trim().startsWith('#'));
      if (path.endsWith('.txt')) deps += lines.filter((l) => /^[A-Za-z0-9_.-]+/.test(l.trim())).length;
      else deps += (body.match(/^\s*["']?[A-Za-z0-9_.-]+["']?\s*([<>=~^!]=?|\[|:|,|$)/gm) || []).length >> 1;
      for (const [name, def] of Object.entries(PY)) {
        const re = new RegExp(`(^|["'\\s\\[,])${escapeRe(name)}(?=[\\s"'<>=~!\\[;,:]|$)`, 'im');
        if (re.test(body)) add(def, `${name} in ${path}`);
      }
    } else {
      if (/go\.mod$/.test(path)) deps += (body.match(/^\s+[\w.-]+\.[\w./-]+ v/gm) || []).length;
      if (/Cargo\.toml$/.test(path)) {
        const sec = body.split(/^\[/m).filter((s) => /^(dev-)?dependencies\]/.test(s));
        deps += sec.reduce((a, s) => a + (s.match(/^[\w-]+\s*=/gm) || []).length, 0);
      }
      if (/pom\.xml$/.test(path)) deps += (body.match(/<dependency>/g) || []).length;
      if (/build\.gradle/.test(path)) deps += (body.match(/^\s*(implementation|api|testImplementation|kapt|ksp)\b/gm) || []).length;
      if (/Gemfile$/.test(path)) deps += (body.match(/^\s*gem\s/gm) || []).length;
      if (/composer\.json$/.test(path)) {
        const c = safeJson(body);
        deps += Object.keys((c?.require as object) || {}).length + Object.keys((c?.['require-dev'] as object) || {}).length;
      }
      if (/pubspec\.yaml$/.test(path)) deps += (body.match(/^ {2}[a-z_]+:/gm) || []).length;
      for (const h of MANIFEST_HINTS) if (h.file.test(path) && h.match.test(body)) add(h.tech, `found in ${path}`);
    }
  }

  // install commands in the README (e.g. "pip install torch numpy", "npm i express")
  const readmeCode = (b.readme.match(/```[\s\S]*?```|^\s*\$?\s*(pip3?|npm|yarn|pnpm|conda)\s.*$/gm) || []).join('\n');
  for (const m of readmeCode.matchAll(/\b(?:pip3?|conda)\s+install\s+([^\n&|;]+)/g)) {
    for (const pkg of m[1].split(/\s+/).map((x) => x.replace(/[<>=~!].*$/, '').toLowerCase())) {
      if (PY[pkg]) add(PY[pkg], `${pkg} in README install steps`);
    }
  }
  for (const m of readmeCode.matchAll(/\b(?:npm\s+(?:i|install)|yarn\s+add|pnpm\s+(?:add|i))\s+([^\n&|;]+)/g)) {
    for (const pkg of m[1].split(/\s+/).map((x) => x.replace(/@[^/]*$/, ''))) {
      if (NPM[pkg]) add(NPM[pkg], `${pkg} in README install steps`);
    }
  }

  for (const e of b.tree) {
    for (const h of FILE_HINTS) if (h.match.test(e.path)) add(h.tech, e.path);
  }
  if (b.tree.some((e) => /(^|\/)tsconfig(\.[\w-]+)?\.json$/.test(e.path))) add(NPM.typescript, 'tsconfig.json');

  const order: Tech['category'][] = ['Language', 'Frontend', 'Backend', 'Database', 'AI/ML', 'Mobile', 'Desktop', 'Data', 'Testing', 'DevOps', 'Tooling'];
  const techs = [...out.values()].sort((a, b2) => order.indexOf(a.category) - order.indexOf(b2.category));
  return { techs, deps };
}

/* ----------------------------------------------------------- architecture */

const LAYER_RULES: { kind: LayerKind; re: RegExp }[] = [
  { kind: 'tests', re: /^(tests?|__tests__|specs?|e2e|cypress|testing|test-?utils|fixtures|playwright)$/i },
  { kind: 'docs', re: /^(docs?|documentation|website|site|examples?|demos?|samples?|benchmarks?|bench|tutorials?|guides?)$/i },
  { kind: 'infra', re: /^(\.github|\.circleci|deploy(ment)?s?|infra(structure)?|docker|k8s|kubernetes|helm|charts|terraform|ops|\.devcontainer|ci|nginx)$/i },
  { kind: 'ml', re: /^(ml|models?|notebooks?|training|train|datasets?|data_?sets?|inference|checkpoints|weights|ai|nlp|cv|pipelines?|experiments?)$/i },
  { kind: 'data', re: /^(db|database|migrations?|prisma|schemas?|entities|repositor(y|ies)|store|stores|persistence|dao|sql|seeds?)$/i },
  { kind: 'api', re: /^(api|apis|server|backend|routes?|routers?|controllers?|handlers?|endpoints?|middlewares?|graphql|resolvers|rpc|grpc|services?)$/i },
  { kind: 'client', re: /^(components?|pages|app|views?|ui|frontend|client|web|public|static|styles?|css|assets|layouts?|screens?|widgets?|templates|hooks|ios|android|www|renderer)$/i },
  { kind: 'cli', re: /^(cmd|cli|bin|scripts?|tools?|commands?)$/i },
];

const CLIENT_EXT = /\.(tsx|jsx|vue|svelte|html?|css|scss|sass|less|astro|dart|swift|kt|xib|storyboard)$/i;
const CODE_EXT = /\.(ts|tsx|js|jsx|mjs|cjs|py|go|rs|java|kt|kts|rb|php|cs|cpp|cc|c|h|hpp|swift|dart|scala|ex|exs|clj|lua|vue|svelte|sh|m|r|jl|zig|sol|ipynb)$/i;

const LAYER_META: Record<LayerKind, { label: string; desc: string }> = {
  client: { label: 'User Interface', desc: 'Screens, components and styles the user interacts with.' },
  api: { label: 'API / Server', desc: 'Routes, controllers and request handling that expose functionality.' },
  core: { label: 'Application Logic', desc: 'The core modules, libraries and business rules.' },
  data: { label: 'Data Layer', desc: 'Schemas, models, migrations and persistence.' },
  ml: { label: 'ML Pipeline', desc: 'Models, notebooks, training and inference code.' },
  cli: { label: 'CLI & Scripts', desc: 'Command-line entry points and automation scripts.' },
  infra: { label: 'DevOps & CI', desc: 'Build, deployment and continuous integration setup.' },
  tests: { label: 'Test Suite', desc: 'Automated tests that verify behaviour.' },
  docs: { label: 'Docs & Examples', desc: 'Documentation, examples and demo projects.' },
  external: { label: 'External Services', desc: 'Hosted databases and third-party APIs the code talks to.' },
};

export function classifyPath(path: string, isMlRepo: boolean): LayerKind {
  const segs = path.split('/');
  const dirs = segs.slice(0, -1);
  for (const rule of LAYER_RULES) {
    if (dirs.some((d) => rule.re.test(d))) return rule.kind;
  }
  const file = segs[segs.length - 1];
  if (/\.(test|spec)\.[a-z]+$|_test\.(go|py)$|^test_.*\.py$/i.test(file)) return 'tests';
  if (/\.ipynb$/i.test(file)) return 'ml';
  if (/\.sql$|schema\.prisma$/i.test(file)) return 'data';
  if (/^(Dockerfile|docker-compose.*|\.gitlab-ci\.yml|vercel\.json|netlify\.toml|Procfile)$/i.test(file)) return 'infra';
  if (/\.(md|mdx|rst|txt)$/i.test(file)) return 'docs';
  if (CLIENT_EXT.test(file)) return 'client';
  if (isMlRepo && /\.py$/.test(file)) return 'ml';
  return 'core';
}

function buildArchitecture(b: RepoBundle, techs: Tech[]) {
  const cats = new Set(techs.map((t) => t.category));
  const isMl = cats.has('AI/ML');
  const counts = new Map<LayerKind, { files: number; dirs: Map<string, number> }>();
  for (const e of b.tree) {
    if (e.type !== 'blob') continue;
    const kind = classifyPath(e.path, isMl);
    const c = counts.get(kind) ?? { files: 0, dirs: new Map() };
    c.files++;
    const top = e.path.includes('/') ? e.path.split('/').slice(0, e.path.split('/').length > 2 ? 2 : 1).join('/') : '(root)';
    c.dirs.set(top, (c.dirs.get(top) ?? 0) + 1);
    counts.set(kind, c);
  }

  const techFor = (kind: LayerKind) =>
    techs
      .filter((t) => {
        if (kind === 'client') return t.category === 'Frontend' || t.category === 'Mobile' || t.category === 'Desktop';
        if (kind === 'api') return t.category === 'Backend';
        if (kind === 'data') return t.category === 'Database';
        if (kind === 'ml') return t.category === 'AI/ML' || t.category === 'Data';
        if (kind === 'tests') return t.category === 'Testing';
        if (kind === 'infra') return t.category === 'DevOps';
        if (kind === 'core') return t.category === 'Language';
        if (kind === 'cli') return /CLI/.test(t.name);
        return false;
      })
      .map((t) => t.name)
      .slice(0, 5);

  const nodes: ArchNode[] = [];
  const order: LayerKind[] = ['client', 'api', 'core', 'ml', 'data', 'external', 'cli', 'infra', 'tests', 'docs'];
  for (const kind of order) {
    const c = counts.get(kind);
    let fileCount = c?.files ?? 0;
    const tt = techFor(kind);
    const hasTechEvidence =
      (kind === 'client' && (cats.has('Frontend') || cats.has('Mobile'))) ||
      (kind === 'api' && cats.has('Backend')) ||
      (kind === 'data' && cats.has('Database')) ||
      (kind === 'ml' && cats.has('AI/ML'));
    if (kind === 'external') {
      const ext = techs.filter((t) => /Firebase|Supabase|OpenAI|Anthropic|LangChain|Vercel AI/.test(t.name)).map((t) => t.name);
      if (!ext.length) continue;
      nodes.push({ id: kind, kind, label: LAYER_META[kind].label, description: LAYER_META[kind].desc, paths: [], techs: ext, fileCount: 0 });
      continue;
    }
    if (kind === 'client' && fileCount > 0 && !cats.has('Frontend') && !cats.has('Mobile') && !cats.has('Desktop')) {
      // .html/.css sprinkled in a backend repo are not a UI layer unless substantial
      if (fileCount < 8 && fileCount / Math.max(1, b.tree.length) < 0.1) fileCount = 0;
    }
    if (fileCount === 0 && !hasTechEvidence) continue;
    if (kind === 'core' && fileCount < 2 && nodes.length) continue;
    const paths = c ? [...c.dirs.entries()].sort((a, d) => d[1] - a[1]).slice(0, 6).map(([p]) => p) : [];
    nodes.push({ id: kind, kind, label: LAYER_META[kind].label, description: LAYER_META[kind].desc, paths, techs: tt, fileCount });
  }
  if (!nodes.some((n) => ['client', 'api', 'core', 'ml', 'cli'].includes(n.kind))) {
    nodes.unshift({ id: 'core', kind: 'core', label: LAYER_META.core.label, description: LAYER_META.core.desc, paths: [], techs: techFor('core'), fileCount: 0 });
  }

  const has = (k: LayerKind) => nodes.some((n) => n.kind === k);
  const edges: ArchEdge[] = [];
  const e = (from: LayerKind, to: LayerKind, label: string) => {
    if (has(from) && has(to)) edges.push({ from, to, label });
  };
  if (has('api')) e('client', 'api', 'HTTP requests');
  else e('client', 'core', 'calls into');
  e('api', 'core', 'invokes');
  if (has('core')) e('core', 'data', 'reads / writes');
  else e('api', 'data', 'queries');
  if (!has('core') && !has('api')) e('client', 'data', 'reads / writes');
  if (has('api')) e('api', 'ml', 'runs inference');
  else e('core', 'ml', 'uses models');
  e('data', 'ml', 'feeds data');
  e(has('api') ? 'api' : 'core', 'external', 'calls');
  if (!has('api') && !has('core')) e('client', 'external', 'calls');
  e('cli', 'core', 'executes');
  e('tests', has('core') ? 'core' : 'api', 'verifies');
  e('infra', has('api') ? 'api' : 'core', 'builds & ships');
  e('docs', 'core', 'explains');
  return { nodes, edges };
}

function buildModules(b: RepoBundle, isMl: boolean): ModuleStat[] {
  const blobs = b.tree.filter((e) => e.type === 'blob');
  const agg = (depth: number, prefix = '') => {
    const m = new Map<string, { files: number; bytes: number }>();
    for (const e of blobs) {
      if (prefix && !e.path.startsWith(prefix)) continue;
      const segs = e.path.split('/');
      const key = segs.length > depth ? segs.slice(0, depth).join('/') : prefix ? prefix.replace(/\/$/, '') + ' (files)' : '(root files)';
      const v = m.get(key) ?? { files: 0, bytes: 0 };
      v.files++;
      v.bytes += e.size;
      m.set(key, v);
    }
    return m;
  };
  let m = agg(1);
  const total = blobs.length || 1;
  // monorepo: expand the dominant folder one level
  const dominant = [...m.entries()].find(([k, v]) => k !== '(root files)' && v.files / total > 0.55);
  if (dominant) {
    const sub = agg(2, dominant[0] + '/');
    if (sub.size > 2) {
      m.delete(dominant[0]);
      for (const [k, v] of sub) m.set(k, v);
    }
  }
  const roleOf = (path: string) => {
    const prefix = path.endsWith(' (files)') ? null : path === '(root files)' ? null : path + '/';
    const votes = new Map<LayerKind, number>();
    for (const e of blobs) {
      const inMod = prefix ? e.path.startsWith(prefix) : path === '(root files)' ? !e.path.includes('/') : e.path.startsWith(path.replace(' (files)', '/')) && e.path.split('/').length === path.split('/').length + 1;
      if (!inMod || !CODE_EXT.test(e.path + '') && !/\.(md|mdx)$/i.test(e.path)) continue;
      const k = classifyPath(e.path, isMl);
      votes.set(k, (votes.get(k) ?? 0) + 1);
    }
    const best = [...votes.entries()].sort((a, c) => c[1] - a[1])[0];
    return best ? LAYER_META[best[0]].label : 'Static assets';
  };
  return [...m.entries()]
    .map(([path, v]) => ({
      path,
      files: v.files,
      bytes: v.bytes,
      share: v.files / total,
      role: roleOf(path),
    }))
    .sort((a, c) => c.files - a.files)
    .slice(0, 14);
}

/* -------------------------------------------------------------- repo type */

function detectRepoType(b: RepoBundle, techs: Tech[]): string {
  const cats = new Set(techs.map((t) => t.category));
  const names = new Set(techs.map((t) => t.name));
  const blobs = b.tree.filter((e) => e.type === 'blob');
  const md = blobs.filter((e) => /\.(md|mdx)$/i.test(e.path)).length;
  const code = blobs.filter((e) => CODE_EXT.test(e.path)).length;
  if (/^awesome[-_]/i.test(b.meta.name) || (blobs.length > 0 && md / blobs.length > 0.6 && code < 10)) return 'Curated list / documentation';
  if (['Unity', 'Godot', 'Bevy'].some((n) => names.has(n))) return 'Game';
  if (cats.has('Mobile')) return 'Mobile app';
  if (cats.has('Desktop')) return 'Desktop app';
  const pkg = safeJson(b.manifests['package.json'] ?? '');
  const isLibPkg = !!pkg && (pkg.main || pkg.exports || pkg.module) && !pkg.private;
  if (cats.has('AI/ML') && !cats.has('Frontend') && !cats.has('Backend')) return 'Machine learning project';
  if (cats.has('AI/ML')) return 'AI-powered application';
  if (isLibPkg && (names.has('React') || names.has('Vue') || names.has('Next.js')) && b.meta.stars > 5000) return 'Framework / library';
  if (cats.has('Frontend') && (cats.has('Backend') || cats.has('Database'))) return 'Full-stack web app';
  if (cats.has('Frontend')) return isLibPkg ? 'Frontend library' : 'Frontend web app';
  if (cats.has('Backend')) return isLibPkg ? 'Backend library' : 'Backend / API service';
  if (techs.some((t) => /CLI/.test(t.name)) || blobs.some((e) => /^(cmd|bin)\//.test(e.path))) return 'Command-line tool';
  if (isLibPkg || b.manifests['setup.py'] || b.manifests['pyproject.toml'] || /\[lib\]/.test(b.manifests['Cargo.toml'] ?? '')) return 'Software library';
  if (blobs.some((e) => /\.(html?)$/i.test(e.path)) && code < 40) return 'Static website';
  return 'Software project';
}

/* ------------------------------------------------------------- complexity */

function complexity(b: RepoBundle, techs: Tech[], nodes: ArchNode[], deps: number, depth: number, codeBytes: number) {
  const files = b.tree.filter((e) => e.type === 'blob').length;
  const totalLang = Object.values(b.languages).reduce((a, c) => a + c, 0) || 1;
  const langs = Object.values(b.languages).filter((v) => v / totalLang >= 0.02).length;
  const layers = nodes.filter((n) => !['docs', 'tests', 'infra'].includes(n.kind)).length;
  const cats = new Set(techs.map((t) => t.category)).size;
  const contrib = b.contributorCount;
  const f = (label: string, value: string, ratio: number, max: number, note: string): ScoreFactor => ({
    label,
    value,
    points: round(clamp(ratio) * max),
    max,
    note,
  });
  const factors: ScoreFactor[] = [
    f('Codebase size', `${files.toLocaleString()} files${b.treeTruncated ? '+' : ''}`, Math.log10(files + 1) / Math.log10(20000), 22, 'More files mean more to navigate and keep consistent.'),
    f('Code volume', fmtBytes(codeBytes), (Math.log10(codeBytes + 1) - 3) / 5, 18, 'Total bytes of source code reported by GitHub.'),
    f('Dependencies', `${deps} packages`, Math.log10(deps + 1) / Math.log10(300), 14, 'Every dependency is an API to learn and a version to maintain.'),
    f('Architecture layers', `${layers} layers`, layers / 6, 14, 'UI, API, logic, data and ML layers each add moving parts.'),
    f('Languages', `${langs} language${langs === 1 ? '' : 's'}`, langs / 6, 10, 'Polyglot codebases require broader knowledge.'),
    f('Folder depth', `${depth} levels`, (depth - 1) / 9, 8, 'Deep nesting signals layered abstractions.'),
    f('Collaboration', `${contrib.toLocaleString()}${b.contributorCountIsLowerBound ? '+' : ''} contributors`, Math.log10(contrib + 1) / 3, 8, 'Large teams bring conventions, reviews and process.'),
    f('Stack breadth', `${cats} tech areas`, cats / 8, 6, 'Distinct areas such as frontend, DevOps and testing.'),
  ];
  const score = Math.min(100, factors.reduce((a, c) => a + c.points, 0));
  const level: Level = score < 30 ? 'Beginner' : score < 55 ? 'Intermediate' : score < 78 ? 'Advanced' : 'Expert';
  const blurb = {
    Beginner: 'Compact and approachable. A great codebase to read end to end in an afternoon.',
    Intermediate: 'A well-structured project with moderate complexity and a few moving parts.',
    Advanced: 'A substantial system with several layers. Expect to spend days learning its conventions.',
    Expert: 'A large, mature codebase. Best explored one subsystem at a time.',
  }[level];
  return { score, level, factors, blurb };
}

export function fmtBytes(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 ** 2) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 ** 3) return `${(n / 1024 ** 2).toFixed(1)} MB`;
  return `${(n / 1024 ** 3).toFixed(2)} GB`;
}

/* ----------------------------------------------------------------- health */

function health(b: RepoBundle, techs: Tech[]) {
  const p = b.tree.map((e) => e.path);
  const hasFile = (re: RegExp) => p.some((x) => re.test(x));
  const pushedDays = daysSince(b.meta.pushedAt) ?? 9999;
  const testFiles = p.filter((x) => classifyPath(x, false) === 'tests').length;
  const checks: HealthCheck[] = [
    { id: 'readme', label: 'Detailed README', ok: b.readme.length >= 1500, weight: 15, tip: 'Expand the README with setup steps, usage examples and screenshots.', fix: 'Expand the README' },
    { id: 'license', label: 'Open-source license', ok: !!b.meta.license, weight: 12, tip: 'Add a LICENSE file (MIT or Apache-2.0) so others can legally reuse the code.', fix: 'Add an open-source license' },
    { id: 'tests', label: 'Automated tests', ok: testFiles >= 3 || techs.some((t) => t.category === 'Testing'), weight: 14, tip: 'Add unit tests for the core modules and run them in CI.', fix: 'Add automated tests' },
    { id: 'ci', label: 'Continuous integration', ok: hasFile(/^\.github\/workflows\/|^\.gitlab-ci\.yml$|^\.circleci\/|^azure-pipelines\.yml$|^\.travis\.yml$/), weight: 12, tip: 'Add a GitHub Actions workflow that lints, tests and builds every pull request.', fix: 'Set up continuous integration' },
    { id: 'active', label: 'Active in the last 90 days', ok: pushedDays <= 90, weight: 10, tip: 'Recent commits signal the project is maintained.', fix: 'Resume active maintenance' },
    { id: 'contributing', label: 'Contributing guide', ok: hasFile(/(^|\/)CONTRIBUTING(\.md)?$/i), weight: 6, tip: 'Add CONTRIBUTING.md describing how to set up, branch and open PRs.', fix: 'Write a contributing guide' },
    { id: 'description', label: 'Repository description', ok: b.meta.description.length > 10, weight: 5, tip: 'Write a one-line description on the GitHub repo page.', fix: 'Add a repository description' },
    { id: 'topics', label: 'Discoverable topics', ok: b.meta.topics.length >= 2, weight: 5, tip: 'Add GitHub topics so people can find the project.', fix: 'Add GitHub topics' },
    { id: 'templates', label: 'Issue / PR templates', ok: hasFile(/^\.github\/(ISSUE_TEMPLATE|PULL_REQUEST_TEMPLATE|pull_request_template)/i), weight: 4, tip: 'Add issue and PR templates to get consistent reports.', fix: 'Add issue and PR templates' },
    { id: 'changelog', label: 'Changelog', ok: hasFile(/(^|\/)(CHANGELOG|HISTORY|RELEASES)(\.md)?$/i) || hasFile(/^\.changeset\//), weight: 4, tip: 'Keep a CHANGELOG.md so users know what changed.', fix: 'Keep a changelog' },
    { id: 'docs', label: 'Docs site or homepage', ok: !!b.meta.homepage || hasFile(/^docs?\//i), weight: 4, tip: 'Publish docs or a live demo and link it as the repo homepage.', fix: 'Publish docs or a demo site' },
    { id: 'coc', label: 'Code of conduct', ok: hasFile(/(^|\/)CODE_OF_CONDUCT(\.md)?$/i), weight: 3, tip: 'Add a CODE_OF_CONDUCT.md to set community expectations.', fix: 'Add a code of conduct' },
    { id: 'security', label: 'Security policy', ok: hasFile(/(^|\/)SECURITY(\.md)?$/i), weight: 3, tip: 'Add SECURITY.md explaining how to report vulnerabilities.', fix: 'Add a security policy' },
    { id: 'gitignore', label: '.gitignore present', ok: hasFile(/^\.gitignore$/), weight: 3, tip: 'Add a .gitignore so build output and secrets stay out of git.', fix: 'Add a .gitignore' },
  ];
  const score = checks.reduce((a, c) => a + (c.ok ? c.weight : 0), 0);
  return { score, checks, testFiles };
}

/* --------------------------------------------------------------- activity */

function activity(b: RepoBundle) {
  const weeks = new Array(12).fill(0);
  const now = Date.now();
  for (const c of b.commits) {
    const age = (now - new Date(c.date).getTime()) / (7 * 86_400_000);
    if (age >= 0 && age < 12) weeks[11 - Math.floor(age)]++;
  }
  const last = b.commits[0]?.date ?? b.meta.pushedAt;
  const lastCommitDays = daysSince(last);
  const recent = weeks.slice(-4).reduce((a, c) => a + c, 0);
  let label = 'Dormant';
  if (b.meta.archived) label = 'Archived';
  else if (lastCommitDays !== null && lastCommitDays <= 7 && recent >= 10) label = 'Very active';
  else if (lastCommitDays !== null && lastCommitDays <= 30) label = 'Active';
  else if (lastCommitDays !== null && lastCommitDays <= 180) label = 'Slowing down';
  return { weekly: weeks, lastCommitDays, label };
}

function busFactor(b: RepoBundle) {
  const c = b.contributors.map((x) => x.contributions).sort((a, d) => d - a);
  const total = c.reduce((a, x) => a + x, 0);
  if (!total) return 1;
  let acc = 0;
  for (let i = 0; i < c.length; i++) {
    acc += c[i];
    if (acc >= total / 2) return i + 1;
  }
  return c.length;
}

/* -------------------------------------------------------------- key files */

function keyFiles(b: RepoBundle): KeyFile[] {
  const blobs = b.tree.filter((e) => e.type === 'blob').map((e) => e.path);
  const depth = (p: string) => p.split('/').length;
  const out: KeyFile[] = [];
  const push = (p: string | undefined, reason: string) => {
    if (p && !out.some((k) => k.path === p)) out.push({ path: p, reason });
  };
  const find = (re: RegExp, maxDepth = 3) => blobs.filter((p) => re.test(p) && depth(p) <= maxDepth).sort((a, c) => depth(a) - depth(c) || a.length - c.length)[0];
  push(b.readmePath ?? undefined, 'Start here: what the project does and how to run it.');
  push(find(/(^|\/)(package\.json|pyproject\.toml|go\.mod|Cargo\.toml|pom\.xml|build\.gradle(\.kts)?|pubspec\.yaml|requirements\.txt)$/, 2), 'Dependencies and scripts: the project’s shopping list.');
  push(find(/(^|\/)(main|index|app|server|cli|__main__|manage|App|Program|lib)\.(ts|tsx|js|jsx|mjs|py|go|rs|java|kt|dart|cs)$/, 3), 'Likely entry point where execution begins.');
  push(find(/(^|\/)(routes?|router|urls|api)\.(ts|js|py|go|rb|php)$|(^|\/)routes?\//, 4), 'Routing: how requests map to code.');
  push(find(/(^|\/)(schema\.prisma|models?\.(py|ts|js|go)|schema\.(sql|ts|graphql))$/, 4), 'Data model: the shapes the app stores.');
  push(find(/(^|\/)(next|vite|webpack|nuxt|svelte|astro|tailwind)\.config\.(js|ts|mjs|cjs)$/, 2), 'Build / framework configuration.');
  push(find(/(^|\/)(Dockerfile|docker-compose\.ya?ml|compose\.ya?ml)$/, 2), 'How the app is containerised and run.');
  push(find(/^\.github\/workflows\/[^/]+\.ya?ml$/, 3), 'CI pipeline: what runs on every push.');
  push(find(/(^|\/)CONTRIBUTING\.md$/i, 2), 'How to contribute: conventions and workflow.');
  push(find(/\.ipynb$/, 3), 'Notebook with experiments or a walkthrough.');
  return out.slice(0, 8);
}

/* ------------------------------------------------------------ run commands */

function runCommands(b: RepoBundle): string[] {
  const p = new Set(b.tree.map((e) => e.path));
  const cmds = [`git clone https://github.com/${b.meta.fullName}.git`, `cd ${b.meta.name}`];
  const pkg = safeJson(b.manifests['package.json'] ?? '');
  if (p.has('docker-compose.yml') || p.has('docker-compose.yaml') || p.has('compose.yaml')) {
    cmds.push('docker compose up');
    return cmds;
  }
  if (pkg) {
    const pm = p.has('pnpm-lock.yaml') ? 'pnpm' : p.has('yarn.lock') ? 'yarn' : p.has('bun.lockb') || p.has('bun.lock') ? 'bun' : 'npm';
    cmds.push(`${pm} install`);
    const scripts = (pkg.scripts as Record<string, string>) || {};
    const run = (s: string) => (pm === 'npm' ? `npm run ${s}` : `${pm} ${s}`);
    if (scripts.dev) cmds.push(run('dev'));
    else if (scripts.start) cmds.push(pm === 'npm' ? 'npm start' : `${pm} start`);
    else if (scripts.build) cmds.push(run('build'));
    if (scripts.test) cmds.push(pm === 'npm' ? 'npm test' : `${pm} test`);
    return cmds;
  }
  const req = Object.keys(b.manifests).find((k) => /requirements[^/]*\.txt$/.test(k));
  if (req || b.manifests['pyproject.toml'] || b.manifests['setup.py']) {
    cmds.push('python -m venv .venv && source .venv/bin/activate');
    cmds.push(req ? `pip install -r ${req}` : 'pip install -e .');
    if (p.has('manage.py')) cmds.push('python manage.py migrate', 'python manage.py runserver');
    else if ([...p].some((x) => /^(app|main|streamlit_app)\.py$/.test(x)) && /streamlit/.test(Object.values(b.manifests).join())) cmds.push('streamlit run ' + ([...p].find((x) => /^(app|main|streamlit_app)\.py$/.test(x)) as string));
    else if (/fastapi/i.test(Object.values(b.manifests).join()) && p.has('main.py')) cmds.push('uvicorn main:app --reload');
    else if (p.has('main.py')) cmds.push('python main.py');
    else if (p.has('app.py')) cmds.push('python app.py');
    return cmds;
  }
  const pipLine = b.readme.match(/^\s*\$?\s*(pip3? install [^\n`]+)$/m)?.[1]?.trim();
  if (pipLine || [...p].some((x) => /^[^/]+\.py$/.test(x))) {
    if (pipLine) cmds.push(pipLine);
    const entry = ['main.py', 'app.py', 'train.py', 'run.py', 'cli.py'].find((x) => p.has(x));
    if (entry) cmds.push(`python ${entry}`);
    if (pipLine || entry) return cmds;
  }
  if (b.manifests['go.mod']) cmds.push('go mod download', 'go run .');
  else if (b.manifests['Cargo.toml']) cmds.push('cargo run');
  else if (b.manifests['pom.xml']) cmds.push(p.has('mvnw') ? './mvnw spring-boot:run' : 'mvn package');
  else if (Object.keys(b.manifests).some((k) => k.includes('build.gradle'))) cmds.push(p.has('gradlew') ? './gradlew build' : 'gradle build');
  else if (b.manifests['pubspec.yaml']) cmds.push('flutter pub get', 'flutter run');
  else if (b.manifests['Gemfile']) cmds.push('bundle install', p.has('bin/rails') ? 'bin/rails server' : 'bundle exec ruby app.rb');
  else if (b.manifests['composer.json']) cmds.push('composer install', p.has('artisan') ? 'php artisan serve' : 'php -S localhost:8000');
  else if (p.has('Makefile')) cmds.push('make');
  else if (p.has('index.html')) cmds.push('npx serve .');
  return cmds;
}

/* --------------------------------------------------------------- README NLP */

export function readmeToText(md: string): string {
  return md
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[!\[[^\]]*\]\([^)]*\)\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^\s*\[[^\]]+\]:\s*\S+.*$/gm, ' ')
    .replace(/[*_`~]/g, '')
    .replace(/&[a-z]+;/g, ' ');
}

export function readmeParagraphs(md: string): string[] {
  return readmeToText(md)
    .split(/\n\s*\n/)
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter((p) => p.length > 60 && !/^#/.test(p) && !/^[|>-]/.test(p) && /[a-z]{3}.*\./i.test(p) && !/^(npm|yarn|pip|git|cd|\$)\s/.test(p));
}

export function readmeSections(md: string): { title: string; body: string }[] {
  const re = /^(#{1,4})\s+(.+)$/gm;
  const heads: { title: string; at: number; bodyStart: number }[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(md))) heads.push({ title: readmeToText(m[2]).trim(), at: m.index, bodyStart: m.index + m[0].length });
  return heads.map((h, i) => ({ title: h.title, body: md.slice(h.bodyStart, i + 1 < heads.length ? heads[i + 1].at : md.length).trim() }));
}

function readmeFeatures(md: string): string[] {
  const secs = readmeSections(md);
  const sec = secs.find((s) => /feature|highlight|why|what.*(can|does)|capabilit|key/i.test(s.title));
  const src = sec?.body ?? '';
  const bullets = src
    .split('\n')
    .filter((l) => /^\s*([-*+]|\d+\.)\s+/.test(l))
    .map((l) => readmeToText(l.replace(/^\s*([-*+]|\d+\.)\s+/, '')).replace(/\s+/g, ' ').trim())
    .map((l) => l.replace(/^[^\w(]+/, ''))
    .filter((l) => l.length > 6 && l.length < 220);
  return bullets.slice(0, 7);
}

const firstSentences = (s: string, n = 2) => (s.match(/[^.!?]+[.!?]+/g) || [s]).slice(0, n).join(' ').trim();

/* --------------------------------------------------------------- insights */

function heuristicInsights(b: RepoBundle, a: Omit<Analysis, 'insights' | 'aiProvider' | 'aiError'>): Insights {
  const names = a.techs.map((t) => t.name);
  const cats = new Set(a.techs.map((t) => t.category));
  const primary = a.techs.filter((t) => t.category !== 'Language' && t.category !== 'Tooling').slice(0, 3).map((t) => t.name);
  const langs = a.techs.filter((t) => t.category === 'Language').map((t) => t.name);
  const paras = readmeParagraphs(b.readme);
  const desc = b.meta.description.trim().replace(/\s*\.?$/, '.');
  const builtWith = primary.length ? ` built with ${listJoin(primary)}` : langs.length ? ` written in ${listJoin(langs.slice(0, 2))}` : '';
  const article = /^[aeiou]/i.test(a.repoType) ? 'an' : 'a';
  const lead = `${b.meta.fullName} is ${article} ${a.repoType.toLowerCase()}${builtWith}.`;
  const readmeLead = paras[0] ? firstSentences(paras[0], 2) : '';
  const summary = [lead, b.meta.description ? desc : '', readmeLead && !readmeLead.includes(b.meta.description.slice(0, 30)) ? readmeLead : '']
    .filter(Boolean)
    .join(' ')
    .slice(0, 600);

  const audience: Record<string, string> = {
    'Framework / library': 'Developers building their own applications on top of it.',
    'Frontend library': 'Frontend developers who want to reuse its components or utilities.',
    'Backend library': 'Backend developers integrating it into their services.',
    'Software library': 'Developers who import it into their own code.',
    'Command-line tool': 'Developers and power users who work in the terminal.',
    'Machine learning project': 'ML practitioners, students and researchers.',
    'Curated list / documentation': 'Anyone exploring the topic and looking for vetted resources.',
  };

  let features = readmeFeatures(b.readme);
  if (features.length < 3) {
    const SKIP = /install|licen|contribut|acknowledg|thank|troubleshoot|todo|faq|credit|support|contact|content|table|author|citation|cite|sponsor|star history|setup|requirement|prerequisite|getting started|readme|changelog|community|roadmap|note/i;
    const headingFeatures = readmeSections(b.readme)
      .map((x) => x.title.replace(/[:#]+$/, '').trim())
      .filter((t) => t.length > 3 && t.length < 60 && !SKIP.test(t) && t.toLowerCase() !== b.meta.name.toLowerCase())
      .map((t) => t.charAt(0).toUpperCase() + t.slice(1))
      .slice(0, 4);
    const layerPhrase: Partial<Record<LayerKind, (t: string) => string>> = {
      client: (t) => `Interactive interface${t ? ` built with ${t}` : ''}`,
      api: (t) => `API endpoints${t ? ` served by ${t}` : ''}`,
      data: (t) => `Persistent storage${t ? ` via ${t}` : ''}`,
      ml: (t) => `Model training and inference${t ? ` with ${t}` : ''}`,
      cli: () => 'Command-line entry points and scripts',
      external: (t) => `Integrations with ${t || 'external services'}`,
    };
    features = [
      ...features,
      ...headingFeatures,
      ...a.arch.nodes
        .filter((n) => layerPhrase[n.kind])
        .map((n) => layerPhrase[n.kind]!(listJoin(n.techs.filter((x) => !['Python', 'TypeScript', 'JavaScript'].includes(x)).slice(0, 2)))),
      ...(a.health.checks.find((c) => c.id === 'ci')?.ok ? ['Automated CI pipeline on every change'] : []),
      ...(a.health.checks.find((c) => c.id === 'tests')?.ok ? ['Automated test suite'] : []),
    ].slice(0, 6);
  }

  const flowNames = (k: string) => a.arch.nodes.find((n) => n.id === k)?.label;
  const VERB: Record<string, string> = {
    'HTTP requests': 'sends HTTP requests to',
    'calls into': 'calls into',
    invokes: 'invokes',
    'reads / writes': 'reads from and writes to',
    queries: 'queries',
    'runs inference': 'runs inference through',
    'uses models': 'loads and trains models in',
    'feeds data': 'feeds training data to',
    calls: 'calls out to',
    executes: 'executes',
  };
  const howItWorks = a.arch.edges
    .filter((e) => !['docs', 'tests', 'infra'].includes(e.from))
    .map((e) => {
      const from = a.arch.nodes.find((n) => n.id === e.from);
      const to = a.arch.nodes.find((n) => n.id === e.to);
      const where = from?.paths.filter((p) => p !== '(root)').slice(0, 2).map((p) => `${p}/`).join(', ');
      return `The ${flowNames(e.from)}${where ? ` (${where})` : ''} ${VERB[e.label] ?? e.label} the ${flowNames(e.to)}${to?.techs.length ? `, built on ${listJoin(to.techs.slice(0, 2))}` : ''}.`;
    })
    .slice(0, 5);

  const archNarrative =
    `The codebase splits into ${a.arch.nodes.length} areas: ${listJoin(a.arch.nodes.map((n) => n.label.toLowerCase()))}. ` +
    (a.modules[0] ? `The largest module is ${a.modules[0].path} with ${Math.round(a.modules[0].share * 100)}% of the files. ` : '') +
    (a.stats.testFiles ? `${a.stats.testFiles} test files guard behaviour.` : 'There is no dedicated test layer yet.');

  /* feature suggestions */
  const fs: Idea[] = [];
  const has = (n: string) => names.includes(n);
  const webApp = /web app|AI-powered/.test(a.repoType);
  if (webApp && !names.some((n) => /auth|Passport|NextAuth|Firebase|Supabase|JWT/i.test(n))) fs.push({ title: 'Add an authentication system', detail: 'Let users sign up and keep their own data, using OAuth (GitHub/Google) via a free provider.', tag: 'Core' });
  if (cats.has('Frontend') && !has('Tailwind CSS')) fs.push({ title: 'Include a dark mode', detail: 'Add a theme toggle backed by CSS variables and prefers-color-scheme.', tag: 'UX' });
  if (!a.health.checks.find((c) => c.id === 'tests')?.ok) fs.push({ title: 'Add a test suite', detail: `Cover the core modules with ${cats.has('Frontend') || langs.includes('TypeScript') || langs.includes('JavaScript') ? 'Vitest' : langs.includes('Python') ? 'pytest' : 'unit tests'} and run them on every push.`, tag: 'Quality' });
  if (!a.health.checks.find((c) => c.id === 'ci')?.ok) fs.push({ title: 'Set up CI/CD', detail: 'A GitHub Actions workflow that lints, tests and deploys on merge.', tag: 'DevOps' });
  if (!has('Docker') && (cats.has('Backend') || cats.has('Database'))) fs.push({ title: 'Containerise with Docker', detail: 'A Dockerfile and compose file make the stack one command to run.', tag: 'DevOps' });
  if (cats.has('Backend') && !names.some((n) => /GraphQL|tRPC/.test(n))) fs.push({ title: 'Publish OpenAPI docs', detail: 'Auto-generate interactive API docs so others can integrate quickly.', tag: 'Docs' });
  if (cats.has('AI/ML')) fs.push({ title: 'Ship an interactive demo', detail: 'Wrap the model in a Gradio or Streamlit app and host it free on Hugging Face Spaces.', tag: 'Demo' });
  if (a.repoType === 'Command-line tool') fs.push({ title: 'Add shell completions', detail: 'Generate bash/zsh/fish completions and a --json output mode.', tag: 'UX' });
  if (cats.has('Frontend')) fs.push({ title: 'Improve accessibility', detail: 'Audit with Lighthouse/axe and fix contrast, focus states and ARIA labels.', tag: 'UX' });
  if (b.readme.length < 1500) fs.push({ title: 'Improve documentation', detail: 'Add setup steps, screenshots, an architecture diagram and a FAQ to the README.', tag: 'Docs' });
  if (cats.has('Frontend') && !cats.has('Mobile')) fs.push({ title: 'Make it an installable PWA', detail: 'Add a web manifest and service worker for offline use and home-screen install.', tag: 'Platform' });
  fs.push({ title: 'Add usage analytics', detail: 'Privacy-friendly analytics (e.g. Umami, self-hosted) to learn which features matter.', tag: 'Growth' });

  /* unique ideas */
  const subject = b.meta.topics[0] || primary[0] || langs[0] || 'the project';
  const ui: Idea[] = [];
  if (cats.has('AI/ML')) ui.push({ title: 'Explainability lens', detail: 'Visualise why the model made each prediction (SHAP / attention maps) right in the UI.', tag: 'Hard' });
  ui.push({ title: `AI assistant for ${b.meta.name}`, detail: 'An in-app LLM helper that answers “how do I…?” using the project docs (retrieval-augmented).', tag: 'Medium' });
  if (cats.has('Frontend')) ui.push({ title: 'Real-time collaboration', detail: 'Multiplayer presence and live cursors using WebSockets or CRDTs (Yjs).', tag: 'Hard' });
  if (cats.has('Backend') || cats.has('Database')) ui.push({ title: 'Live metrics dashboard', detail: 'Stream request latency, errors and usage into a self-updating dashboard.', tag: 'Medium' });
  ui.push({ title: 'Plugin system', detail: `Let others extend ${b.meta.name} with small plugins loaded at runtime.`, tag: 'Hard' });
  ui.push({ title: `Gamified onboarding for ${subject}`, detail: 'Guided quests that teach new users the core features and award badges.', tag: 'Easy' });
  if (cats.has('Mobile')) ui.push({ title: 'Offline-first sync', detail: 'Local database with background sync and conflict resolution.', tag: 'Hard' });

  /* improvements */
  const imps: Improvement[] = a.health.checks
    .filter((c) => !c.ok)
    .sort((x, y) => y.weight - x.weight)
    .slice(0, 5)
    .map((c) => ({ title: c.fix, detail: c.tip, impact: c.weight >= 12 ? 'high' : c.weight >= 6 ? 'medium' : 'low' }));
  if (a.busFactor === 1 && b.contributorCount > 1) imps.push({ title: 'Reduce the bus factor', detail: 'One person wrote over half the commits. Document internals and pair on reviews to spread knowledge.', impact: 'medium' });
  const bigFiles = b.tree.filter((e) => e.type === 'blob' && CODE_EXT.test(e.path) && e.size > 120_000).slice(0, 3);
  if (bigFiles.length) imps.push({ title: 'Split very large source files', detail: `${bigFiles.map((f) => f.path.split('/').pop()).join(', ')} exceed 120 KB; break them into focused modules.`, impact: 'medium' });
  if (b.meta.stars > 50 && b.meta.openIssues > b.meta.stars * 0.15) imps.push({ title: 'Triage the issue backlog', detail: `${b.meta.openIssues} open issues relative to ${b.meta.stars} stars; label and close stale ones.`, impact: 'medium' });
  if (a.activity.label === 'Dormant') imps.push({ title: 'Revive maintenance', detail: 'No recent commits. Update dependencies and note the project status in the README.', impact: 'high' });
  if (!imps.length) imps.push({ title: 'Keep dependencies fresh', detail: 'Enable Dependabot or Renovate to receive automated upgrade PRs.', impact: 'low' });

  /* skills */
  const lvl = a.complexity.score >= 70 ? 'advanced' : a.complexity.score >= 40 ? 'intermediate' : 'basic';
  const skills: Skill[] = [
    ...langs.slice(0, 3).map((l, i) => ({ name: l, level: (i === 0 ? lvl : 'basic') as Skill['level'], why: `${i === 0 ? 'Primary' : 'Secondary'} language of the codebase.` })),
    ...a.techs
      .filter((t) => !['Language', 'Tooling'].includes(t.category))
      .slice(0, 6)
      .map((t) => ({ name: t.name, level: (t.category === 'DevOps' || t.category === 'Testing' ? 'basic' : lvl === 'advanced' ? 'intermediate' : 'basic') as Skill['level'], why: `${t.category} piece (${t.evidence}).` })),
    { name: 'Git & GitHub workflow', level: 'basic', why: 'Needed to clone, branch and open pull requests.' },
  ];
  if (cats.has('Backend')) skills.push({ name: 'REST / HTTP fundamentals', level: 'intermediate', why: 'The server exposes APIs over HTTP.' });
  if (cats.has('Database')) skills.push({ name: 'Data modelling & SQL', level: 'intermediate', why: 'Schemas and queries power persistence.' });
  if (cats.has('AI/ML')) skills.push({ name: 'Linear algebra & statistics', level: 'intermediate', why: 'Foundation for understanding the models.' });

  /* learning path */
  const docsFor = (n: string) => a.techs.find((t) => t.name === n)?.docs;
  const res = (list: string[]) => list.map((n) => ({ label: n, url: docsFor(n) ?? '' })).filter((r) => r.url);
  const lp: RoadmapPhase[] = [
    {
      phase: 'Start with core understanding',
      goal: 'Know what the project does and why it exists.',
      steps: [`Read ${b.readmePath ?? 'the README'} end to end`, 'Skim the folder structure and the architecture map above', `Brush up on ${listJoin(langs.slice(0, 2)) || 'the main language'} basics`],
      resources: res(langs.slice(0, 2)),
    },
    {
      phase: 'Run it locally',
      goal: 'Get a working copy on your machine.',
      steps: a.runCommands.slice(0, 5).map((c) => `Run \`${c}\``),
    },
    {
      phase: 'Trace the main flow',
      goal: 'Follow one request or feature from entry point to output.',
      steps: a.keyFiles.slice(1, 5).map((k) => `Open ${k.path}: ${k.reason.toLowerCase()}`),
      resources: res(primary),
    },
    {
      phase: 'Add new features',
      goal: 'Make a meaningful change of your own.',
      steps: [fs[0]?.title, fs[1]?.title, 'Write tests for what you add'].filter(Boolean) as string[],
    },
    {
      phase: 'Optimize performance',
      goal: 'Measure, then improve.',
      steps: [cats.has('Frontend') ? 'Profile with Lighthouse and the React/Vue devtools' : 'Profile hot paths and add benchmarks', 'Cache expensive work and reduce bundle or response size', 'Track results before and after'],
    },
    {
      phase: 'Deploy & share',
      goal: 'Ship it and tell the story.',
      steps: [cats.has('Frontend') ? 'Deploy free on Vercel, Netlify or GitHub Pages' : cats.has('Backend') ? 'Deploy free on Render, Fly.io or Railway free tiers' : 'Publish a release on GitHub', 'Record a 60-second demo GIF for the README', 'Write a short post about what you learned'],
    },
  ];

  /* final-year project suitability */
  const sweet = 1 - Math.abs(a.complexity.score - 55) / 55; // best around 55
  const breadth = clamp(a.arch.nodes.filter((n) => ['client', 'api', 'data', 'ml'].includes(n.kind)).length / 3);
  const fypScore = round(clamp(0.38 * clamp(sweet) + 0.28 * breadth + 0.14 * (cats.has('AI/ML') ? 1 : 0.5) + 0.1 * (a.health.score / 100) + 0.1 * (b.readme.length > 800 ? 1 : 0.4)) * 100);
  const verdict = fypScore >= 75 ? 'Excellent fit' : fypScore >= 55 ? 'Good fit with extensions' : fypScore >= 35 ? 'Possible as a base' : 'Not ideal';
  const rationale =
    a.complexity.score > 80
      ? 'The codebase is very large, so a whole-project rebuild is unrealistic; scope a focused extension or a subsystem instead.'
      : a.complexity.score < 25
        ? 'It is small, which makes it easy to understand but too light on its own; you would need to add significant features.'
        : `Complexity of ${a.complexity.score}/100 with ${a.arch.nodes.length} layers gives room to demonstrate design, implementation and evaluation.`;
  const fyp = {
    score: fypScore,
    verdict,
    rationale,
    extensions: [ui[0]?.title, fs[0]?.title, cats.has('AI/ML') ? 'Benchmark against a baseline and report metrics' : 'Add an evaluation chapter with user testing'].filter(Boolean) as string[],
  };

  const comparisons = b.similar.slice(0, 4).map((s) => ({ repo: s.fullName, difference: compareLine(b, s) }));

  return {
    summary,
    purpose: b.meta.description || readmeLead || `A ${a.repoType.toLowerCase()}.`,
    audience: audience[a.repoType] ?? (cats.has('Frontend') ? 'End users through a web interface, and developers who want to extend it.' : 'Developers working in this ecosystem.'),
    eli5: `Think of ${b.meta.name} as ${eli5Metaphor(a.repoType)}.`,
    keyFeatures: features,
    howItWorks,
    architectureNarrative: archNarrative,
    featureSuggestions: fs.slice(0, 6),
    uniqueIdeas: ui.slice(0, 5),
    improvements: imps.slice(0, 6),
    skills: dedupeBy(skills, (s) => s.name).slice(0, 10),
    learningPath: lp.filter((p) => p.steps.length),
    fyp,
    comparisons,
  };
}

function eli5Metaphor(type: string) {
  if (/Framework|library/i.test(type)) return 'a box of high-quality LEGO bricks other builders use to make their own creations';
  if (/Full-stack/.test(type)) return 'a restaurant: the dining room is the UI, the kitchen is the server and the pantry is the database';
  if (/Frontend/.test(type)) return 'the shop window and counter where people see and use the product';
  if (/Backend|API/.test(type)) return 'a kitchen that takes orders from apps and sends back exactly what was asked for';
  if (/Machine learning|AI/.test(type)) return 'a student that studied lots of examples and now makes educated guesses on new ones';
  if (/Command-line/.test(type)) return 'a Swiss-army knife you operate by typing short commands';
  if (/Mobile/.test(type)) return 'a pocket-sized tool that lives on your phone';
  if (/Curated/.test(type)) return 'a librarian’s hand-picked reading list';
  if (/Game/.test(type)) return 'a playground with rules, characters and a scoreboard';
  return 'a toolkit that solves one problem well';
}

export function compareLine(b: RepoBundle, s: { fullName: string; stars: number; pushedAt: string; language: string | null; description: string }) {
  const ratio = s.stars / Math.max(1, b.meta.stars);
  const pop = ratio > 1.5 ? `${ratio.toFixed(1)}× more stars` : ratio < 0.67 ? `${(1 / ratio).toFixed(1)}× fewer stars` : 'similar popularity';
  const d1 = daysSince(s.pushedAt) ?? 0;
  const d0 = daysSince(b.meta.pushedAt) ?? 0;
  const fresh = d1 + 30 < d0 ? 'more recently updated' : d0 + 30 < d1 ? 'less recently updated' : 'similar update cadence';
  const lang = s.language && s.language !== b.meta.language ? `, written in ${s.language}` : '';
  return `${pop}, ${fresh}${lang}.`;
}

const listJoin = (a: string[]) => (a.length <= 1 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);
function dedupeBy<T>(arr: T[], key: (t: T) => string) {
  const seen = new Set<string>();
  return arr.filter((x) => {
    const k = key(x).toLowerCase();
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/* ------------------------------------------------------------------- main */

export function analyze(b: RepoBundle): Analysis {
  const { techs, deps } = detectTechs(b);
  const arch = buildArchitecture(b, techs);
  const isMl = techs.some((t) => t.category === 'AI/ML');
  const modules = buildModules(b, isMl);
  const blobs = b.tree.filter((e) => e.type === 'blob');
  const depths = blobs.map((e) => e.path.split('/').length).sort((x, y) => x - y);
  const depth = depths.length ? depths[Math.floor(depths.length * 0.95)] : 1;
  const codeBytes = Object.values(b.languages).reduce((x, y) => x + y, 0);
  const cx = complexity(b, techs, arch.nodes, deps, depth, codeBytes);
  const h = health(b, techs);
  const act = activity(b);
  const bf = busFactor(b);
  const kf = keyFiles(b);
  const rc = runCommands(b);
  const repoType = detectRepoType(b, techs);
  const docScore = clamp(Math.log10(b.readme.length + 1) / 4.3) * 70 + (blobs.some((e) => /^docs?\//i.test(e.path)) ? 20 : 0) + (b.meta.homepage ? 10 : 0);
  const activityScore =
    b.meta.archived ? 5 : clamp(1 - (act.lastCommitDays ?? 365) / 365) * 60 + clamp(act.weekly.reduce((x, y) => x + y, 0) / 40) * 40;
  const dna = [
    { axis: 'Complexity', value: cx.score },
    { axis: 'Health', value: h.score },
    { axis: 'Activity', value: round(activityScore) },
    { axis: 'Popularity', value: round(clamp(Math.log10(b.meta.stars + 1) / 5) * 100) },
    { axis: 'Docs', value: round(Math.min(100, docScore)) },
    { axis: 'Community', value: round(clamp(Math.log10(b.contributorCount + 1) / 3) * 70 + clamp(Math.log10(b.meta.forks + 1) / 4.5) * 30) },
  ];
  const base = {
    version: ANALYSIS_VERSION,
    ref: { owner: b.meta.owner, name: b.meta.name },
    generatedAt: Date.now(),
    repoType,
    techs,
    arch,
    modules,
    complexity: cx,
    health: { score: h.score, checks: h.checks },
    activity: act,
    busFactor: bf,
    dna,
    keyFiles: kf,
    stats: { files: blobs.length, dirs: b.tree.length - blobs.length, codeBytes, depth, deps, testFiles: h.testFiles },
    runCommands: rc,
  };
  return { ...base, insights: heuristicInsights(b, base), aiProvider: null, aiError: null };
}

/* -------------------------------------------------------- AI context digest */

/** Compact, size-bounded digest of the repo that is sent to the LLM. */
export function buildDigest(b: RepoBundle, a: Analysis, maxChars = 11_000): string {
  const dirs = new Map<string, number>();
  for (const e of b.tree) {
    if (e.type !== 'blob') continue;
    const segs = e.path.split('/');
    const k = segs.length > 2 ? segs.slice(0, 2).join('/') + '/' : segs.length === 2 ? segs[0] + '/' : e.path;
    dirs.set(k, (dirs.get(k) ?? 0) + 1);
  }
  const treeLines = [...dirs.entries()]
    .sort((x, y) => y[1] - x[1])
    .slice(0, 70)
    .map(([k, v]) => (k.endsWith('/') ? `${k} (${v} files)` : k))
    .sort();
  const readme = readmeToText(b.readme).replace(/\n{3,}/g, '\n\n').replace(/[ \t]+/g, ' ').trim();
  const manifestSnips = Object.entries(b.manifests)
    .slice(0, 3)
    .map(([p, body]) => {
      if (p.endsWith('package.json')) {
        const j = safeJson(body);
        if (j) return `${p}: deps=${Object.keys((j.dependencies as object) || {}).slice(0, 40).join(', ')}; devDeps=${Object.keys((j.devDependencies as object) || {}).slice(0, 25).join(', ')}; scripts=${Object.keys((j.scripts as object) || {}).slice(0, 12).join(', ')}`;
      }
      return `${p}:\n${body.slice(0, 700)}`;
    })
    .join('\n');
  const parts = [
    `REPO: ${b.meta.fullName}`,
    `DESCRIPTION: ${b.meta.description || '(none)'}`,
    `TOPICS: ${b.meta.topics.join(', ') || '(none)'}`,
    `STATS: ${b.meta.stars} stars, ${b.meta.forks} forks, ${b.contributorCount}${b.contributorCountIsLowerBound ? '+' : ''} contributors, ${b.meta.openIssues} open issues, license ${b.meta.license ?? 'none'}, created ${b.meta.createdAt?.slice(0, 10)}, last push ${b.meta.pushedAt?.slice(0, 10)}${b.meta.archived ? ', ARCHIVED' : ''}`,
    `LANGUAGES: ${Object.entries(b.languages).slice(0, 6).map(([k, v]) => `${k} ${fmtBytes(v)}`).join(', ')}`,
    `DETECTED TYPE: ${a.repoType}`,
    `DETECTED TECH: ${a.techs.map((t) => `${t.name} [${t.category}]`).join(', ')}`,
    `ARCHITECTURE LAYERS: ${a.arch.nodes.map((n) => `${n.label} (${n.fileCount} files: ${n.paths.slice(0, 3).join(', ')})`).join('; ')}`,
    `COMPLEXITY: ${a.complexity.score}/100 (${a.complexity.level}); HEALTH ${a.health.score}/100; missing: ${a.health.checks.filter((c) => !c.ok).map((c) => c.label).join(', ') || 'nothing'}`,
    `ACTIVITY: ${a.activity.label}, last commit ${a.activity.lastCommitDays ?? '?'} days ago, bus factor ${a.busFactor}`,
    `RECENT COMMITS: ${b.commits.slice(0, 6).map((c) => c.message).join(' | ')}`,
    `SIMILAR REPOS: ${b.similar.map((s) => `${s.fullName} (${s.stars}★, ${s.language ?? '?'}): ${s.description.slice(0, 90)}`).join(' || ')}`,
    `MANIFESTS:\n${manifestSnips}`,
    `FILE TREE (top folders):\n${treeLines.join('\n')}`,
  ];
  let head = parts.join('\n');
  const room = Math.max(1200, maxChars - head.length);
  head += `\nREADME (excerpt):\n${readme.slice(0, room)}`;
  return head.slice(0, maxChars + 2000);
}
