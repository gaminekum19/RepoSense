import { useEffect, useRef, useState } from 'react';

export const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

const GLYPHS = '01<>/{}[]#$%&*+=?ABCDEF0123456789アイウエオカキクケコ';

/** Quantum Decryption: text resolves from scrambled glyphs, left to right. */
export function Decrypt({ text, speed = 1, className }: { text: string; speed?: number; className?: string }) {
  const [out, setOut] = useState(text);
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (reducedMotion() || text.length > 900) {
      setOut(text);
      setDone(true);
      return;
    }
    setDone(false);
    let frame = 0;
    const total = Math.min(70, 18 + text.length / 6) / speed;
    let raf = 0;
    const tick = () => {
      frame++;
      const p = frame / total;
      const reveal = Math.floor(text.length * p);
      let s = text.slice(0, reveal);
      const tail = Math.min(12, text.length - reveal);
      for (let i = 0; i < tail; i++) s += text[reveal + i] === ' ' ? ' ' : GLYPHS[(Math.random() * GLYPHS.length) | 0];
      setOut(s);
      if (p < 1) raf = requestAnimationFrame(tick);
      else {
        setOut(text);
        setDone(true);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [text, speed]);
  return (
    <span className={className} aria-label={text}>
      <span aria-hidden="true">{done ? text : out}</span>
    </span>
  );
}

/** Hacker Vision: feeds the cursor position to every .card for the spotlight effect. */
export function useHackerVision() {
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const card = (e.target as HTMLElement)?.closest?.('.card') as HTMLElement | null;
      if (!card) return;
      const r = card.getBoundingClientRect();
      card.style.setProperty('--mx', `${e.clientX - r.left}px`);
      card.style.setProperty('--my', `${e.clientY - r.top}px`);
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => window.removeEventListener('pointermove', onMove);
  }, []);
}

/** Code Afterimage cursor trail (Overclock Mode only). */
export function CursorTrail() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (reducedMotion() || matchMedia('(pointer: coarse)').matches) return;
    const c = ref.current!;
    const ctx = c.getContext('2d')!;
    const pts: { x: number; y: number; t: number; ch: string }[] = [];
    const resize = () => {
      c.width = innerWidth * devicePixelRatio;
      c.height = innerHeight * devicePixelRatio;
      ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
    };
    resize();
    let last = 0;
    const onMove = (e: PointerEvent) => {
      const now = performance.now();
      if (now - last < 16) return;
      last = now;
      pts.push({ x: e.clientX, y: e.clientY, t: now, ch: GLYPHS[(Math.random() * 16) | 0] });
      if (pts.length > 40) pts.shift();
    };
    let raf = 0;
    const draw = () => {
      const now = performance.now();
      ctx.clearRect(0, 0, innerWidth, innerHeight);
      ctx.font = '12px JetBrains Mono, monospace';
      for (const p of pts) {
        const age = (now - p.t) / 600;
        if (age > 1) continue;
        ctx.fillStyle = `rgba(57,255,20,${(1 - age) * 0.8})`;
        ctx.fillText(p.ch, p.x + 10, p.y + 14 + age * 18);
      }
      raf = requestAnimationFrame(draw);
    };
    draw();
    addEventListener('pointermove', onMove, { passive: true });
    addEventListener('resize', resize);
    return () => {
      cancelAnimationFrame(raf);
      removeEventListener('pointermove', onMove);
      removeEventListener('resize', resize);
    };
  }, []);
  return <canvas ref={ref} className="trail" aria-hidden="true" />;
}

export function LogoMark({ size = 34 }: { size?: number }) {
  return (
    <svg className="logo-mark" width={size} height={size} viewBox="0 0 40 40" aria-hidden="true">
      <defs>
        <radialGradient id="lm" cx="50%" cy="50%" r="50%">
          <stop offset="0" stopColor="#F4F4F0" />
          <stop offset=".35" stopColor="#C8FF45" />
          <stop offset="1" stopColor="#39FF14" />
        </radialGradient>
      </defs>
      <path d="M20 2 C21.5 14 26 18.5 38 20 C26 21.5 21.5 26 20 38 C18.5 26 14 21.5 2 20 C14 18.5 18.5 14 20 2Z" fill="url(#lm)" />
    </svg>
  );
}

/** Cybernetic orbital: glowing core with tilted orbit rings and satellites. */
export function Orbital() {
  return (
    <div className="orbital" aria-hidden="true">
      <svg viewBox="0 0 520 320" preserveAspectRatio="xMidYMid meet">
        <defs>
          <radialGradient id="core" cx="45%" cy="40%" r="60%">
            <stop offset="0" stopColor="#1a2a12" />
            <stop offset=".6" stopColor="#060906" />
            <stop offset="1" stopColor="#000" />
          </radialGradient>
          <radialGradient id="halo" cx="50%" cy="50%" r="50%">
            <stop offset=".55" stopColor="rgba(57,255,20,0)" />
            <stop offset=".8" stopColor="rgba(57,255,20,.35)" />
            <stop offset="1" stopColor="rgba(57,255,20,0)" />
          </radialGradient>
          <linearGradient id="ringg" x1="0" x2="1">
            <stop offset="0" stopColor="#39FF14" stopOpacity="0" />
            <stop offset=".5" stopColor="#C8FF45" />
            <stop offset="1" stopColor="#39FF14" stopOpacity=".1" />
          </linearGradient>
          <filter id="glow" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="3" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>
        <g transform="translate(300 160)">
          <circle r="150" fill="url(#halo)" opacity=".5" className="orb-pulse" />
          <g transform="rotate(-18) scale(1 .34)">
            <g className="orb-spin">
              <circle r="200" fill="none" stroke="url(#ringg)" strokeWidth="2.5" filter="url(#glow)" />
              <circle cx="200" cy="0" r="7" fill="#C8FF45" filter="url(#glow)" />
            </g>
            <g className="orb-spin rev">
              <circle r="160" fill="none" stroke="#39FF14" strokeOpacity=".35" strokeWidth="1.2" strokeDasharray="4 10" />
              <circle cx="-160" cy="0" r="5" fill="#39FF14" filter="url(#glow)" />
            </g>
            <circle r="235" fill="none" stroke="#39FF14" strokeOpacity=".15" strokeWidth="1" />
          </g>
          <circle r="78" fill="url(#core)" stroke="#39FF14" strokeOpacity=".7" strokeWidth="1.5" filter="url(#glow)" className="orb-pulse" />
          {/* repository glyph inside the core */}
          <g stroke="#39FF14" strokeWidth="3" fill="none" strokeLinecap="round" strokeLinejoin="round" filter="url(#glow)">
            <circle cx="-22" cy="-22" r="8" />
            <circle cx="-22" cy="26" r="8" />
            <circle cx="24" cy="-2" r="8" />
            <path d="M-22 -14 V18 M-22 0 C-22 -2 0 -2 16 -2" />
          </g>
          <g transform="rotate(-18) scale(1 .34)">
            <path d="M -200 0 A 200 200 0 0 0 200 0" fill="none" stroke="#C8FF45" strokeWidth="2.5" filter="url(#glow)" opacity=".9" />
          </g>
        </g>
        {Array.from({ length: 18 }).map((_, i) => (
          <circle key={i} cx={(i * 97) % 520} cy={(i * 53) % 300} r={i % 3 === 0 ? 1.6 : 1} fill="#C8FF45" opacity={0.25 + (i % 4) * 0.12} />
        ))}
      </svg>
      <div className="float-tile" style={{ left: '8%', top: '20%' }}>
        <span className="mono" style={{ fontSize: 20 }}>&lt;/&gt;</span>
      </div>
      <div className="float-tile" style={{ right: '2%', top: '30%', animationDelay: '-2s' }}>
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
        </svg>
      </div>
      <div className="float-tile" style={{ left: '30%', bottom: '4%', animationDelay: '-4s', width: 46, height: 46 }}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <ellipse cx="12" cy="5" rx="8" ry="3" />
          <path d="M4 5v6c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 11v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6" />
        </svg>
      </div>
    </div>
  );
}

export function Planet() {
  return (
    <svg className="planet" viewBox="0 0 160 160" aria-hidden="true">
      <defs>
        <radialGradient id="pl" cx="40%" cy="35%" r="65%">
          <stop offset="0" stopColor="#C8FF45" stopOpacity=".9" />
          <stop offset=".45" stopColor="#39FF14" stopOpacity=".35" />
          <stop offset="1" stopColor="#003B20" stopOpacity=".2" />
        </radialGradient>
      </defs>
      <circle cx="80" cy="80" r="46" fill="url(#pl)" stroke="#39FF14" strokeOpacity=".7" />
      {[-30, -15, 0, 15, 30].map((y) => (
        <ellipse key={y} cx="80" cy={80 + y} rx={Math.sqrt(46 * 46 - y * y)} ry="4" fill="none" stroke="#39FF14" strokeOpacity=".35" />
      ))}
      {[-30, 0, 30].map((x) => (
        <ellipse key={x} cx={80 + x / 3} cy="80" rx={Math.abs(30 - Math.abs(x)) + 8} ry="46" fill="none" stroke="#39FF14" strokeOpacity=".3" />
      ))}
      <g className="orb-spin">
        <ellipse cx="80" cy="80" rx="76" ry="16" transform="rotate(-20 80 80)" fill="none" stroke="#C8FF45" strokeWidth="2" />
      </g>
    </svg>
  );
}

/** Animated wave used under the AI summary. */
export function Wave() {
  return (
    <svg className="wave" viewBox="0 0 400 60" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id="wv" x1="0" x2="1">
          <stop offset="0" stopColor="#39FF14" stopOpacity=".1" />
          <stop offset=".5" stopColor="#39FF14" />
          <stop offset="1" stopColor="#C8FF45" stopOpacity=".3" />
        </linearGradient>
      </defs>
      <path d="M0 45 C40 45 50 20 90 30 S150 55 190 35 S250 5 290 30 S350 50 440 25" fill="none" stroke="url(#wv)" strokeWidth="2" />
      <path d="M0 50 C50 50 70 35 110 40 S170 58 210 45 S280 20 320 38 S380 52 440 40" fill="none" stroke="#39FF14" strokeOpacity=".3" strokeWidth="1.2" />
    </svg>
  );
}

/** GitHub mark (lucide no longer ships brand icons). */
export function Github({ size = 20, style, ...rest }: { size?: number; style?: React.CSSProperties; 'aria-hidden'?: boolean | 'true' }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" style={style} {...rest}>
      <path d="M12 .5C5.65.5.5 5.65.5 12a11.5 11.5 0 0 0 7.86 10.92c.58.1.79-.25.79-.56v-2c-3.2.7-3.88-1.37-3.88-1.37-.52-1.33-1.28-1.69-1.28-1.69-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.7 1.26 3.36.96.1-.75.4-1.26.73-1.55-2.55-.29-5.24-1.28-5.24-5.69 0-1.26.45-2.29 1.19-3.1-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.77 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.84 1.19 3.1 0 4.42-2.69 5.39-5.26 5.68.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.5 11.5 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z" />
    </svg>
  );
}
