import { Check, Link2, Search, Sparkles } from 'lucide-react';
import type { Stage } from '../lib/pipeline';

const STEPS = [
  { id: 'link', label: 'Input Link', Icon: Link2 },
  { id: 'scan', label: 'Scanning Repo', Icon: Search },
  { id: 'intel', label: 'Generating Insights', Icon: Sparkles },
  { id: 'done', label: 'Done!', Icon: Check },
] as const;

const ORDER: Record<string, number> = { idle: -1, error: -1, link: 0, scan: 1, decode: 1.5, intel: 2, done: 3 };

export function Stepper({ stage }: { stage: Stage }) {
  const pos = ORDER[stage] ?? -1;
  const width = pos <= 0 ? 0 : Math.min(3, pos) * 25;
  return (
    <div className="stepper" role="list" aria-label="Analysis progress">
      <div className="bar" style={{ width: `${width}%` }} />
      {STEPS.map((s, i) => {
        const on = pos >= i;
        const cur = Math.floor(pos) === i && stage !== 'done';
        return (
          <div key={s.id} className={`step ${on ? 'on' : ''} ${cur ? 'cur' : ''}`} role="listitem" aria-current={cur ? 'step' : undefined}>
            <div className="ic">
              <s.Icon size={19} />
            </div>
            <small>{i + 1}</small>
            <span>{s.id === 'scan' && stage === 'decode' ? 'Decoding Structure' : s.label}</span>
          </div>
        );
      })}
    </div>
  );
}
