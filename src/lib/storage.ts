import type { Report } from './types';

const CACHE = 'rs.cache.v3';
const SAVED = 'rs.saved.v1';
const PROGRESS = 'rs.progress.v1';
const CACHE_TTL = 60 * 60 * 1000;

function read<T>(k: string, d: T): T {
  try {
    const v = localStorage.getItem(k);
    return v ? (JSON.parse(v) as T) : d;
  } catch {
    return d;
  }
}
function write(k: string, v: unknown) {
  try {
    localStorage.setItem(k, JSON.stringify(v));
    return true;
  } catch {
    return false;
  }
}

type CacheMap = Record<string, { at: number; report: Report }>;

export function getCached(key: string, maxAge = CACHE_TTL): Report | null {
  const c = read<CacheMap>(CACHE, {});
  const hit = c[key];
  return hit && Date.now() - hit.at < maxAge ? hit.report : null;
}

export function putCached(report: Report) {
  const c = read<CacheMap>(CACHE, {});
  c[report.key] = { at: Date.now(), report };
  const keys = Object.keys(c).sort((a, b) => c[b].at - c[a].at);
  for (const k of keys.slice(6)) delete c[k];
  // shrink until it fits in localStorage
  while (!write(CACHE, c) && Object.keys(c).length > 1) {
    const oldest = Object.keys(c).sort((a, b) => c[a].at - c[b].at)[0];
    delete c[oldest];
  }
}

export interface SavedRepo {
  key: string;
  fullName: string;
  description: string;
  stars: number;
  language: string | null;
  complexity: number;
  level: string;
  health: number;
  savedAt: number;
  avatar: string;
  report: Report;
}

export const getSaved = () => read<SavedRepo[]>(SAVED, []);
export function isSaved(key: string) {
  return getSaved().some((s) => s.key === key);
}
export function toggleSaved(r: Report): boolean {
  const list = getSaved();
  const i = list.findIndex((s) => s.key === r.key);
  if (i >= 0) {
    list.splice(i, 1);
    write(SAVED, list);
    return false;
  }
  const slim: Report = { ...r, paths: r.paths.slice(0, 1500), readme: r.readme.slice(0, 8000) };
  list.unshift({
    key: r.key,
    fullName: r.meta.fullName,
    description: r.meta.description,
    stars: r.meta.stars,
    language: r.meta.language,
    complexity: r.analysis.complexity.score,
    level: r.analysis.complexity.level,
    health: r.analysis.health.score,
    savedAt: Date.now(),
    avatar: r.meta.ownerAvatar,
    report: slim,
  });
  while (!write(SAVED, list) && list.length > 1) list.pop();
  return true;
}
export function removeSaved(key: string) {
  write(SAVED, getSaved().filter((s) => s.key !== key));
}

export function getProgress(key: string): Record<string, boolean> {
  return read<Record<string, Record<string, boolean>>>(PROGRESS, {})[key] ?? {};
}
export function setProgress(key: string, p: Record<string, boolean>) {
  const all = read<Record<string, Record<string, boolean>>>(PROGRESS, {});
  all[key] = p;
  write(PROGRESS, all);
}

const PREFS = 'rs.prefs.v1';
export const getPrefs = () => read<{ overclock?: boolean }>(PREFS, {});
export const setPrefs = (p: { overclock?: boolean }) => write(PREFS, { ...getPrefs(), ...p });
