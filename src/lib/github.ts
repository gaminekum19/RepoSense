import { MANIFEST_FILES } from './techdb';
import type { CommitInfo, Contributor, RepoBundle, RepoMeta, RepoRef, SimilarRepo, TreeEntry } from './types';

export class RepoError extends Error {
  constructor(
    message: string,
    public code: 'invalid' | 'not_found' | 'rate_limited' | 'network' | 'empty' | 'unknown',
    public hint?: string,
  ) {
    super(message);
  }
}

const OWNER_RE = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;
const NAME_RE = /^[A-Za-z0-9._-]{1,100}$/;

/** Accepts https URLs, git@ URLs, github.com/x/y, or bare owner/name. */
export function parseRepoInput(input: string): RepoRef {
  let s = input.trim();
  if (!s) throw new RepoError('Paste a GitHub repository URL to begin.', 'invalid');
  s = s.replace(/^git@github\.com:/i, 'github.com/');
  s = s.replace(/^(https?:\/\/)?(www\.)?/i, '');
  s = s.replace(/[?#].*$/, '');
  let parts: string[];
  if (/^github\.com\//i.test(s)) parts = s.slice('github.com/'.length).split('/');
  else if (/^[^/\s]+\/[^/\s]+\/?$/.test(s)) parts = s.split('/');
  else throw new RepoError('That does not look like a GitHub repository URL.', 'invalid', 'Try something like https://github.com/vercel/next.js');
  const owner = parts[0];
  const name = (parts[1] || '').replace(/\.git$/i, '');
  if (!OWNER_RE.test(owner) || !NAME_RE.test(name) || name === '.' || name === '..') {
    throw new RepoError('That does not look like a GitHub repository URL.', 'invalid', 'Try something like https://github.com/vercel/next.js');
  }
  return { owner, name };
}

export const refKey = (r: RepoRef) => `${r.owner}/${r.name}`.toLowerCase();

let proxyAvailable: boolean | null = null;

/** Force direct GitHub access (tests, snapshot tooling) or re-enable proxy detection. */
export function setProxyMode(useProxy: boolean | null) {
  proxyAvailable = useProxy;
}

interface ApiResult<T> {
  data: T;
  link: string | null;
  status: number;
}

async function apiGet<T>(path: string, signal?: AbortSignal): Promise<ApiResult<T>> {
  // 1) server proxy (adds GITHUB_TOKEN, CDN-cached). 2) direct to GitHub (60 req/h per visitor IP).
  if (proxyAvailable !== false) {
    try {
      const res = await fetch(`/api/github?path=${encodeURIComponent(path)}`, { signal });
      const ct = res.headers.get('content-type') || '';
      if (ct.includes('application/json')) {
        proxyAvailable = true;
        const body = await res.json();
        return { data: body as T, link: res.headers.get('x-gh-link'), status: res.status };
      }
      proxyAvailable = false; // got HTML (static host without functions)
    } catch (e) {
      if ((e as Error).name === 'AbortError') throw e;
      proxyAvailable = false;
    }
  }
  const res = await fetch(`https://api.github.com/${path}`, {
    signal,
    headers: { Accept: 'application/vnd.github+json' },
  });
  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    /* empty */
  }
  return { data: data as T, link: res.headers.get('link'), status: res.status };
}

function assertOk(r: ApiResult<unknown>, what: string) {
  if (r.status >= 200 && r.status < 300) return;
  const msg = (r.data as { message?: string } | null)?.message || '';
  if (r.status === 404) throw new RepoError('Repository not found. It may be private, renamed, or misspelled.', 'not_found');
  if (r.status === 403 || r.status === 429) {
    if (/rate limit/i.test(msg) || r.status === 429)
      throw new RepoError(
        'GitHub rate limit reached.',
        'rate_limited',
        'Anonymous GitHub access allows 60 requests per hour. Wait a bit, or the site owner can add a GITHUB_TOKEN to raise it to 5,000.',
      );
  }
  if (r.status === 409) throw new RepoError('This repository is empty.', 'empty');
  throw new RepoError(`GitHub request failed while fetching ${what} (${r.status}). ${msg}`.trim(), 'unknown');
}

async function rawGet(ref: RepoRef, branch: string, path: string, signal?: AbortSignal): Promise<string | null> {
  const url = `https://raw.githubusercontent.com/${ref.owner}/${ref.name}/${encodeURIComponent(branch)}/${path
    .split('/')
    .map(encodeURIComponent)
    .join('/')}`;
  try {
    const res = await fetch(url, { signal });
    if (!res.ok) return null;
    const txt = await res.text();
    return txt.slice(0, 200_000);
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    return null;
  }
}

function lastPageFromLink(link: string | null): number | null {
  if (!link) return null;
  const m = link.match(/[?&]page=(\d+)[^>]*>;\s*rel="last"/);
  return m ? Number(m[1]) : null;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
function toMeta(r: any): RepoMeta {
  return {
    fullName: r.full_name,
    owner: r.owner?.login ?? '',
    name: r.name,
    description: r.description ?? '',
    htmlUrl: r.html_url,
    homepage: r.homepage ?? '',
    stars: r.stargazers_count ?? 0,
    forks: r.forks_count ?? 0,
    watchers: r.subscribers_count ?? r.watchers_count ?? 0,
    openIssues: r.open_issues_count ?? 0,
    defaultBranch: r.default_branch ?? 'main',
    license: r.license?.spdx_id && r.license.spdx_id !== 'NOASSERTION' ? r.license.spdx_id : r.license?.name ?? null,
    topics: r.topics ?? [],
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    pushedAt: r.pushed_at,
    sizeKb: r.size ?? 0,
    archived: !!r.archived,
    isFork: !!r.fork,
    ownerAvatar: r.owner?.avatar_url ?? '',
    ownerType: r.owner?.type ?? 'User',
    language: r.language ?? null,
  };
}

function toSimilar(r: any): SimilarRepo {
  return {
    fullName: r.full_name,
    description: r.description ?? '',
    stars: r.stargazers_count ?? 0,
    forks: r.forks_count ?? 0,
    language: r.language ?? null,
    pushedAt: r.pushed_at,
    openIssues: r.open_issues_count ?? 0,
    license: r.license?.spdx_id ?? null,
    topics: r.topics ?? [],
    htmlUrl: r.html_url,
    ownerAvatar: r.owner?.avatar_url ?? '',
  };
}

const STOP = new Set(
  'a an the and or for of to in on with your you is are be by from this that it as at into via using based simple simplest fast fastest modern open source tool tools library framework app application project repository repo code official new best easy small medium large built make'.split(' '),
);

export function similarQuery(meta: RepoMeta): string {
  const topics = meta.topics.filter((t) => !['hacktoberfest', 'awesome', 'github'].includes(t)).slice(0, 2);
  let q: string;
  if (topics.length) q = topics.map((t) => `topic:${t}`).join(' ');
  else {
    const words = (meta.description || meta.name)
      .toLowerCase()
      .replace(/[^a-z0-9 ]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length > 2 && !STOP.has(w))
      .slice(0, 3);
    q = words.length ? words.join(' ') : meta.name;
  }
  if (meta.language) q += ` language:"${meta.language}"`;
  return `${q} stars:>20 fork:false`;
}

export type Progress = (stage: string, detail?: string, data?: { paths?: string[] }) => void;

export async function fetchRepoBundle(ref: RepoRef, onProgress: Progress = () => {}, signal?: AbortSignal): Promise<RepoBundle> {
  const base = `repos/${ref.owner}/${ref.name}`;
  onProgress('meta', `Handshaking with github.com/${ref.owner}/${ref.name}`);
  const repoRes = await apiGet<any>(base, signal);
  assertOk(repoRes, 'repository');
  const meta = toMeta(repoRes.data);
  const actual: RepoRef = { owner: meta.owner, name: meta.name };
  const abase = `repos/${actual.owner}/${actual.name}`;

  onProgress('tree', 'Mapping file tree, languages and contributors');
  const [langRes, contribRes, treeRes, commitsRes] = await Promise.all([
    apiGet<Record<string, number>>(`${abase}/languages`, signal),
    apiGet<any[]>(`${abase}/contributors?per_page=30`, signal),
    apiGet<any>(`${abase}/git/trees/${encodeURIComponent(meta.defaultBranch)}?recursive=1`, signal),
    apiGet<any[]>(`${abase}/commits?per_page=60`, signal),
  ]);
  if (treeRes.status === 409 || (treeRes.status === 404 && meta.sizeKb === 0)) {
    throw new RepoError('This repository is empty, so there is nothing to analyze yet.', 'empty');
  }
  assertOk(treeRes, 'file tree');

  const tree: TreeEntry[] = ((treeRes.data?.tree as any[]) || [])
    .filter((e) => e.type === 'blob' || e.type === 'tree')
    .slice(0, 60_000)
    .map((e) => ({ path: e.path as string, type: e.type, size: e.size ?? 0 }));
  onProgress('tree', `${tree.length.toLocaleString()} paths indexed`, { paths: tree.filter((e) => e.type === 'blob').map((e) => e.path) });

  const languages = langRes.status === 200 && langRes.data ? langRes.data : {};
  let contributors: Contributor[] = [];
  let contributorCount = 0;
  let lowerBound = false;
  if (contribRes.status === 200 && Array.isArray(contribRes.data)) {
    contributors = contribRes.data.map((c) => ({ login: c.login ?? 'anonymous', contributions: c.contributions ?? 0, avatar: c.avatar_url ?? '' }));
    const last = lastPageFromLink(contribRes.link);
    contributorCount = last ? (last - 1) * 30 + 1 : contributors.length;
    lowerBound = !!last;
  } else if (contribRes.status === 403) {
    // GitHub refuses the list for huge histories; treat as "many".
    contributorCount = 500;
    lowerBound = true;
  }

  const commits: CommitInfo[] =
    commitsRes.status === 200 && Array.isArray(commitsRes.data)
      ? commitsRes.data.map((c) => ({
          date: c.commit?.author?.date ?? c.commit?.committer?.date ?? '',
          message: String(c.commit?.message ?? '').split('\n')[0].slice(0, 140),
          author: c.author?.login ?? c.commit?.author?.name ?? 'unknown',
        }))
      : [];

  // README + manifests via raw.githubusercontent.com (does not count against API rate limit)
  onProgress('files', 'Decrypting README and dependency manifests');
  const blobs = tree.filter((e) => e.type === 'blob');
  const readmeEntry =
    blobs.find((e) => /^readme(\.(md|markdown|rst|txt))?$/i.test(e.path)) ||
    blobs.find((e) => /^(docs|\.github)\/readme\.md$/i.test(e.path));
  const manifestPaths: string[] = [];
  for (const re of MANIFEST_FILES) {
    for (const e of blobs) {
      if (re.test(e.path) && !manifestPaths.includes(e.path) && e.size < 400_000) manifestPaths.push(e.path);
      if (manifestPaths.length >= 8) break;
    }
  }
  const [readme, ...manifestBodies] = await Promise.all([
    readmeEntry ? rawGet(actual, meta.defaultBranch, readmeEntry.path, signal) : Promise.resolve(null),
    ...manifestPaths.map((p) => rawGet(actual, meta.defaultBranch, p, signal)),
  ]);
  const manifests: Record<string, string> = {};
  manifestPaths.forEach((p, i) => {
    const body = manifestBodies[i];
    if (body) manifests[p] = body.slice(0, 60_000);
  });

  onProgress('similar', 'Triangulating similar repositories');
  let similar: SimilarRepo[] = [];
  try {
    const q = similarQuery(meta);
    const s = await apiGet<any>(`search/repositories?q=${encodeURIComponent(q)}&sort=stars&order=desc&per_page=8`, signal);
    if (s.status === 200 && Array.isArray(s.data?.items)) {
      similar = s.data.items
        .filter((r: any) => r.full_name.toLowerCase() !== meta.fullName.toLowerCase())
        .slice(0, 5)
        .map(toSimilar);
    }
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
  }

  return {
    fetchedAt: Date.now(),
    source: proxyAvailable ? 'proxy' : 'direct',
    meta,
    languages,
    contributorCount,
    contributorCountIsLowerBound: lowerBound,
    contributors,
    tree,
    treeTruncated: !!treeRes.data?.truncated,
    readme: readme ?? '',
    readmePath: readmeEntry?.path ?? null,
    manifests,
    commits,
    similar,
  };
}
