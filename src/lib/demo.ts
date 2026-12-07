import type { Report } from './types';

let cache: Report[] | null = null;

/** Offline preview data (only loaded by the single-file demo build). */
export async function loadDemo(): Promise<Report[]> {
  if (!cache) {
    const mod = await import('../demo/snapshots.json');
    cache = (mod.default as unknown as Report[]) ?? [];
  }
  return cache;
}

export async function demoReport(key: string): Promise<Report | null> {
  const all = await loadDemo();
  return all.find((r) => r.key === key) ?? null;
}
