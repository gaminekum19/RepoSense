import { useEffect, useRef } from 'react';
import { Decrypt, reducedMotion } from './fx';
import { Stepper } from './Stepper';
import type { Stage } from '../lib/pipeline';

const STAGE_TEXT: Record<string, string> = {
  link: 'NEURAL BREACH · LINK VALIDATION',
  scan: 'CYBER WORMHOLE · SCANNING REPOSITORY',
  decode: 'QUANTUM DECRYPTION · DECODING STRUCTURE',
  intel: 'CODE STORM · GENERATING INTELLIGENCE',
  done: 'ACCESS GRANTED',
};

/**
 * Full-screen scanning sequence.
 * Canvas layers: Cyber Wormhole tunnel + Code Storm of the repo's real file paths.
 * SVG layer: Neural Breach lightning lines.
 */
export function ScanOverlay({
  stage,
  logs,
  paths,
  title,
  leaving,
  onCancel,
}: {
  stage: Stage;
  logs: string[];
  paths: string[];
  title: string;
  leaving: boolean;
  onCancel: () => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const pathsRef = useRef<string[]>(paths);
  const stageRef = useRef<Stage>(stage);
  pathsRef.current = paths;
  stageRef.current = stage;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onCancel();
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [onCancel]);

  useEffect(() => {
    const c = ref.current!;
    const ctx = c.getContext('2d')!;
    let W = 0;
    let H = 0;
    const dpr = Math.min(2, devicePixelRatio || 1);
    const resize = () => {
      W = c.clientWidth;
      H = c.clientHeight;
      c.width = W * dpr;
      c.height = H * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    addEventListener('resize', resize);
    const still = reducedMotion();

    const COL = 160;
    const drops = Array.from({ length: Math.ceil(W / COL) + 1 }, (_, i) => ({ x: i * COL + Math.random() * 40, y: Math.random() * -H, v: 1.2 + Math.random() * 2.2, txt: '' }));
    const rings = Array.from({ length: 22 }, (_, i) => ({ z: i / 22 }));
    let t = 0;
    let raf = 0;
    const fallback = 'src/index.ts lib/core.js package.json README.md api/routes.py components/App.tsx'.split(' ');

    const frame = () => {
      t++;
      const sp = stageRef.current;
      const boost = sp === 'intel' ? 2.2 : sp === 'decode' ? 1.5 : 1;
      ctx.fillStyle = 'rgba(2,4,2,0.28)';
      ctx.fillRect(0, 0, W, H);

      // Cyber Wormhole
      const cx = W / 2;
      const cy = H / 2;
      for (const r of rings) {
        r.z += 0.0035 * boost;
        if (r.z > 1) r.z -= 1;
        const s = Math.pow(r.z, 2.4);
        const rad = 12 + s * Math.max(W, H) * 0.85;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(t * 0.002 * boost + r.z * 2.5);
        ctx.scale(1, 0.62);
        ctx.beginPath();
        const sides = 10;
        for (let k = 0; k <= sides; k++) {
          const a = (k / sides) * Math.PI * 2;
          const px = Math.cos(a) * rad;
          const py = Math.sin(a) * rad;
          if (k) ctx.lineTo(px, py);
          else ctx.moveTo(px, py);
        }
        ctx.strokeStyle = `rgba(57,255,20,${0.05 + s * 0.4})`;
        ctx.lineWidth = 0.6 + s * 2;
        ctx.stroke();
        ctx.restore();
      }

      // Code Storm (real file paths from the repo once the tree arrives)
      const pool = pathsRef.current.length ? pathsRef.current : fallback;
      ctx.font = '12px "JetBrains Mono", monospace';
      for (const d of drops) {
        if (!d.txt || d.y > H + 40) {
          d.txt = pool[(Math.random() * pool.length) | 0];
          d.y = -20 - Math.random() * 200;
          d.v = 1.2 + Math.random() * 2.2;
        }
        d.y += d.v * boost * 2.2;
        const chars = d.txt.slice(-26);
        for (let k = 0; k < chars.length; k++) {
          const yy = d.y - k * 15;
          if (yy < -10 || yy > H + 10) continue;
          ctx.fillStyle = k === 0 ? 'rgba(244,244,240,0.95)' : `rgba(57,255,20,${0.65 - (k / chars.length) * 0.6})`;
          ctx.fillText(chars[chars.length - 1 - k], d.x, yy);
        }
      }
      if (!still) raf = requestAnimationFrame(frame);
    };
    frame();
    return () => {
      cancelAnimationFrame(raf);
      removeEventListener('resize', resize);
    };
  }, []);

  return (
    <div className={`scan ${leaving ? 'out' : ''}`} role="dialog" aria-modal="true" aria-label="Analyzing repository">
      <canvas ref={ref} aria-hidden="true" />
      {stage === 'link' && <NeuralBreach />}
      <div className="scan-panel">
        <div className="scan-stage">{STAGE_TEXT[stage] ?? 'INITIALISING'}</div>
        <h2>
          <Decrypt text={title} />
        </h2>
        <Stepper stage={stage} />
        <div className="scan-log" aria-live="polite">
          {logs.slice(-6).map((l, i) => (
            <div key={logs.length - 6 + i}>{l}</div>
          ))}
        </div>
        <button className="btn ghost scan-cancel" onClick={onCancel}>
          Cancel <span className="dim mono">esc</span>
        </button>
      </div>
    </div>
  );
}

/** Neural Breach: branching lightning that cracks the screen open. */
function NeuralBreach() {
  const bolts = Array.from({ length: 7 }, (_, i) => {
    let x = 50;
    let y = 50;
    const a = (i / 7) * Math.PI * 2 + Math.random() * 0.5;
    let d = `M ${x} ${y}`;
    for (let k = 0; k < 9; k++) {
      x += Math.cos(a) * 6 + (Math.random() - 0.5) * 5;
      y += Math.sin(a) * 6 + (Math.random() - 0.5) * 5;
      d += ` L ${x.toFixed(1)} ${y.toFixed(1)}`;
    }
    return d;
  });
  return (
    <svg className="breach-lines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      {bolts.map((d, i) => (
        <path key={i} d={d} fill="none" stroke="#39FF14" strokeWidth="0.25" vectorEffect="non-scaling-stroke" style={{ filter: 'drop-shadow(0 0 4px #39FF14)', strokeDasharray: 200, strokeDashoffset: 200, animation: `breach ${0.5 + i * 0.07}s ease-out forwards` }} />
      ))}
      <style>{`@keyframes breach{to{stroke-dashoffset:0;opacity:.2}}`}</style>
    </svg>
  );
}
