/**
 * Builds src/demo/snapshots.json (offline preview data) from captured fixtures.
 * README and manifests are fetched live from raw.githubusercontent.com.
 *   npm run snapshots
 */
import fs from 'node:fs';
import path from 'node:path';
import { fixtureToBundle, manifestPaths, type Fixture } from './fixture';
import { toReport } from '../src/lib/pipeline';

const dir = path.resolve('tests/fixtures');
const out = [];
for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.json'))) {
  const f: Fixture = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
  const [full, , , , , , , branch] = f.meta;
  const raw = async (p: string) => {
    const r = await fetch(`https://raw.githubusercontent.com/${full}/${branch}/${p}`);
    return r.ok ? r.text() : '';
  };
  const readmePath = f.tree.split('\n').map((l) => l.slice(0, l.lastIndexOf('|'))).find((p) => /^readme(\.md)?$/i.test(p));
  const readme = readmePath ? await raw(readmePath) : '';
  const manifests: Record<string, string> = {};
  for (const p of manifestPaths(f)) manifests[p] = await raw(p);
  const r = toReport(fixtureToBundle(f, readme, manifests));
  r.source = 'demo';
  r.readme = r.readme.slice(0, 12000);
  out.push(r);
  console.log(`${full}: ${r.analysis.repoType}, complexity ${r.analysis.complexity.score}, health ${r.analysis.health.score}, techs ${r.analysis.techs.map((t) => t.name).join(', ')}`);
}
fs.writeFileSync('src/demo/snapshots.json', JSON.stringify(out));
console.log(`wrote ${out.length} snapshots`);
