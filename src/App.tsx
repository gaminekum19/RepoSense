import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight, Bookmark, Bot, Compass, Gauge, GitCompareArrows, GraduationCap, House, Info, Sparkles } from 'lucide-react';
import { CursorTrail, Github, LogoMark, Orbital, Planet, useHackerVision } from './components/fx';
import { Stepper } from './components/Stepper';
import { ScanOverlay } from './components/ScanOverlay';
import { Dashboard } from './components/Dashboard';
import { Chat } from './components/Chat';
import { AboutView, CompareView, LearningView, SavedView } from './views/Views';
import { runAnalysis, type Stage } from './lib/pipeline';
import { RepoError } from './lib/github';
import { getHealth, type Health } from './lib/ai';
import { getPrefs, getSaved, setPrefs } from './lib/storage';
import type { Report } from './lib/types';
import { loadDemo } from './lib/demo';

type View = 'analyze' | 'saved' | 'learn' | 'compare' | 'about';
const VIEWS: View[] = ['analyze', 'saved', 'learn', 'compare', 'about'];
const EXAMPLES = ['vercel/next.js', 'fastapi/fastapi', 'karpathy/nanoGPT', 'pallets/flask'];

const viewFromHash = (): View => {
  const h = location.hash.replace('#', '') as View;
  return VIEWS.includes(h) ? h : 'analyze';
};

export default function App() {
  useHackerVision();
  const [view, setView] = useState<View>(viewFromHash);
  const [input, setInput] = useState('');
  const [stage, setStage] = useState<Stage>('idle');
  const [logs, setLogs] = useState<string[]>([]);
  const [paths, setPaths] = useState<string[]>([]);
  const [scanTitle, setScanTitle] = useState('');
  const [leaving, setLeaving] = useState(false);
  const [overlay, setOverlay] = useState(false);
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState<{ msg: string; hint?: string } | null>(null);
  const [overclock, setOverclock] = useState(!!getPrefs().overclock);
  const [chat, setChat] = useState<{ open: boolean; seed?: string; n: number }>({ open: false, n: 0 });
  const [cmpPreset, setCmpPreset] = useState<string | undefined>();
  const [toastMsg, setToastMsg] = useState('');
  const [health, setHealth] = useState<Health | null>(null);
  const [examples, setExamples] = useState(EXAMPLES);
  const abortRef = useRef<AbortController | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const dashRef = useRef<HTMLDivElement>(null);
  const toastT = useRef<number>(0);

  const toast = useCallback((m: string) => {
    setToastMsg(m);
    clearTimeout(toastT.current);
    toastT.current = window.setTimeout(() => setToastMsg(''), 2600);
  }, []);

  const nav = useCallback((v: string) => {
    const next = (VIEWS.includes(v as View) ? v : 'analyze') as View;
    setView(next);
    if (location.hash !== `#${next}`) history.replaceState(null, '', `${location.pathname}${location.search}#${next}`);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  useEffect(() => {
    const onHash = () => setView(viewFromHash());
    addEventListener('hashchange', onHash);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === '/' && !(e.target as HTMLElement).closest('input,textarea')) {
        e.preventDefault();
        nav('analyze');
        setTimeout(() => inputRef.current?.focus(), 50);
      }
    };
    addEventListener('keydown', onKey);
    getHealth().then(setHealth);
    if (__DEMO__) loadDemo().then((d) => d.length && setExamples(d.map((r) => r.meta.fullName)));
    return () => {
      removeEventListener('hashchange', onHash);
      removeEventListener('keydown', onKey);
    };
  }, [nav]);

  const analyze = useCallback(
    async (value: string, fresh = false) => {
      abortRef.current?.abort();
      const ctl = new AbortController();
      abortRef.current = ctl;
      setError(null);
      setLogs([]);
      setPaths([]);
      setLeaving(false);
      setInput(value);
      setScanTitle(value.replace(/^https?:\/\/(www\.)?github\.com\//i, '').replace(/\/$/, ''));
      setOverlay(true);
      nav('analyze');
      const speed = document.documentElement.classList.contains('overclock') ? 0.55 : 1;
      try {
        const r = await runAnalysis(
          value,
          (e) => {
            setStage(e.stage);
            if (e.log) setLogs((l) => [...l, e.log!]);
            if (e.paths?.length) setPaths(e.paths.slice(0, 4000));
          },
          { signal: ctl.signal, fresh, fast: overclock },
        );
        if (ctl.signal.aborted) return;
        setScanTitle(r.meta.fullName);
        setLeaving(true);
        await new Promise((res) => setTimeout(res, 850 * speed));
        setReport(r);
        setOverlay(false);
        setLeaving(false);
        if (!__DEMO__) {
          const u = new URL(location.href);
          u.searchParams.set('repo', r.meta.fullName);
          history.replaceState(null, '', u.toString());
        }
        setTimeout(() => dashRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 120);
      } catch (e) {
        if ((e as Error).name === 'AbortError') return;
        setOverlay(false);
        setStage('error');
        if (e instanceof RepoError) setError({ msg: e.message, hint: e.hint });
        else setError({ msg: navigator.onLine ? `Something went wrong: ${(e as Error).message}` : 'You appear to be offline.' });
      }
    },
    [nav, overclock],
  );

  // deep link: ?repo=owner/name
  useEffect(() => {
    const repo = new URLSearchParams(location.search).get('repo');
    if (repo && !__DEMO__) analyze(repo);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const cancel = useCallback(() => {
    abortRef.current?.abort();
    setOverlay(false);
    setStage(report ? 'done' : 'idle');
  }, [report]);

  useEffect(() => {
    document.documentElement.classList.toggle('overclock', overclock);
    setPrefs({ overclock });
  }, [overclock]);

  const openReport = (r: Report) => {
    setReport(r);
    setStage('done');
    setInput(r.meta.fullName);
    nav('analyze');
  };
  const openChat = (seed?: string) => setChat((c) => ({ open: true, seed, n: c.n + 1 }));
  const savedCount = getSaved().length;
  const navItems: { id: View; label: string; Icon: typeof House; count?: number }[] = [
    { id: 'analyze', label: 'Analyze', Icon: House },
    { id: 'saved', label: 'Saved Repos', Icon: Bookmark, count: savedCount },
    { id: 'learn', label: 'Learning Path', Icon: GraduationCap },
    { id: 'compare', label: 'Compare', Icon: GitCompareArrows },
    { id: 'about', label: 'About', Icon: Info },
  ];

  return (
    <div className={`app ${overclock ? 'overclock' : ''}`}>
      <div className="bg-fx" />
      <div className={`grid-floor ${report && view === 'analyze' ? 'collapse' : ''}`} />
      {overclock && <CursorTrail />}

      <aside className="sidebar">
        <a className="logo" href="#analyze" onClick={(e) => { e.preventDefault(); nav('analyze'); }}>
          <LogoMark />
          <div>
            <b>Repo<span>Sense</span></b>
            <small>Understand. Explore. Improve.</small>
          </div>
        </a>
        <nav className="nav" aria-label="Main">
          {navItems.map(({ id, label, Icon, count }) => (
            <button key={id} className={view === id ? 'active' : ''} onClick={() => nav(id)} aria-current={view === id ? 'page' : undefined}>
              <Icon size={19} />
              {label}
              {view === id ? <ArrowRight size={15} className="chev" /> : count ? <span className="count">{count}</span> : null}
            </button>
          ))}
        </nav>
        <div className="side-card">
          <p>Turn any <span>GitHub repository</span> into insights.</p>
          <Planet />
          <button className="plus" style={{ position: 'absolute', left: 16, bottom: 16, background: '#39FF14', color: '#031a03', borderColor: '#39FF14' }} aria-label="Focus the repository input" onClick={() => { nav('analyze'); setTimeout(() => inputRef.current?.focus(), 60); }}>
            <ArrowRight size={15} />
          </button>
        </div>
        <div className="side-status" title={health?.providers.join(', ')}>
          <span className={`dot ${health?.ai ? '' : 'off'}`} />
          {__DEMO__ ? 'Offline preview build' : !health ? 'Connecting…' : health.ai ? `AI online · ${health.providers[0]?.split(':')[0]}` : 'Heuristic mode · AI not configured'}
        </div>
      </aside>

      <main className="main">
        <div className="topbar">
          <a className="logo mobile-logo" href="#analyze" onClick={(e) => { e.preventDefault(); nav('analyze'); }}>
            <LogoMark size={28} />
            <b style={{ fontSize: 21 }}>Repo<span>Sense</span></b>
          </a>
          <button className={`pill ${overclock ? 'on' : ''}`} onClick={() => { setOverclock(!overclock); toast(overclock ? 'Overclock disengaged' : 'Overclock Mode engaged: faster scans, hotter visuals'); }} aria-pressed={overclock}>
            <Gauge size={16} /> Overclock {overclock ? 'ON' : 'OFF'}
          </button>
          {report && (
            <button className="pill" onClick={() => openChat()}>
              <Bot size={16} /> Ask AI
            </button>
          )}
          <a className="icon-btn" href="https://github.com" target="_blank" rel="noreferrer" aria-label="GitHub" style={{ color: 'var(--ink)' }}>
            <Github size={18} />
          </a>
        </div>

        {view === 'analyze' && (
          <>
            <header className={`hero ${report ? 'compact' : ''}`}>
              <div>
                <h1>
                  Every Repository
                  <br />
                  has a <em>Story.</em>
                </h1>
                <p className="sub">
                  Let’s uncover it with <b>RepoSense.</b>
                </p>
              </div>
              <Orbital />
            </header>

            <form
              className="urlbar"
              onSubmit={(e) => {
                e.preventDefault();
                if (input.trim()) analyze(input.trim());
                else inputRef.current?.focus();
              }}
            >
              <Github size={30} aria-hidden="true" />
              <label htmlFor="repo-url" className="sr-only">GitHub repository URL</label>
              <input
                id="repo-url"
                ref={inputRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Paste a GitHub repository URL…"
                autoComplete="off"
                spellCheck={false}
                inputMode="url"
              />
              {!input && <kbd>/</kbd>}
              <button className="btn" disabled={overlay}>
                Analyze <ArrowRight size={18} />
              </button>
            </form>
            <div className="chips">
              <span className="dim" style={{ fontSize: 13 }}>{__DEMO__ ? 'Snapshot repos:' : 'Try:'}</span>
              {examples.map((x) => (
                <button key={x} className="chip" onClick={() => analyze(x)}>
                  {x}
                </button>
              ))}
            </div>
            {error && (
              <div className="err" role="alert">
                <b>{error.msg}</b> {error.hint && <span>{error.hint}</span>}
              </div>
            )}

            <Stepper stage={report && stage === 'idle' ? 'done' : stage} />

            <div ref={dashRef} style={{ scrollMarginTop: 16 }}>
              {report ? (
                <Dashboard
                  key={report.key + report.fetchedAt}
                  report={report}
                  onAnalyze={(x) => analyze(x)}
                  onChat={openChat}
                  onCompare={(o) => {
                    setCmpPreset(o);
                    nav('compare');
                  }}
                  onRescan={() => analyze(report.meta.fullName, true)}
                  onNav={nav}
                  toast={toast}
                />
              ) : (
                <Landing />
              )}
            </div>
          </>
        )}
        {view === 'saved' && <SavedView onOpen={openReport} />}
        {view === 'learn' && <LearningView report={report} onAnalyze={() => nav('analyze')} />}
        {view === 'compare' && <CompareView key={cmpPreset ?? 'none'} current={report} preset={cmpPreset} onOpen={openReport} />}
        {view === 'about' && <AboutView />}
      </main>

      <nav className="mobile-nav" aria-label="Main">
        {navItems.map(({ id, label, Icon }) => (
          <button key={id} className={view === id ? 'active' : ''} onClick={() => nav(id)}>
            <Icon size={20} />
            {label.split(' ')[0]}
          </button>
        ))}
      </nav>

      {report && !chat.open && view === 'analyze' && (
        <button className="btn chat-fab" onClick={() => openChat()}>
          <Sparkles size={18} /> Ask RepoSense
        </button>
      )}
      {report && chat.open && <Chat key={`${report.key}-${chat.n}`} report={report} seed={chat.seed} onClose={() => setChat((c) => ({ ...c, open: false }))} />}
      {overlay && <ScanOverlay stage={stage} logs={logs} paths={paths} title={scanTitle} leaving={leaving} onCancel={cancel} />}
      {toastMsg && <div className="toast" role="status">{toastMsg}</div>}
    </div>
  );
}

function Landing() {
  const items = [
    { Icon: Compass, t: 'Purpose & architecture', d: 'What it does, how it is organised, and how data flows through it.' },
    { Icon: Gauge, t: 'Explainable scores', d: 'Complexity, health and DNA computed from real GitHub signals, with the “why”.' },
    { Icon: GraduationCap, t: 'Learning roadmap', d: 'Skills, files to read first and a step-by-step path to contributing.' },
    { Icon: Bot, t: 'Repo-aware assistant', d: 'Ask anything about the codebase; answers cite real files.' },
  ];
  return (
    <div className="dash">
      {items.map(({ Icon, t, d }, i) => (
        <section key={t} className="card c3" style={{ ['--i' as string]: i }}>
          <div className="card-h">
            <Icon size={20} className="ic" />
            <h3>{t}</h3>
          </div>
          <p className="muted" style={{ margin: 0, fontSize: 14 }}>{d}</p>
        </section>
      ))}
    </div>
  );
}
