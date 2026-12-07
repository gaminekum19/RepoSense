// Bundles each tests/*.test.ts with Vite (so app imports resolve), then runs node:test.
import { execSync } from 'node:child_process';
import fs from 'node:fs';
const files = fs.readdirSync('tests').filter((f) => f.endsWith('.test.ts'));
for (const f of files) execSync(`npx vite build -c scripts/node.config.ts --logLevel error`, { stdio: 'inherit', env: { ...process.env, ENTRY: `tests/${f}` } });
execSync(`node --test ${files.map((f) => `scripts/.out/${f.replace('.ts', '.mjs')}`).join(' ')}`, { stdio: 'inherit' });
