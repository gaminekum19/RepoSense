// Browser-side snapshot tool: builds a Report for the offline demo build.
// Usage (in a page on api.github.com): await window.__reposenseSnapshot('owner/name')
import { fetchRepoBundle, parseRepoInput, setProxyMode } from '../src/lib/github';
import { toReport } from '../src/lib/pipeline';

(window as unknown as Record<string, unknown>).__reposenseSnapshot = async (input: string, maxPaths = 400) => {
  setProxyMode(false);
  const b = await fetchRepoBundle(parseRepoInput(input));
  const r = toReport(b);
  r.source = 'demo';
  r.paths = r.paths.slice(0, maxPaths);
  r.readme = r.readme.slice(0, 6000);
  r.digest = '';
  r.commits = r.commits.slice(0, 12);
  r.contributors = r.contributors.slice(0, 6);
  return JSON.stringify(r);
};
