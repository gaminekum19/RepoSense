import type { Report } from './types';

export function toMarkdown(r: Report): string {
  const a = r.analysis;
  const i = a.insights;
  const L: string[] = [];
  L.push(`# RepoSense report: ${r.meta.fullName}`, '');
  L.push(`> ${r.meta.description || 'No description'}`, '');
  L.push(`Generated ${new Date(a.generatedAt).toLocaleString()} · Insights by ${a.aiProvider ?? 'RepoSense heuristic engine'} · https://github.com/${r.meta.fullName}`, '');
  L.push('## At a glance', '');
  L.push(`| Metric | Value |`, `| --- | --- |`);
  L.push(`| Type | ${a.repoType} |`, `| Stars / forks | ${r.meta.stars} / ${r.meta.forks} |`, `| Contributors | ${r.contributorCount}${r.contributorCountIsLowerBound ? '+' : ''} |`);
  L.push(`| Complexity | ${a.complexity.score}/100 (${a.complexity.level}) |`, `| Health | ${a.health.score}/100 |`, `| Activity | ${a.activity.label} |`, `| Final-year project fit | ${i.fyp.score}/100 (${i.fyp.verdict}) |`, '');
  L.push('## Summary', '', i.summary, '', `**Purpose:** ${i.purpose}`, '', `**Audience:** ${i.audience}`, '', `**In plain words:** ${i.eli5}`, '');
  L.push('## Key features', '', ...i.keyFeatures.map((f) => `- ${f}`), '');
  L.push('## Tech stack', '', ...a.techs.map((t) => `- **${t.name}** (${t.category}): ${t.evidence}`), '');
  L.push('## Architecture', '', i.architectureNarrative, '', ...a.arch.nodes.map((n) => `- **${n.label}** (${n.fileCount} files) ${n.paths.slice(0, 3).map((p) => '`' + p + '`').join(', ')}`), '');
  if (i.howItWorks.length) L.push('### How it works', '', ...i.howItWorks.map((s, n) => `${n + 1}. ${s}`), '');
  L.push('## Complexity breakdown', '', ...a.complexity.factors.map((f) => `- ${f.label}: ${f.value} (${f.points}/${f.max})`), '');
  L.push('## Health checklist', '', ...a.health.checks.map((c) => `- [${c.ok ? 'x' : ' '}] ${c.label}`), '');
  L.push('## Improvement opportunities', '', ...i.improvements.map((x) => `- **${x.title}** (${x.impact}): ${x.detail}`), '');
  L.push('## Feature suggestions', '', ...i.featureSuggestions.map((x) => `- **${x.title}**: ${x.detail}`), '');
  L.push('## Unique ideas', '', ...i.uniqueIdeas.map((x) => `- **${x.title}** (${x.tag ?? ''}): ${x.detail}`), '');
  L.push('## Skills required', '', ...i.skills.map((s) => `- ${s.name} (${s.level}): ${s.why}`), '');
  L.push('## Learning path', '');
  i.learningPath.forEach((p, n) => {
    L.push(`### ${n + 1}. ${p.phase}`, '', p.goal, '', ...p.steps.map((s) => `- ${s}`), '');
  });
  L.push('## Final-year project suitability', '', `**${i.fyp.score}/100 · ${i.fyp.verdict}.** ${i.fyp.rationale}`, '', ...i.fyp.extensions.map((e) => `- ${e}`), '');
  if (r.similar.length) {
    L.push('## Similar repositories', '', '| Repository | Stars | Language | Difference |', '| --- | --- | --- | --- |');
    for (const s of r.similar) {
      const d = i.comparisons.find((c) => c.repo.toLowerCase() === s.fullName.toLowerCase())?.difference ?? '';
      L.push(`| [${s.fullName}](${s.htmlUrl}) | ${s.stars} | ${s.language ?? '-'} | ${d.replace(/\|/g, '/')} |`);
    }
    L.push('');
  }
  L.push('## Run it locally', '', '```bash', ...a.runCommands, '```', '');
  return L.join('\n');
}
