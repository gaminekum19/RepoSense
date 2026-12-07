import { useMemo } from 'react';
import { Book, Cpu, Database, FlaskConical, Globe, Layers, Monitor, Server, Terminal, Wrench, type LucideIcon } from 'lucide-react';
import type { ArchEdge, ArchNode, LayerKind } from '../lib/types';

export const LAYER_ICON: Record<LayerKind, LucideIcon> = {
  client: Monitor,
  api: Server,
  core: Cpu,
  data: Database,
  ml: Layers,
  cli: Terminal,
  infra: Wrench,
  tests: FlaskConical,
  docs: Book,
  external: Globe,
};

export function Ring({ value, size = 150 }: { value: number; size?: number }) {
  const r = 64;
  const c = 2 * Math.PI * r;
  return (
    <div className="ring" style={{ width: size, height: size }}>
      <div className="pulse" />
      <svg viewBox="0 0 150 150" aria-hidden="true">
        <defs>
          <linearGradient id="rg" x1="0" x2="1" y1="0" y2="1">
            <stop offset="0" stopColor="#C8FF45" />
            <stop offset="1" stopColor="#39FF14" />
          </linearGradient>
        </defs>
        <circle cx="75" cy="75" r={r} fill="none" stroke="rgba(57,255,20,.12)" strokeWidth="9" />
        <circle
          cx="75"
          cy="75"
          r={r}
          fill="none"
          stroke="url(#rg)"
          strokeWidth="9"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - value / 100)}
          style={{ filter: 'drop-shadow(0 0 8px #39FF14)', transition: 'stroke-dashoffset 1.4s cubic-bezier(.3,0,.2,1)' }}
        >
          <animate attributeName="stroke-dashoffset" from={c} to={c * (1 - value / 100)} dur="1.4s" fill="freeze" />
        </circle>
      </svg>
      <div className="val">
        <b>{value}</b>
        <span>/100</span>
      </div>
    </div>
  );
}

export function Radar({ series, size = 260 }: { series: { label: string; color: string; values: { axis: string; value: number }[] }[]; size?: number }) {
  const axes = series[0]?.values.map((v) => v.axis) ?? [];
  const cx = 150;
  const cy = 130;
  const R = 92;
  const pt = (i: number, v: number) => {
    const a = (i / axes.length) * Math.PI * 2 - Math.PI / 2;
    return [cx + Math.cos(a) * R * (v / 100), cy + Math.sin(a) * R * (v / 100)];
  };
  return (
    <svg className="radar" viewBox="0 0 300 260" style={{ height: size }} role="img" aria-label={`Radar chart: ${series.map((s) => `${s.label} ${s.values.map((v) => `${v.axis} ${v.value}`).join(', ')}`).join('; ')}`}>
      {[25, 50, 75, 100].map((l) => (
        <polygon key={l} points={axes.map((_, i) => pt(i, l).join(',')).join(' ')} fill="none" stroke="rgba(57,255,20,.14)" />
      ))}
      {axes.map((a, i) => {
        const [x, y] = pt(i, 100);
        const [lx, ly] = pt(i, 122);
        return (
          <g key={a}>
            <line x1={cx} y1={cy} x2={x} y2={y} stroke="rgba(57,255,20,.12)" />
            <text x={lx} y={ly + 4} textAnchor={Math.abs(lx - cx) < 8 ? 'middle' : lx > cx ? 'start' : 'end'}>
              {a}
            </text>
          </g>
        );
      })}
      {series.map((s, si) => (
        <g key={s.label}>
          <polygon
            points={s.values.map((v, i) => pt(i, Math.max(4, v.value)).join(',')).join(' ')}
            fill={s.color}
            fillOpacity={0.16}
            stroke={s.color}
            strokeWidth="2"
            style={{ filter: `drop-shadow(0 0 6px ${s.color})`, transformOrigin: `${cx}px ${cy}px`, animation: `node-in .9s ${si * 0.2}s cubic-bezier(.3,1.4,.5,1) both` }}
          />
          {s.values.map((v, i) => {
            const [x, y] = pt(i, Math.max(4, v.value));
            return <circle key={i} cx={x} cy={y} r="3" fill={s.color} />;
          })}
        </g>
      ))}
    </svg>
  );
}

export function Sparkline({ data }: { data: number[] }) {
  const max = Math.max(1, ...data);
  const w = 300;
  const h = 70;
  const pts = data.map((v, i) => [(i / Math.max(1, data.length - 1)) * w, h - 6 - (v / max) * (h - 16)]);
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ');
  return (
    <svg className="spark-svg" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" role="img" aria-label={`Commits per week over the last 12 weeks: ${data.join(', ')}`}>
      <defs>
        <linearGradient id="sf" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#39FF14" stopOpacity=".35" />
          <stop offset="1" stopColor="#39FF14" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${d} L${w} ${h} L0 ${h}Z`} fill="url(#sf)" />
      <path d={d} fill="none" stroke="#39FF14" strokeWidth="2" vectorEffect="non-scaling-stroke" style={{ filter: 'drop-shadow(0 0 4px #39FF14)' }} />
    </svg>
  );
}

/* ----------------------------------------------------- architecture graph */

const COLS: Record<LayerKind, number> = { client: 0, cli: 0, api: 1, core: 2, data: 3, ml: 3, external: 3, tests: -1, infra: -1, docs: -1 };

export function ArchGraph({ nodes, edges, selected, onSelect }: { nodes: ArchNode[]; edges: ArchEdge[]; selected: string | null; onSelect: (id: string) => void }) {
  const layout = useMemo(() => {
    const W = 820;
    const NW = 158;
    const NH = 64;
    const main = nodes.filter((n) => COLS[n.kind] >= 0);
    const support = nodes.filter((n) => COLS[n.kind] < 0);
    const usedCols = [...new Set(main.map((n) => COLS[n.kind]))].sort();
    const colX = (c: number) => {
      const idx = usedCols.indexOf(c);
      const n = usedCols.length;
      return n === 1 ? W / 2 : 90 + (idx * (W - 180)) / (n - 1);
    };
    const pos: Record<string, { x: number; y: number }> = {};
    for (const c of usedCols) {
      const inCol = main.filter((n) => COLS[n.kind] === c);
      inCol.forEach((n, i) => {
        const span = 200;
        const y = inCol.length === 1 ? 125 : 125 - span / 2 + (i * span) / (inCol.length - 1);
        pos[n.id] = { x: colX(c), y };
      });
    }
    support.forEach((n, i) => {
      pos[n.id] = { x: support.length === 1 ? W / 2 : 150 + (i * (W - 300)) / (support.length - 1), y: 305 };
    });
    return { W, NW, NH, pos };
  }, [nodes]);

  const { W, NW, NH, pos } = layout;
  const pathFor = (e: ArchEdge) => {
    const a = pos[e.from];
    const b = pos[e.to];
    if (!a || !b) return '';
    if (Math.abs(a.y - b.y) > 120 && (a.y > 250 || b.y > 250)) {
      // vertical connection from support row
      const y1 = a.y > b.y ? a.y - NH / 2 : a.y + NH / 2;
      const y2 = a.y > b.y ? b.y + NH / 2 : b.y - NH / 2;
      return `M${a.x} ${y1} C${a.x} ${(y1 + y2) / 2} ${b.x} ${(y1 + y2) / 2} ${b.x} ${y2}`;
    }
    const dir = b.x >= a.x ? 1 : -1;
    const x1 = a.x + (dir * NW) / 2;
    const x2 = b.x - (dir * NW) / 2;
    if (Math.abs(a.x - b.x) < 5) {
      const y1 = a.y + (b.y > a.y ? NH / 2 : -NH / 2);
      const y2 = b.y - (b.y > a.y ? NH / 2 : -NH / 2);
      return `M${a.x} ${y1} L${b.x} ${y2}`;
    }
    const mx = (x1 + x2) / 2;
    return `M${x1} ${a.y} C${mx} ${a.y} ${mx} ${b.y} ${x2} ${b.y}`;
  };

  return (
    <svg className="arch-svg" viewBox={`0 0 ${W} 350`} role="img" aria-label={`Architecture map: ${edges.map((e) => `${e.from} ${e.label} ${e.to}`).join('; ')}`}>
      {edges.map((e, i) => {
        const d = pathFor(e);
        if (!d) return null;
        const hl = selected && (e.from === selected || e.to === selected);
        const a = pos[e.from];
        const b = pos[e.to];
        return (
          <g key={i}>
            <path id={`edge-${i}`} d={d} className={`arch-edge ${hl ? 'hl' : ''}`} />
            <circle r="3.2" fill="#C8FF45" style={{ filter: 'drop-shadow(0 0 4px #39FF14)' }}>
              <animateMotion dur={`${2 + (i % 3) * 0.5}s`} repeatCount="indefinite">
                <mpath href={`#edge-${i}`} />
              </animateMotion>
            </circle>
            {a && b && Math.abs(a.y - b.y) < 120 && Math.abs(a.x - b.x) > 5 && (
              <text className="arch-label" x={(a.x + b.x) / 2} y={Math.min(a.y, b.y) - NH / 2 - 8} textAnchor="middle">
                {e.label}
              </text>
            )}
          </g>
        );
      })}
      {nodes.map((n, i) => {
        const p = pos[n.id];
        if (!p) return null;
        const Icon = LAYER_ICON[n.kind];
        return (
          <g
            key={n.id}
            className={`arch-node ${selected === n.id ? 'sel' : ''}`}
            style={{ ['--d' as string]: i }}
            transform={`translate(${p.x - NW / 2} ${p.y - NH / 2})`}
            onClick={() => onSelect(n.id)}
            onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onSelect(n.id)}
            tabIndex={0}
            role="button"
            aria-label={`${n.label}, ${n.fileCount} files`}
          >
            <rect width={NW} height={NH} rx="14" />
            <foreignObject x="12" y="12" width="22" height="22">
              <Icon size={20} color="#39FF14" />
            </foreignObject>
            <text x="42" y="28">
              {n.label}
            </text>
            <text x="42" y="46" className="sub">
              {n.fileCount ? `${n.fileCount.toLocaleString()} files` : n.techs[0] ?? 'detected'}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
