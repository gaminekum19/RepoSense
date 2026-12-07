import { useEffect, useState } from 'react';
import { ArrowRight, Bookmark, ExternalLink, GitCompareArrows, KeyRound, Loader2, ShieldCheck, Star, Trash2, Zap } from 'lucide-react';
import type { Report } from '../lib/types';
import { getSaved, removeSaved, getProgress, setProgress, type SavedRepo } from '../lib/storage';
import { runAnalysis } from '../lib/pipeline';
import { RepoError } from '../lib/github';
import { getHealth, type Health } from '../lib/ai';
import { Radar } from '../components/charts';
import { ago, fmtNum } from '../components/Dashboard';
import { Decrypt, Github } from '../components/fx';

/* ------------------------------------------------------------- Saved */
export function SavedView({ onOpen }: { onOpen: (r: Report) => void }) {
  const [list, setList] = useState<SavedRepo[]>(getSaved);
  return (
    <>
      <div className="view-h">
        <h1>Saved <span className="neon">Repos</span></h1>
        <p>Repositories you bookmarked. Stored privately in this browser, available offline.</p>
      </div>
      {!list.length ? (
        <div className="empty">
          <Bookmark className="neon" />
          <h3>Nothing saved yet</h3>
          <p>Analyze a repository and press Save to keep its intelligence report here.</p>
        </div>
      ) : (
        <div className="saved-grid">
          {list.map((s, i) => (
            <section className="card" key={s.key} style={{ ['--i' as string]: i }}>
              <div className="ov-top">
                <img className="avatar" style={{ width: 44, height: 44 }} src={s.avatar} alt="" />
                <div>
                  <h2 style={{ fontSize: 17 }}>{s.fullName}</h2>
                  <p style={{ fontSize: 13 }}>{s.description || 'No description'}</p>
                </div>
              </div>
              <div className="stats" style={{ gridTemplateColumns: 'repeat(3,minmax(0,1fr))' }}>
                <div className="stat"><b><Star size={14} /> {fmtNum(s.stars)}</b><span>Stars</span></div>
                <div className="stat"><b>{s.complexity}</b><span>{s.level}</span></div>
                <div className="stat"><b>{s.health}</b><span>Health</span></div>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button className="btn" style={{ flex: 1, minHeight: 42, fontSize: 14 }} onClick={() => onOpen(s.report)}>Open report <ArrowRight size={15} /></button>
                <button className="icon-btn" style={{ width: 42, height: 42 }} aria-label={`Remove ${s.fullName}`} onClick={() => { removeSaved(s.key); setList(getSaved()); }}><Trash2 size={16} /></button>
              </div>
              <div className="dim" style={{ fontSize: 11.5, marginTop: 10 }}>Saved {ago(new Date(s.savedAt).toISOString())}</div>
            </section>
          ))}
        </div>
      )}
    </>
  );
}

/* ------------------------------------------------------------- Learning path */
export function LearningView({ report, onAnalyze }: { report: Report | null; onAnalyze: () => void }) {
  const [p, setP] = useState<Record<string, boolean>>(() => (report ? getProgress(report.key) : {}));
  useEffect(() => setP(report ? getProgress(report.key) : {}), [report]);
  if (!report)
    return (
      <>
        <div className="view-h"><h1>Learning <span className="neon">Path</span></h1><p>A personalised roadmap from zero to contributor, generated for each repository.</p></div>
        <div className="empty"><h3>No repository loaded</h3><p>Analyze a repository first, then come back for its roadmap.</p><button className="btn" style={{ marginTop: 14 }} onClick={onAnalyze}>Analyze a repo</button></div>
      </>
    );
  const ins = report.analysis.insights;
  const toggle = (k: string) => {
    const n = { ...p, [k]: !p[k] };
    setP(n);
    setProgress(report.key, n);
  };
  const keys = ins.learningPath.flatMap((ph, i) => ph.steps.map((_, j) => `${i}:${j}`));
  const ideaKeys = Object.keys(p).filter((k) => k.startsWith('idea:'));
  const done = keys.filter((k) => p[k]).length;
  const pct = keys.length ? Math.round((done / keys.length) * 100) : 0;
  return (
    <>
      <div className="view-h">
        <h1>Learning <span className="neon">Path</span></h1>
        <p>Your roadmap for <b>{report.meta.fullName}</b>. Tick steps as you go; progress is saved in this browser.</p>
      </div>
      <section className="card" style={{ marginBottom: 18 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
          <b>{pct}% complete</b>
          <span className="dim">{done}/{keys.length} steps</span>
        </div>
        <div className="progress"><i style={{ width: `${pct}%` }} /></div>
      </section>
      <div className="dash">
        <section className="card c8">
          {ins.learningPath.map((ph, i) => {
            const all = ph.steps.every((_, j) => p[`${i}:${j}`]);
            return (
              <div key={ph.phase} className={`phase ${all ? 'complete' : ''}`} data-n={i + 1}>
                <h3>{ph.phase}</h3>
                <p className="muted" style={{ margin: '0 0 6px', fontSize: 14 }}>{ph.goal}</p>
                {ph.steps.map((s, j) => {
                  const k = `${i}:${j}`;
                  return (
                    <label key={k} className={`task ${p[k] ? 'done' : ''}`}>
                      <input type="checkbox" checked={!!p[k]} onChange={() => toggle(k)} />
                      <span>{s.split('`').map((part, n) => (n % 2 ? <code key={n}>{part}</code> : part))}</span>
                    </label>
                  );
                })}
                {!!ph.resources?.length && (
                  <div className="tags">
                    {ph.resources.map((r) => <a key={r.url} className="badge" href={r.url} target="_blank" rel="noreferrer">{r.label} docs <ExternalLink size={11} /></a>)}
                  </div>
                )}
              </div>
            );
          })}
        </section>
        <div className="c4" style={{ display: 'grid', gap: 18, alignContent: 'start' }}>
          <section className="card">
            <div className="card-h"><Zap size={20} className="ic" /><h3>Skills to build</h3></div>
            {ins.skills.map((s) => (
              <div key={s.name} style={{ display: 'flex', justifyContent: 'space-between', padding: '5px 0', fontSize: 14 }}>
                <span>{s.name}</span>
                <span className={`badge ${s.level === 'advanced' ? 'high' : s.level === 'basic' ? 'low' : ''}`}>{s.level}</span>
              </div>
            ))}
          </section>
          <section className="card">
            <div className="card-h"><Star size={20} className="ic" /><h3>Your feature picks</h3></div>
            {ideaKeys.length ? (
              ideaKeys.map((k) => (
                <label key={k} className={`task ${p[k] ? '' : 'done'}`}>
                  <input type="checkbox" checked={!!p[k]} onChange={() => toggle(k)} />
                  <span>{k.slice(5)}</span>
                </label>
              ))
            ) : (
              <p className="muted" style={{ fontSize: 14 }}>Press + on a feature suggestion or idea in the dashboard to add it here.</p>
            )}
          </section>
        </div>
      </div>
    </>
  );
}

/* ------------------------------------------------------------- Compare */
export function CompareView({ current, preset, onOpen }: { current: Report | null; preset?: string; onOpen: (r: Report) => void }) {
  const [aIn, setAIn] = useState(current?.meta.fullName ?? '');
  const [bIn, setBIn] = useState(preset ?? '');
  const [res, setRes] = useState<[Report, Report] | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [log, setLog] = useState('');

  const run = async (x = aIn, y = bIn) => {
    if (!x.trim() || !y.trim()) return setErr('Enter two repositories to compare.');
    setBusy(true);
    setErr('');
    try {
      const ra = current && x.trim().toLowerCase() === current.meta.fullName.toLowerCase() ? current : await runAnalysis(x, (e) => e.log && setLog(`A · ${e.log}`), { fast: true });
      const rb = await runAnalysis(y, (e) => e.log && setLog(`B · ${e.log}`), { fast: true });
      setRes([ra, rb]);
    } catch (e) {
      setErr(e instanceof RepoError ? `${e.message} ${e.hint ?? ''}` : (e as Error).message);
    }
    setBusy(false);
  };
  useEffect(() => {
    if (preset && current) run(current.meta.fullName, preset);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preset]);

  const rows: { label: string; get: (r: Report) => number; fmt?: (n: number) => string; better: 'high' | 'low' | 'none' }[] = [
    { label: 'Stars', get: (r) => r.meta.stars, fmt: fmtNum, better: 'high' },
    { label: 'Forks', get: (r) => r.meta.forks, fmt: fmtNum, better: 'high' },
    { label: 'Contributors', get: (r) => r.contributorCount, fmt: fmtNum, better: 'high' },
    { label: 'Complexity', get: (r) => r.analysis.complexity.score, better: 'none' },
    { label: 'Health', get: (r) => r.analysis.health.score, better: 'high' },
    { label: 'Final-year fit', get: (r) => r.analysis.insights.fyp.score, better: 'high' },
    { label: 'Days since commit', get: (r) => r.analysis.activity.lastCommitDays ?? 9999, better: 'low' },
    { label: 'Files', get: (r) => r.analysis.stats.files, fmt: (n) => n.toLocaleString(), better: 'none' },
    { label: 'Dependencies', get: (r) => r.analysis.stats.deps, better: 'none' },
    { label: 'Open issues', get: (r) => r.meta.openIssues, fmt: fmtNum, better: 'low' },
  ];

  const verdict = (x: Report, y: Report) => {
    const lines: string[] = [];
    const hx = x.analysis.health.score;
    const hy = y.analysis.health.score;
    const cxs = x.analysis.complexity.score;
    const cys = y.analysis.complexity.score;
    lines.push(`${cxs < cys ? x.meta.name : y.meta.name} is easier to learn (complexity ${Math.min(cxs, cys)} vs ${Math.max(cxs, cys)}).`);
    if (hx !== hy) lines.push(`${hx > hy ? x.meta.name : y.meta.name} is better maintained by open-source standards (health ${Math.max(hx, hy)} vs ${Math.min(hx, hy)}).`);
    lines.push(`${x.meta.stars > y.meta.stars ? x.meta.name : y.meta.name} has the larger community (${fmtNum(Math.max(x.meta.stars, y.meta.stars))} stars).`);
    const fx = x.analysis.insights.fyp.score;
    const fy = y.analysis.insights.fyp.score;
    lines.push(`For a final-year project, ${fx >= fy ? x.meta.name : y.meta.name} is the stronger base (${Math.max(fx, fy)}/100).`);
    const shared = x.analysis.techs.filter((t) => y.analysis.techs.some((u) => u.name === t.name)).map((t) => t.name);
    if (shared.length) lines.push(`Shared technology: ${shared.slice(0, 6).join(', ')}.`);
    return lines;
  };

  return (
    <>
      <div className="view-h">
        <h1>Compare <span className="neon">Repositories</span></h1>
        <p>Head-to-head intelligence: complexity, health, community, learning curve and stack overlap.</p>
      </div>
      <form className="cmp-inputs" onSubmit={(e) => { e.preventDefault(); run(); }}>
        <input aria-label="First repository" value={aIn} onChange={(e) => setAIn(e.target.value)} placeholder="owner/repo or URL" />
        <div className="vs">VS</div>
        <input aria-label="Second repository" value={bIn} onChange={(e) => setBIn(e.target.value)} placeholder="owner/repo or URL" />
        <button className="btn" disabled={busy}>{busy ? <Loader2 size={18} className="spin" style={{ animation: 'spin-slow .8s linear infinite' }} /> : <GitCompareArrows size={18} />} Compare</button>
      </form>
      {busy && <div className="ai-banner mono" style={{ marginBottom: 16 }}>{log || 'Scanning…'}</div>}
      {err && <div className="err" style={{ marginBottom: 16 }}>{err}</div>}
      {res && (
        <div className="dash">
          <section className="card c7">
            <div className="table-wrap">
              <table>
                <thead>
                  <tr><th>METRIC</th><th className="num"><Decrypt text={res[0].meta.fullName} /></th><th className="num"><Decrypt text={res[1].meta.fullName} /></th></tr>
                </thead>
                <tbody>
                  {rows.map((row) => {
                    const va = row.get(res[0]);
                    const vb = row.get(res[1]);
                    const winA = row.better === 'high' ? va > vb : row.better === 'low' ? va < vb : false;
                    const winB = row.better === 'high' ? vb > va : row.better === 'low' ? vb < va : false;
                    const f = row.fmt ?? String;
                    return (
                      <tr key={row.label}>
                        <td>{row.label}</td>
                        <td className={`num ${winA ? 'win' : ''}`}>{va === 9999 ? '–' : f(va)}</td>
                        <td className={`num ${winB ? 'win' : ''}`}>{vb === 9999 ? '–' : f(vb)}</td>
                      </tr>
                    );
                  })}
                  <tr><td>Type</td><td className="num">{res[0].analysis.repoType}</td><td className="num">{res[1].analysis.repoType}</td></tr>
                  <tr><td>Level</td><td className="num">{res[0].analysis.complexity.level}</td><td className="num">{res[1].analysis.complexity.level}</td></tr>
                </tbody>
              </table>
            </div>
          </section>
          <section className="card c5">
            <div className="card-h"><ShieldCheck size={20} className="ic" /><h3>DNA overlay</h3></div>
            <Radar series={[{ label: res[0].meta.fullName, color: '#39FF14', values: res[0].analysis.dna }, { label: res[1].meta.fullName, color: '#F4F4F0', values: res[1].analysis.dna }]} />
            <div className="legend" style={{ justifyContent: 'center' }}>
              <span><i style={{ background: '#39FF14' }} />{res[0].meta.fullName}</span>
              <span><i style={{ background: '#F4F4F0' }} />{res[1].meta.fullName}</span>
            </div>
          </section>
          <section className="card c12">
            <div className="card-h"><Zap size={20} className="ic" /><h3>Verdict</h3></div>
            <ul className="list">
              {verdict(res[0], res[1]).map((l) => <li key={l} className="li" style={{ gridTemplateColumns: '18px minmax(0,1fr)' }}><Zap size={14} className="spark" /><span>{l}</span></li>)}
            </ul>
            <div style={{ display: 'flex', gap: 10, marginTop: 12, flexWrap: 'wrap' }}>
              <button className="btn ghost" onClick={() => onOpen(res[0])}>Open {res[0].meta.name} report</button>
              <button className="btn ghost" onClick={() => onOpen(res[1])}>Open {res[1].meta.name} report</button>
            </div>
          </section>
        </div>
      )}
    </>
  );
}

/* ------------------------------------------------------------- About */
export function AboutView() {
  const [h, setH] = useState<Health | null>(null);
  useEffect(() => {
    getHealth().then(setH);
  }, []);
  return (
    <div className="about">
      <div className="view-h">
        <h1>About <span className="neon">RepoSense</span></h1>
        <p>An AI-powered repository intelligence platform: paste a public GitHub URL and get its purpose, architecture, complexity, learning path and more in seconds.</p>
      </div>
      <div className="dash">
        <section className="card c6">
          <div className="card-h"><Zap size={20} className="ic" /><h3>System status</h3></div>
          {__DEMO__ ? (
            <p>This is the <b>offline preview build</b>. It runs on real snapshots of a few repositories captured from GitHub. Deploy RepoSense to analyze any public repository live.</p>
          ) : !h ? (
            <p className="muted">Checking…</p>
          ) : (
            <ul>
              <li><span className={`dot ${h.server ? '' : 'off'}`} style={{ display: 'inline-block', marginRight: 8 }} />API server: {h.server ? 'online' : 'not detected (static hosting)'}</li>
              <li><span className={`dot ${h.ai ? '' : 'off'}`} style={{ display: 'inline-block', marginRight: 8 }} />AI: {h.ai ? h.providers.join(', ') : 'not configured, using the heuristic engine'}</li>
              <li><span className={`dot ${h.githubToken ? '' : 'off'}`} style={{ display: 'inline-block', marginRight: 8 }} />GitHub: {h.githubToken ? 'authenticated (5,000 requests/hour)' : 'anonymous (60 requests/hour per visitor)'}</li>
            </ul>
          )}
        </section>
        <section className="card c6">
          <div className="card-h"><KeyRound size={20} className="ic" /><h3>Privacy & keys</h3></div>
          <p>API keys live only in server environment variables and never reach the browser. Saved repos, chat history and roadmap progress stay in your browser’s local storage. Only public repository data is read.</p>
        </section>
        <section className="card c12">
          <h3 style={{ marginTop: 0 }}>How it works</h3>
          <ol>
            <li><b>Scan.</b> The GitHub REST API returns metadata, languages, contributors, commits and the full file tree; README and manifests come from raw.githubusercontent.com.</li>
            <li><b>Decode.</b> A deterministic engine fingerprints 150+ technologies from manifests and file patterns, maps files to architecture layers, and computes explainable complexity, health, activity and DNA scores.</li>
            <li><b>Intelligence.</b> A compact, size-bounded digest goes to a free LLM (Groq or Gemini) through a server-side proxy, which returns structured JSON that is validated and merged with the deterministic results.</li>
            <li><b>Assist.</b> The chat assistant streams answers grounded in the same digest, and falls back to rule-based answers if AI is unavailable.</li>
          </ol>
          <h3>Free-tier limits</h3>
          <ul>
            <li>GitHub: 60 requests/hour per visitor without a token; 5,000/hour shared with a server token. Each analysis uses about 6 requests, and results are cached.</li>
            <li>Groq free tier: roughly 30 requests/minute and 1,000/day on the default model, with a low tokens-per-minute cap. Gemini’s free tier is used as automatic fallback.</li>
            <li>The server applies a per-visitor limit of 6 AI analyses and 20 chat messages per minute.</li>
          </ul>
          <p className="dim" style={{ fontSize: 13 }}>
            <Github size={13} style={{ verticalAlign: -2 }} /> Built with React, Vite and Vercel Functions. No database, no paid services.
          </p>
        </section>
      </div>
    </div>
  );
}
