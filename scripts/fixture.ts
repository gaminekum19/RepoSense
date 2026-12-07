import { MANIFEST_FILES } from '../src/lib/techdb';
import type { RepoBundle } from '../src/lib/types';

/** Compact fixture format captured from the GitHub API (see tests/fixtures). */
export interface Fixture {
  meta: [string, string, string, number, number, number, number, string, string | null, string[], string, string, number, boolean, string, string, string | null];
  lang: Record<string, number>;
  cc: number;
  lb: boolean;
  contrib: [string, number][];
  tree: string;
  cdates: string;
  cmsg: [string, string][];
  sim: [string, string, number, number, string | null, string, number, string | null, string][];
}

export function fixtureToBundle(f: Fixture, readme: string, manifests: Record<string, string>): RepoBundle {
  const [fullName, description, homepage, stars, forks, watchers, openIssues, defaultBranch, license, topics, createdAt, pushedAt, sizeKb, archived, ownerAvatar, ownerType, language] = f.meta;
  const [owner, name] = fullName.split('/');
  const blobs = f.tree.split('\n').map((l) => {
    const i = l.lastIndexOf('|');
    return { path: l.slice(0, i), type: 'blob' as const, size: Number(l.slice(i + 1)) };
  });
  const dirs = new Set<string>();
  for (const b of blobs) {
    const segs = b.path.split('/');
    for (let i = 1; i < segs.length; i++) dirs.add(segs.slice(0, i).join('/'));
  }
  const dates = f.cdates.split(',');
  return {
    fetchedAt: Date.now(),
    source: 'demo',
    meta: { fullName, owner, name, description, htmlUrl: `https://github.com/${fullName}`, homepage, stars, forks, watchers, openIssues, defaultBranch, license, topics, createdAt, updatedAt: pushedAt, pushedAt, sizeKb, archived, isFork: false, ownerAvatar, ownerType, language },
    languages: f.lang,
    contributorCount: f.cc,
    contributorCountIsLowerBound: f.lb,
    contributors: f.contrib.map(([login, contributions]) => ({ login, contributions, avatar: '' })),
    tree: [...[...dirs].map((p) => ({ path: p, type: 'tree' as const, size: 0 })), ...blobs],
    treeTruncated: false,
    readme,
    readmePath: blobs.find((b) => /^readme(\.md)?$/i.test(b.path))?.path ?? null,
    manifests,
    commits: dates.map((d, i) => ({ date: `${d}T12:00:00Z`, message: f.cmsg[i]?.[0] ?? '', author: f.cmsg[i]?.[1] ?? '' })),
    similar: f.sim.map(([fn, desc, st, fo, lang, pushed, oi, lic, av]) => ({ fullName: fn, description: desc, stars: st, forks: fo, language: lang, pushedAt: `${pushed}T00:00:00Z`, openIssues: oi, license: lic, topics: [], htmlUrl: `https://github.com/${fn}`, ownerAvatar: av })),
  };
}

export function manifestPaths(f: Fixture): string[] {
  const paths = f.tree.split('\n').map((l) => l.slice(0, l.lastIndexOf('|')));
  const out: string[] = [];
  for (const re of MANIFEST_FILES) for (const p of paths) if (re.test(p) && !out.includes(p) && out.length < 8) out.push(p);
  return out;
}
