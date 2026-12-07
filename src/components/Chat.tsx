import { Fragment, useEffect, useRef, useState } from 'react';
import { Bot, Send, Trash2, X } from 'lucide-react';
import type { ChatMessage, Report } from '../lib/types';
import { getHealth, streamChat } from '../lib/ai';
import { offlineAnswer } from '../lib/offlineChat';

/* Tiny, safe markdown renderer (no HTML injection): paragraphs, lists, code, bold, inline code, headings, links. */
function inline(s: string, key: string) {
  const out: React.ReactNode[] = [];
  const re = /(`[^`]+`|\*\*[^*]+\*\*|\[[^\]]+\]\(https?:\/\/[^)\s]+\)|https?:\/\/[^\s)]+)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(s))) {
    if (m.index > last) out.push(s.slice(last, m.index));
    const t = m[0];
    if (t.startsWith('`')) out.push(<code key={`${key}-${i++}`}>{t.slice(1, -1)}</code>);
    else if (t.startsWith('**')) out.push(<b key={`${key}-${i++}`}>{t.slice(2, -2)}</b>);
    else if (t.startsWith('[')) {
      const mm = t.match(/^\[([^\]]+)\]\(([^)]+)\)$/)!;
      out.push(<a key={`${key}-${i++}`} href={mm[2]} target="_blank" rel="noreferrer">{mm[1]}</a>);
    } else out.push(<a key={`${key}-${i++}`} href={t} target="_blank" rel="noreferrer">{t}</a>);
    last = m.index + t.length;
  }
  if (last < s.length) out.push(s.slice(last));
  return out;
}

export function Markdown({ text }: { text: string }) {
  const blocks: React.ReactNode[] = [];
  const lines = text.split('\n');
  let i = 0;
  let k = 0;
  while (i < lines.length) {
    const l = lines[i];
    if (l.trim().startsWith('```')) {
      const buf: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) buf.push(lines[i++]);
      i++;
      blocks.push(<pre key={k++}><code>{buf.join('\n')}</code></pre>);
      continue;
    }
    if (/^\s*([-*+])\s+/.test(l) || /^\s*\d+[.)]\s+/.test(l)) {
      const ordered = /^\s*\d+[.)]\s+/.test(l);
      const items: string[] = [];
      while (i < lines.length && (/^\s*([-*+])\s+/.test(lines[i]) || /^\s*\d+[.)]\s+/.test(lines[i]))) items.push(lines[i++].replace(/^\s*([-*+]|\d+[.)])\s+/, ''));
      const Tag = ordered ? 'ol' : 'ul';
      blocks.push(<Tag key={k++}>{items.map((it, j) => <li key={j}>{inline(it, `${k}-${j}`)}</li>)}</Tag>);
      continue;
    }
    if (/^#{1,6}\s/.test(l)) {
      blocks.push(<h4 key={k++}>{inline(l.replace(/^#+\s/, ''), `h${k}`)}</h4>);
      i++;
      continue;
    }
    if (!l.trim()) {
      i++;
      continue;
    }
    const buf: string[] = [];
    while (i < lines.length && lines[i].trim() && !/^(```|#{1,6}\s|\s*[-*+]\s|\s*\d+[.)]\s)/.test(lines[i])) buf.push(lines[i++]);
    blocks.push(<p key={k++}>{buf.map((b, j) => <Fragment key={j}>{j > 0 && <br />}{inline(b, `p${k}-${j}`)}</Fragment>)}</p>);
  }
  return <>{blocks}</>;
}

const SUGGEST = ['How do I run it locally?', 'Explain the architecture', 'What should I improve first?', 'Is it a good final-year project?', 'Where is the main entry point?'];

export function Chat({ report, seed, onClose }: { report: Report; seed?: string; onClose: () => void }) {
  const storeKey = `rs.chat.${report.key}`;
  const [msgs, setMsgs] = useState<ChatMessage[]>(() => {
    try {
      return JSON.parse(sessionStorage.getItem(storeKey) || '[]');
    } catch {
      return [];
    }
  });
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<string>('…');
  const body = useRef<HTMLDivElement>(null);
  const abort = useRef<AbortController | null>(null);
  const seeded = useRef(false);

  useEffect(() => {
    getHealth().then((h) => setMode(h.ai ? `AI · ${h.providers[0]?.split(':')[0] ?? 'LLM'}` : 'Offline mode · rule-based answers'));
  }, []);
  useEffect(() => {
    try {
      sessionStorage.setItem(storeKey, JSON.stringify(msgs.slice(-30)));
    } catch {
      /* ignore */
    }
    body.current?.scrollTo({ top: body.current.scrollHeight, behavior: 'smooth' });
  }, [msgs, storeKey]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    addEventListener('keydown', onKey);
    return () => {
      removeEventListener('keydown', onKey);
      abort.current?.abort();
    };
  }, [onClose]);

  const ask = async (text: string) => {
    const question = text.trim();
    if (!question || busy) return;
    setQ('');
    const history: ChatMessage[] = [...msgs, { role: 'user', content: question }];
    setMsgs([...history, { role: 'assistant', content: '' }]);
    setBusy(true);
    const h = await getHealth();
    const setLast = (content: string) => setMsgs((m) => [...m.slice(0, -1), { role: 'assistant', content }]);
    if (h.ai) {
      abort.current = new AbortController();
      let acc = '';
      try {
        await streamChat(report.digest, history, (t) => setLast((acc += t)), abort.current.signal);
        if (!acc.trim()) setLast(offlineAnswer(report, question));
      } catch (e) {
        if ((e as Error).name !== 'AbortError') setLast(`${offlineAnswer(report, question)}\n\n_(AI unavailable: ${(e as Error).message}. Answered offline.)_`);
      }
    } else {
      await new Promise((r) => setTimeout(r, 350));
      setLast(offlineAnswer(report, question));
    }
    setBusy(false);
  };

  useEffect(() => {
    if (seed && !seeded.current) {
      seeded.current = true;
      ask(seed);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seed]);

  return (
    <aside className="chat" role="dialog" aria-label="Repository assistant">
      <div className="chat-h">
        <Bot className="neon" size={22} />
        <div>
          <b>Ask RepoSense</b>
          <small>{report.meta.fullName} · {mode}</small>
        </div>
        <span style={{ flex: 1 }} />
        <button className="icon-btn" onClick={() => setMsgs([])} aria-label="Clear conversation"><Trash2 size={16} /></button>
        <button className="icon-btn" onClick={onClose} aria-label="Close assistant"><X size={16} /></button>
      </div>
      <div className="chat-body" ref={body} aria-live="polite">
        {!msgs.length && (
          <div className="msg assistant">
            <p>I’ve read <b>{report.meta.fullName}</b>: its README, file tree, manifests and analysis. Ask me anything about it.</p>
            <div className="chat-sugg">
              {SUGGEST.map((s) => <button key={s} className="chip" onClick={() => ask(s)}>{s}</button>)}
            </div>
          </div>
        )}
        {msgs.map((m, i) => (
          <div key={i} className={`msg ${m.role}`}>
            {m.role === 'assistant' ? (m.content ? <Markdown text={m.content} /> : <span className="typing"><i /><i /><i /></span>) : m.content}
          </div>
        ))}
      </div>
      <form className="chat-in" onSubmit={(e) => { e.preventDefault(); ask(q); }}>
        <label className="sr-only" htmlFor="chat-q">Question</label>
        <textarea
          id="chat-q"
          value={q}
          placeholder="Ask about files, setup, architecture…"
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); ask(q); } }}
          maxLength={1500}
          autoFocus
        />
        <button className="btn" disabled={busy || !q.trim()} aria-label="Send"><Send size={17} /></button>
      </form>
    </aside>
  );
}
