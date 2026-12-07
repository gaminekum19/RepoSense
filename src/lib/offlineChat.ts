import { readmeSections, readmeToText } from './analyzer';

/** README markdown made safe for the chat renderer: keeps code fences and lists, drops HTML and images. */
const cleanMd = (md: string) =>
  md
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<[^>]+>/g, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/^\s*\d+[.)]\s+/gm, '- ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
import type { Report } from './types';

/** Rule-based answers used when no AI provider is configured or the AI call fails. */
export function offlineAnswer(r: Report, q: string): string {
  const a = r.analysis;
  const i = a.insights;
  const s = q.toLowerCase();
  const has = (...w: string[]) => w.some((x) => s.includes(x));

  if (has('run', 'install', 'setup', 'set up', 'start', 'local')) {
    const sec = readmeSections(r.readme).find((x) => /install|getting started|setup|quick ?start|usage|run/i.test(x.title));
    return [
      `**Run ${r.meta.name} locally**`,
      '```bash\n' + a.runCommands.join('\n') + '\n```',
      sec ? `The README's “${sec.title}” section adds:\n\n${cleanMd(sec.body).slice(0, 900)}` : '',
    ]
      .filter(Boolean)
      .join('\n\n');
  }
  if (has('stack', 'tech', 'framework', 'language', 'built with', 'library', 'libraries')) {
    const by = new Map<string, string[]>();
    for (const t of a.techs) by.set(t.category, [...(by.get(t.category) ?? []), t.name]);
    return `**Tech stack**\n\n${[...by.entries()].map(([c, n]) => `- **${c}:** ${n.join(', ')}`).join('\n')}`;
  }
  if (has('architecture', 'structure', 'organized', 'organised', 'layer', 'folder', 'flow', 'how does it work', 'how it works')) {
    return `${i.architectureNarrative}\n\n${a.arch.nodes.map((n) => `- **${n.label}** (${n.fileCount} files): ${n.paths.slice(0, 3).map((p) => '`' + p + '`').join(', ') || n.techs.join(', ')}`).join('\n')}${i.howItWorks.length ? `\n\n**Flow**\n${i.howItWorks.map((x) => `1. ${x}`).join('\n')}` : ''}`;
  }
  if (has('complex', 'difficult', 'hard', 'beginner', 'level')) {
    return `Complexity is **${a.complexity.score}/100 (${a.complexity.level})**. ${a.complexity.blurb}\n\n${a.complexity.factors.map((f) => `- ${f.label}: ${f.value} → ${f.points}/${f.max}`).join('\n')}`;
  }
  if (has('final year', 'fyp', 'college project', 'university', 'capstone', 'thesis')) {
    return `**Final-year project fit: ${i.fyp.score}/100 (${i.fyp.verdict})**\n\n${i.fyp.rationale}\n\nTo make it stronger:\n${i.fyp.extensions.map((e) => `- ${e}`).join('\n')}`;
  }
  if (has('improve', 'better', 'weakness', 'issue', 'problem', 'missing')) {
    return `**Top improvements**\n\n${i.improvements.map((x) => `- **${x.title}** (${x.impact} impact): ${x.detail}`).join('\n')}`;
  }
  if (has('feature', 'idea', 'add', 'extend', 'unique')) {
    return `**Feature ideas**\n\n${[...i.featureSuggestions, ...i.uniqueIdeas].slice(0, 7).map((x) => `- **${x.title}**: ${x.detail}`).join('\n')}`;
  }
  if (has('learn', 'roadmap', 'study', 'skill', 'prerequisite')) {
    return `**Learning path**\n\n${i.learningPath.map((p, n) => `${n + 1}. **${p.phase}**: ${p.goal}`).join('\n')}\n\n**Skills:** ${i.skills.map((k) => `${k.name} (${k.level})`).join(', ')}`;
  }
  if (has('contribut', 'pull request', 'pr ')) {
    const cf = r.paths.find((p) => /contributing\.md$/i.test(p));
    return `${cf ? `Start with \`${cf}\`. ` : ''}Fork the repo, run it locally, then pick an issue labelled *good first issue*: https://github.com/${r.meta.fullName}/issues?q=is%3Aopen+label%3A%22good+first+issue%22\n\nFiles to read first:\n${a.keyFiles.map((k) => `- \`${k.path}\`: ${k.reason}`).join('\n')}`;
  }
  if (has('similar', 'alternative', 'compare', 'competitor')) {
    return r.similar.length ? `**Similar repositories**\n\n${i.comparisons.map((c) => `- **${c.repo}**: ${c.difference}`).join('\n')}` : 'GitHub search did not return close matches for this repository.';
  }
  if (has('license')) return r.meta.license ? `It is licensed under **${r.meta.license}**.` : 'No license was detected, so by default all rights are reserved by the author.';
  if (has('who', 'maintain', 'author', 'contributors')) {
    return `${r.contributorCount}${r.contributorCountIsLowerBound ? '+' : ''} contributors. Top: ${r.contributors.slice(0, 5).map((c) => `${c.login} (${c.contributions})`).join(', ')}. Bus factor: ${a.busFactor}.`;
  }

  // file search
  const words = s.replace(/[^a-z0-9_./-]+/g, ' ').split(' ').filter((w) => w.length > 2 && !['where', 'what', 'which', 'file', 'files', 'the', 'and', 'does', 'how', 'find', 'code', 'this', 'that', 'for', 'is'].includes(w));
  const hits = words.length ? r.paths.filter((p) => words.some((w) => p.toLowerCase().includes(w))).slice(0, 8) : [];
  // readme section search
  const secs = readmeSections(r.readme)
    .map((x) => ({ ...x, score: words.filter((w) => (x.title + ' ' + x.body).toLowerCase().includes(w)).length }))
    .filter((x) => x.score > 0)
    .sort((x, y) => y.score - x.score);
  const parts: string[] = [];
  if (secs[0]) parts.push(`From the README section **${secs[0].title}**:\n\n${readmeToText(secs[0].body).replace(/\n{3,}/g, '\n\n').trim().slice(0, 700)}`);
  if (hits.length) parts.push(`Matching files:\n${hits.map((h) => `- \`${h}\``).join('\n')}`);
  if (parts.length) return parts.join('\n\n');
  return `${i.summary}\n\nTry asking about the **tech stack**, **architecture**, **how to run it**, **improvements**, **feature ideas**, **final-year project fit**, or search for a file by name.`;
}
