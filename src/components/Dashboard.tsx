import { useState } from 'react';
import {
  ArrowRight,
  BadgeCheck,
  Bookmark,
  BookmarkCheck,
  BrainCircuit,
  Check,
  CircleDot,
  Clipboard,
  Download,
  ExternalLink,
  FileCode2,
  Flag,
  GitCompareArrows,
  GitFork,
  GraduationCap,
  HeartPulse,
  Info,
  Lightbulb,
  Link2,
  ListChecks,
  MessageSquareCode,
  Network,
  Plus,
  RefreshCw,
  Rocket,
  Share2,
  Sparkles,
  Star,
  Terminal,
  TrendingUp,
  Users,
  Wand2,
  Workflow,
  X,
  Calendar,
  Activity,
  Dna,
  Boxes,
  ShieldCheck,
} from 'lucide-react';
import type { Report } from '../lib/types';
import { ArchGraph, LAYER_ICON, Radar, Ring, Sparkline } from './charts';
import { Decrypt, Wave } from './fx';
import { daysSince, fmtBytes } from '../lib/analyzer';
import { aiLabel } from '../lib/ai';
import { LANG_COLORS } from '../lib/techdb';
import { isSaved, toggleSaved, getProgress, setProgress } from '../lib/storage';
import { toMarkdown } from '../lib/report';

export const fmtNum = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(n >= 1e4 ? 0 : 1)}k` : String(n));
export const ago = (iso: string) => {
  const d = daysSince(iso);
  if (d === null) return 'unknown';
  if (d === 0) return 'today';
  if (d === 1) return 'yesterday';
  if (d < 30) return `${d} days ago`;
  if (d < 365) return `${Math.round(d / 30)} months ago`;
  return `${(d / 365).toFixed(1)} years ago`;
};
const FALLBACK_COLORS = ['#39FF14', '#C8FF45', '#7CFFB2', '#3DDC97', '#E8FFB0', '#9BE564', '#5BE37D'];
export const langColor = (l: string, i: number) => LANG_COLORS[l] ?? FALLBACK_COLORS[i % FALLBACK_COLORS.length];

function Card({ className = '', i = 0, children, hot }: { className?: string; i?: number; children: React.ReactNode; hot?: boolean }) {
  return (
    <section className={`card ${className} ${hot ? 'hot' : ''}`} style={{ ['--i' as string]: i }}>
      {children}
    </section>
  );
}

function Head({ icon: Icon, title, action, children }: { icon: React.ComponentType<{ size?: number; className?: string }>; title: string; action?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="card-h">
      <Icon size={20} className="ic" />
      <h3>{title}</h3>
      {children}
      {action}
    </div>
  );
}

export function Dashboard({
  report,
  onAnalyze,
  onChat,
  onCompare,
  onRescan,
  onNav,
  toast,
}: {
  report: Report;
  onAnalyze: (repo: string) => void;
  onChat: (q?: string) => void;
  onCompare: (other?: string) => void;
  onRescan: () => void;
  onNav: (v: string) => void;
  toast: (m: string) => void;
}) {
  const r = report;
  const a = r.analysis;
  const ins = a.insights;
  const [saved, setSaved] = useState(() => isSaved(r.key));
  const [why, setWhy] = useState(false);
  const [sel, setSel] = useState<string | null>(a.arch.nodes.find((n) => n.kind === 'core')?.id ?? a.arch.nodes[0]?.id ?? null);
  const [more, setMore] = useState(false);
  const [picked, setPicked] = useState<Record<string, boolean>>(() => getProgress(r.key));
  const totalLang = Object.values(r.languages).reduce((x, y) => x + y, 0) || 1;
  const langs = Object.entries(r.languages).sort((x, y) => y[1] - x[1]);
  const topLangs = langs.slice(0, 3);
  const other = langs.slice(3).reduce((x, y) => x + y[1], 0);
  const flow = a.arch.nodes.filter((n) => ['client', 'api', 'core', 'data', 'ml', 'cli'].includes(n.kind));
  const flowNodes = flow.length >= 3 ? [flow[0], flow.find((n) => n.kind === 'core') ?? flow[1], flow[flow.length - 1]].filter((n, i, arr) => arr.indexOf(n) === i) : flow;
  const selNode = a.arch.nodes.find((n) => n.id === sel);
  const ai = !!a.aiProvider;
  const cmpFor = (name: string) => ins.comparisons.find((c) => c.repo.toLowerCase() === name.toLowerCase())?.difference;

  const copy = async (text: string, msg: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast(msg);
    } catch {
      toast('Copy is blocked here. Select the text manually.');
    }
  };
  const exportMd = () => {
    const md = toMarkdown(r);
    if (__DEMO__) return copy(md, 'Report copied as Markdown (downloads are disabled in this preview)');
    try {
      const url = URL.createObjectURL(new Blob([md], { type: 'text/markdown' }));
      const el = document.createElement('a');
      el.href = url;
      el.download = `reposense-${r.meta.fullName.replace('/', '-')}.md`;
      document.body.appendChild(el);
      el.click();
      el.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      toast('Report downloaded as Markdown');
    } catch {
      copy(md, 'Report copied as Markdown');
    }
  };
  const share = () => {
    const url = `${location.origin}${location.pathname}?repo=${encodeURIComponent(r.meta.fullName)}`;
    copy(url, 'Share link copied');
  };
  const addToRoadmap = (title: string) => {
    const next = { ...picked, [`idea:${title}`]: !picked[`idea:${title}`] };
    setPicked(next);
    setProgress(r.key, next);
    toast(next[`idea:${title}`] ? `Added “${title}” to your roadmap` : 'Removed from roadmap');
  };

  return (
    <>
      <div className="toolbar">
        <span className={`badge ${ai ? 'ai' : 'warn'}`} title={a.aiError ?? undefined}>
          {ai ? <Sparkles size={12} /> : <Info size={12} />} {ai ? `AI · ${aiLabel(a)}` : 'Heuristic intelligence'}
        </span>
        {r.source === 'demo' && <span className="badge warn">Offline snapshot</span>}
        <span className="dim" style={{ fontSize: 12.5 }}>
          Scanned {new Date(r.fetchedAt).toLocaleString()}
        </span>
        <span className="grow" />
        <button className={`btn ghost ${saved ? 'on' : ''}`} onClick={() => { setSaved(toggleSaved(r)); toast(saved ? 'Removed from saved repos' : 'Saved to your repos'); }} aria-pressed={saved}>
          {saved ? <BookmarkCheck size={16} /> : <Bookmark size={16} />} {saved ? 'Saved' : 'Save'}
        </button>
        <button className="btn ghost" onClick={() => onCompare()}>
          <GitCompareArrows size={16} /> Compare
        </button>
        <button className="btn ghost" onClick={exportMd}>
          <Download size={16} /> Export
        </button>
        <button className="btn ghost" onClick={() => copy(toMarkdown(r), 'Report copied as Markdown')} aria-label="Copy report as Markdown">
          <Clipboard size={16} />
        </button>
        <button className="btn ghost" onClick={share} aria-label="Copy share link">
          <Share2 size={16} />
        </button>
        {r.source !== 'demo' && (
          <button className="btn ghost" onClick={onRescan} aria-label="Re-scan without cache">
            <RefreshCw size={16} />
          </button>
        )}
      </div>
      {!ai && a.aiError && (
        <div className="ai-banner" style={{ marginBottom: 16 }}>
          <Info size={16} className="lime" />
          <span>
            {a.aiError}. Every metric below is computed from real GitHub data; narrative text comes from RepoSense’s rule engine. Add a free Groq or Gemini key to enable LLM insights.
          </span>
        </div>
      )}

      <div className="dash">
        {/* ---------------- Row 1 (matches the reference) */}
        <Card className="c4" i={0}>
          <Head icon={Boxes} title="Repository Overview" action={<a className="act" href={r.meta.htmlUrl} target="_blank" rel="noreferrer">GitHub <ExternalLink size={13} /></a>} />
          <div className="ov-top">
            <img className="avatar" src={r.meta.ownerAvatar} alt="" onError={(e) => ((e.target as HTMLImageElement).style.visibility = 'hidden')} />
            <div>
              <h2>
                <Decrypt text={r.meta.fullName} />
              </h2>
              <p>{r.meta.description || 'No description provided.'}</p>
            </div>
          </div>
          <div className="stats">
            <div className="stat"><b><Star size={15} /> {fmtNum(r.meta.stars)}</b><span>Stars</span></div>
            <div className="stat"><b><GitFork size={15} /> {fmtNum(r.meta.forks)}</b><span>Forks</span></div>
            <div className="stat"><b><Users size={15} /> {fmtNum(r.contributorCount)}{r.contributorCountIsLowerBound ? '+' : ''}</b><span>Contributors</span></div>
            <div className="stat"><b><Calendar size={15} /> {ago(r.meta.pushedAt).replace(' ago', '')}</b><span>Updated</span></div>
          </div>
          <div className="langbar" aria-hidden="true">
            {langs.slice(0, 6).map(([l, v], i) => (
              <i key={l} style={{ width: `${(v / totalLang) * 100}%`, background: langColor(l, i) }} />
            ))}
          </div>
          <div className="legend">
            {topLangs.map(([l, v], i) => (
              <span key={l}><i style={{ background: langColor(l, i) }} />{l} {((v / totalLang) * 100).toFixed(0)}%</span>
            ))}
            {other > 0 && <span><i style={{ background: '#555' }} />Other {((other / totalLang) * 100).toFixed(0)}%</span>}
          </div>
          <div className="tags">
            <span className="badge">{a.repoType}</span>
            {r.meta.license && <span className="badge low">{r.meta.license}</span>}
            {r.meta.archived && <span className="badge high">Archived</span>}
            {r.meta.topics.slice(0, 3).map((t) => <span key={t} className="badge low">#{t}</span>)}
          </div>
        </Card>

        <Card className="c4" i={1}>
          <Head icon={BrainCircuit} title="Complexity Score" />
          <div className="cx">
            <Ring value={a.complexity.score} />
            <div>
              <div className="level">{a.complexity.level}</div>
              <div className="meter" aria-hidden="true">
                {Array.from({ length: 10 }).map((_, i) => <i key={i} className={i < Math.round(a.complexity.score / 10) ? 'on' : ''} />)}
              </div>
              <p className="muted" style={{ margin: '0 0 10px', fontSize: 14 }}>{a.complexity.blurb}</p>
              <button className="pill" onClick={() => setWhy(!why)} aria-expanded={why}>
                Know why? <ArrowRight size={14} style={{ transform: why ? 'rotate(90deg)' : undefined, transition: '.2s' }} />
              </button>
            </div>
          </div>
          {why && (
            <div className="factors">
              {a.complexity.factors.map((f) => (
                <div className="factor" key={f.label} title={f.note}>
                  <span>{f.label} <span className="dim">· {f.value}</span></span>
                  <span className="mono lime">{f.points}/{f.max}</span>
                  <div className="track"><i style={{ width: `${(f.points / f.max) * 100}%` }} /></div>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card className="c4" i={2}>
          <Head icon={Workflow} title="Project Flow" action={<button className="act" onClick={() => document.getElementById('arch')?.scrollIntoView({ behavior: 'smooth' })}>View details <ArrowRight size={13} /></button>} />
          <div className="flow">
            {flowNodes.map((n, i) => {
              const Icon = LAYER_ICON[n.kind];
              return (
                <div key={n.id} style={{ display: 'contents' }}>
                  {i > 0 && <ArrowRight className="flow-arrow" size={20} />}
                  <button className={`flow-node ${n.kind === 'core' || (flowNodes.length < 3 && i === 0) ? 'main' : ''}`} onClick={() => { setSel(n.id); document.getElementById('arch')?.scrollIntoView({ behavior: 'smooth' }); }}>
                    <Icon size={26} />
                    {n.label}
                  </button>
                </div>
              );
            })}
          </div>
          <p className="muted" style={{ fontSize: 13, margin: '14px 0 0' }}>
            {ins.howItWorks[0] ?? ins.architectureNarrative.split('. ')[0]}
          </p>
        </Card>

        {/* ---------------- Row 2 */}
        <Card className="c3" i={3}>
          <Head icon={Sparkles} title="AI Summary" action={<button className="act" onClick={() => setMore(!more)}>{more ? 'Less' : 'Read more'} <ArrowRight size={13} /></button>} />
          <div className="summary-text" style={{ paddingBottom: 46 }}>
            <Decrypt text={more ? ins.summary : ins.summary.length > 210 ? ins.summary.slice(0, 200).replace(/\s\S*$/, '') + '…' : ins.summary} speed={2} />
            {more && (
              <>
                <p style={{ margin: '12px 0 0' }}><b className="lime">Purpose.</b> {ins.purpose}</p>
                <p style={{ margin: '8px 0 0' }}><b className="lime">Audience.</b> {ins.audience}</p>
                <p style={{ margin: '8px 0 0' }}><b className="lime">In plain words.</b> {ins.eli5}</p>
              </>
            )}
          </div>
          <Wave />
        </Card>

        <Card className="c3" i={4}>
          <Head icon={Lightbulb} title="Feature Suggestions" action={<button className="act" onClick={() => document.getElementById('ideas')?.scrollIntoView({ behavior: 'smooth' })}>Explore <ArrowRight size={13} /></button>} />
          <ul className="list">
            {ins.featureSuggestions.slice(0, 4).map((f) => {
              const on = !!picked[`idea:${f.title}`];
              return (
                <li className="li" key={f.title} style={{ gridTemplateColumns: '18px minmax(0,1fr) auto', alignItems: 'center' }}>
                  <Sparkles size={14} className="spark" />
                  <span className="after" data-t={f.title} title={f.detail} style={{ fontSize: 14 }}>{f.title}</span>
                  <button className={`plus ${on ? 'on' : ''}`} onClick={() => addToRoadmap(f.title)} aria-label={`${on ? 'Remove' : 'Add'} ${f.title} ${on ? 'from' : 'to'} roadmap`} aria-pressed={on}>
                    {on ? <Check size={14} /> : <Plus size={14} />}
                  </button>
                </li>
              );
            })}
          </ul>
        </Card>

        <Card className="c3" i={5}>
          <Head icon={Link2} title="Similar Repositories" action={<button className="act" onClick={() => document.getElementById('cmp')?.scrollIntoView({ behavior: 'smooth' })}>See all <ArrowRight size={13} /></button>} />
          {r.similar.length ? (
            r.similar.slice(0, 3).map((s) => (
              <button key={s.fullName} className="sim ah" style={{ width: '100%', background: 'none', border: 'none', textAlign: 'left' }} onClick={() => onAnalyze(s.fullName)} title={`Analyze ${s.fullName}`}>
                <img src={s.ownerAvatar} alt="" loading="lazy" onError={(e) => ((e.target as HTMLImageElement).style.visibility = 'hidden')} />
                <div>
                  <b className="after" data-t={s.fullName}>{s.fullName}</b>
                  <span><Star size={11} /> {fmtNum(s.stars)} {s.language ? `· ${s.language}` : ''}</span>
                </div>
                <ArrowRight size={15} className="dim" />
              </button>
            ))
          ) : (
            <p className="muted" style={{ fontSize: 14 }}>GitHub search found no close matches. Try the Compare view to benchmark against a repo you pick.</p>
          )}
        </Card>

        <Card className="c3" i={6}>
          <Head icon={Flag} title="Your Project Roadmap" action={<button className="act" onClick={() => onNav('learn')}>View roadmap <ArrowRight size={13} /></button>} />
          <ul className="timeline">
            {ins.learningPath.slice(0, 5).map((p, i) => {
              const steps = p.steps.map((_, k) => `${i}:${k}`);
              const done = steps.length > 0 && steps.every((k) => picked[k]);
              return (
                <li key={p.phase} className={done ? 'done' : ''}>
                  <i />
                  <span>{p.phase}</span>
                </li>
              );
            })}
          </ul>
        </Card>

        {/* ---------------- Deep dive */}
        <div className="section-title">// DEEP SCAN</div>

        <Card className="c8" i={7}>
          <div id="arch" style={{ position: 'relative', top: -80 }} />
          <Head icon={Network} title="Architecture Explorer">
            <span className="badge low">{a.arch.nodes.length} layers · {a.stats.files.toLocaleString()} files{r.treeTruncated ? '+' : ''}</span>
          </Head>
          <div className="arch-wrap">
            <div>
              <ArchGraph nodes={a.arch.nodes} edges={a.arch.edges} selected={sel} onSelect={setSel} />
              <p className="muted" style={{ fontSize: 13.5, margin: '6px 0 0' }}>{ins.architectureNarrative}</p>
            </div>
            <div className="arch-side">
              <div>
              {selNode ? (
                <>
                  <h4>{selNode.label}</h4>
                  <p className="muted" style={{ fontSize: 13, margin: '0 0 10px' }}>{selNode.description}</p>
                  {selNode.techs.length > 0 && <div className="tags" style={{ marginTop: 0, marginBottom: 10 }}>{selNode.techs.map((t) => <span key={t} className="badge">{t}</span>)}</div>}
                  {selNode.paths.length > 0 && (
                    <>
                      <div className="dim mono" style={{ fontSize: 11.5, marginBottom: 4 }}>WHERE IT LIVES</div>
                      {selNode.paths.map((p) => (
                        <div key={p} style={{ fontSize: 12.5, padding: '2px 0' }}>
                          <a className="mono" href={p === '(root)' ? r.meta.htmlUrl : `${r.meta.htmlUrl}/tree/${r.meta.defaultBranch}/${p}`} target="_blank" rel="noreferrer">{p}/</a>
                        </div>
                      ))}
                    </>
                  )}
                  <button className="btn ghost" style={{ marginTop: 12 }} onClick={() => onChat(`Explain the ${selNode.label} layer: which files matter and how it connects to the rest.`)}>
                    <MessageSquareCode size={15} /> Ask about this layer
                  </button>
                </>
              ) : (
                <p className="muted">Select a node.</p>
              )}
              </div>
              <div className="mods">
                <div className="dim mono" style={{ fontSize: 11.5 }}>MODULE HEAT MAP</div>
                {a.modules.slice(0, 7).map((m) => (
                  <div className="mod" key={m.path} title={`${m.files} files · ${fmtBytes(m.bytes)} · ${m.role}`}>
                    <span className="mono" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.path}</span>
                    <span className="dim" style={{ textAlign: 'right' }}>{Math.round(m.share * 100)}%</span>
                    <div className="bar"><i style={{ width: `${Math.max(3, m.share * 100)}%` }} /></div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </Card>

        <Card className="c4" i={8}>
          <Head icon={Boxes} title="Technology Stack" />
          <div className="tech-groups">
            {Object.entries(
              a.techs.reduce<Record<string, typeof a.techs>>((acc, t) => {
                (acc[t.category] ??= []).push(t);
                return acc;
              }, {}),
            ).map(([cat, list]) => (
              <div key={cat}>
                <h5>{cat.toUpperCase()}</h5>
                {list.map((t) =>
                  t.docs ? (
                    <a key={t.name} className="tech" href={t.docs} target="_blank" rel="noreferrer" title={t.evidence} style={{ color: 'inherit', textDecoration: 'none' }}>{t.name}</a>
                  ) : (
                    <span key={t.name} className="tech" title={t.evidence}>{t.name}</span>
                  ),
                )}
              </div>
            ))}
            {!a.techs.length && <p className="muted">No manifests detected.</p>}
          </div>
          <div className="dim mono" style={{ fontSize: 11.5, margin: '14px 0 6px' }}>RUN IT LOCALLY</div>
          <div className="term">
            <button className="icon-btn copy" style={{ width: 32, height: 32 }} onClick={() => copy(a.runCommands.join('\n'), 'Commands copied')} aria-label="Copy commands"><Clipboard size={14} /></button>
            {a.runCommands.map((c) => (
              <div key={c}><span className="p">$ </span>{c}</div>
            ))}
          </div>
        </Card>

        <Card className="c4" i={9}>
          <Head icon={Dna} title="Repository DNA" />
          <Radar series={[{ label: r.meta.fullName, color: '#39FF14', values: a.dna }]} />
          <p className="muted" style={{ fontSize: 12.5, margin: 0, textAlign: 'center' }}>Six-axis fingerprint computed from GitHub signals.</p>
        </Card>

        <Card className="c4" i={10}>
          <Head icon={HeartPulse} title="Health Check" />
          <div className="big-num">{a.health.score}<small>/100</small></div>
          <div className="hbar"><i style={{ width: `${a.health.score}%` }} /></div>
          <div className="checks">
            {a.health.checks.map((c) => (
              <div key={c.id} className={`check ${c.ok ? '' : 'no'}`} title={c.ok ? undefined : c.tip}>
                {c.ok ? <BadgeCheck size={15} className="neon" /> : <X size={15} />}
                {c.label}
              </div>
            ))}
          </div>
        </Card>

        <Card className="c4" i={11} hot>
          <Head icon={GraduationCap} title="Final-Year Project Fit" />
          <div className="fyp">
            <Ring value={ins.fyp.score} size={110} />
            <div>
              <div className="verdict">{ins.fyp.verdict}</div>
              <p className="muted" style={{ fontSize: 13.5, margin: '4px 0 0' }}>{ins.fyp.rationale}</p>
            </div>
          </div>
          <div className="dim mono" style={{ fontSize: 11.5, margin: '14px 0 4px' }}>MAKE IT A STRONG FYP</div>
          <ul className="list">
            {ins.fyp.extensions.map((e) => (
              <li className="li" key={e} style={{ gridTemplateColumns: '18px minmax(0,1fr)', padding: '5px 4px' }}>
                <Rocket size={14} className="spark" />
                <span className="after" data-t={e} style={{ fontSize: 13.5, whiteSpace: 'normal' }}>{e}</span>
              </li>
            ))}
          </ul>
        </Card>

        <div className="section-title" id="ideas">// INTELLIGENCE</div>

        <Card className="c6" i={12}>
          <Head icon={TrendingUp} title="Improvement Insights" />
          <ul className="list">
            {ins.improvements.map((x) => (
              <li className="li" key={x.title}>
                <CircleDot size={14} className="spark" />
                <div>
                  <b className="after" data-t={x.title}>{x.title}</b>
                  <p>{x.detail}</p>
                </div>
                <span className={`badge ${x.impact === 'high' ? 'high' : x.impact === 'low' ? 'low' : ''}`}>{x.impact}</span>
              </li>
            ))}
          </ul>
        </Card>

        <Card className="c6" i={13}>
          <Head icon={Wand2} title="Unique Feature Ideas" />
          <ul className="list">
            {ins.uniqueIdeas.map((x) => {
              const on = !!picked[`idea:${x.title}`];
              return (
                <li className="li" key={x.title}>
                  <Sparkles size={14} className="spark" />
                  <div>
                    <b className="after" data-t={x.title}>{x.title}</b>
                    <p>{x.detail}</p>
                  </div>
                  <div style={{ display: 'grid', gap: 6, justifyItems: 'end' }}>
                    {x.tag && <span className="badge low">{x.tag}</span>}
                    <button className={`plus ${on ? 'on' : ''}`} onClick={() => addToRoadmap(x.title)} aria-label={`Add ${x.title} to roadmap`} aria-pressed={on}>
                      {on ? <Check size={14} /> : <Plus size={14} />}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>

        <Card className="c4" i={14}>
          <Head icon={ListChecks} title="Key Features" />
          <ul className="list">
            {ins.keyFeatures.map((f) => (
              <li className="li" key={f} style={{ gridTemplateColumns: '18px minmax(0,1fr)', padding: '6px 4px' }}>
                <Check size={14} className="spark" />
                <span style={{ fontSize: 13.5 }}>{f}</span>
              </li>
            ))}
          </ul>
        </Card>

        <Card className="c4" i={15}>
          <Head icon={ShieldCheck} title="Skills You Need" />
          <ul className="list">
            {ins.skills.slice(0, 8).map((s) => (
              <li className="li" key={s.name} style={{ gridTemplateColumns: 'minmax(0,1fr) auto', padding: '6px 6px' }}>
                <div>
                  <b style={{ fontSize: 13.5 }}>{s.name}</b>
                  <p style={{ fontSize: 12 }}>{s.why}</p>
                </div>
                <span className={`badge ${s.level === 'advanced' ? 'high' : s.level === 'basic' ? 'low' : ''}`}>{s.level}</span>
              </li>
            ))}
          </ul>
        </Card>

        <Card className="c4" i={16}>
          <Head icon={FileCode2} title="Read These First" />
          {a.keyFiles.map((k) => (
            <div className="kf" key={k.path}>
              <a href={`${r.meta.htmlUrl}/blob/${r.meta.defaultBranch}/${k.path}`} target="_blank" rel="noreferrer">{k.path}</a>
              <span>{k.reason}</span>
            </div>
          ))}
        </Card>

        <Card className="c4" i={17}>
          <Head icon={Activity} title="Pulse & Activity">
            <span className={`badge ${a.activity.label === 'Dormant' || a.activity.label === 'Archived' ? 'warn' : ''}`}>{a.activity.label}</span>
          </Head>
          <Sparkline data={a.activity.weekly} />
          <div className="dim" style={{ fontSize: 11.5, display: 'flex', justifyContent: 'space-between' }}><span>12 weeks ago</span><span>this week</span></div>
          <div className="stats" style={{ gridTemplateColumns: 'repeat(3,minmax(0,1fr))', margin: '14px 0 8px' }}>
            <div className="stat"><b>{a.activity.lastCommitDays ?? '–'}d</b><span>Since commit</span></div>
            <div className="stat"><b>{a.busFactor}</b><span>Bus factor</span></div>
            <div className="stat"><b>{fmtNum(r.meta.openIssues)}</b><span>Open issues</span></div>
          </div>
          <ul className="list">
            {r.commits.slice(0, 3).map((c, i) => (
              <li key={i} className="li" style={{ gridTemplateColumns: 'minmax(0,1fr) auto', padding: '4px 4px' }}>
                <span style={{ fontSize: 12.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.message}</span>
                <span className="dim" style={{ fontSize: 11.5 }}>{ago(c.date)}</span>
              </li>
            ))}
          </ul>
        </Card>

        <Card className="c4" i={18}>
          <Head icon={Terminal} title="How It Works" />
          <ol style={{ margin: 0, paddingLeft: 20, display: 'grid', gap: 8, fontSize: 13.5 }}>
            {ins.howItWorks.map((s) => <li key={s}>{s}</li>)}
          </ol>
          <button className="btn ghost" style={{ marginTop: 14 }} onClick={() => onChat('Walk me through the main execution flow, file by file.')}>
            <MessageSquareCode size={15} /> Walk me through it
          </button>
        </Card>

        <Card className="c12" i={19}>
          <div id="cmp" style={{ position: 'relative', top: -80 }} />
          <Head icon={GitCompareArrows} title="Repository Comparison" action={<button className="act" onClick={() => onCompare()}>Compare head-to-head <ArrowRight size={13} /></button>} />
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>REPOSITORY</th>
                  <th className="num">STARS</th>
                  <th className="num">FORKS</th>
                  <th>LANGUAGE</th>
                  <th>UPDATED</th>
                  <th>HOW IT DIFFERS</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                <tr className="self">
                  <td><b>{r.meta.fullName}</b><div className="dim" style={{ fontSize: 12 }}>this repo</div></td>
                  <td className="num">{fmtNum(r.meta.stars)}</td>
                  <td className="num">{fmtNum(r.meta.forks)}</td>
                  <td>{r.meta.language ?? '–'}</td>
                  <td>{ago(r.meta.pushedAt)}</td>
                  <td className="muted">{a.repoType}, complexity {a.complexity.score}/100</td>
                  <td />
                </tr>
                {r.similar.map((s) => (
                  <tr key={s.fullName}>
                    <td><a href={s.htmlUrl} target="_blank" rel="noreferrer">{s.fullName}</a><div className="dim" style={{ fontSize: 12, maxWidth: 320 }}>{s.description.slice(0, 90)}</div></td>
                    <td className="num">{fmtNum(s.stars)}</td>
                    <td className="num">{fmtNum(s.forks)}</td>
                    <td>{s.language ?? '–'}</td>
                    <td>{ago(s.pushedAt)}</td>
                    <td className="muted" style={{ minWidth: 220 }}>{cmpFor(s.fullName) ?? '–'}</td>
                    <td><button className="btn ghost" style={{ minHeight: 34 }} onClick={() => onCompare(s.fullName)}>VS</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!r.similar.length && <p className="muted">No similar repositories found by GitHub search.</p>}
          </div>
        </Card>
      </div>
    </>
  );
}
