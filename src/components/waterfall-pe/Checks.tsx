'use client';
// Every dollar is accounted for: the model's own reconciliation in one line, with each check a click away.
// All of it is the engine's: the checks it runs on every period, and the dollars and cents it distributes.
import type { Model } from '@/lib/waterfall/model.ts';
import type { Facts } from './facts';
import { integrity, tieOut } from './story';
import type { CheckLine } from './story';
import css from './sky.module.css';

function Mark({ state }: { state: CheckLine['state'] }) {
  if (state === 'ok') {
    return (
      <svg width="14" height="14" viewBox="0 0 12 12" aria-hidden="true" style={{ color: 'var(--gp)', flex: 'none' }}>
        <path d="M2 6.3 4.8 9 10 3" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  if (state === 'fail') {
    return (
      <svg width="14" height="14" viewBox="0 0 12 12" aria-hidden="true" style={{ color: 'var(--neg)', flex: 'none' }}>
        <path d="M3 3l6 6M9 3l-6 6" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg width="14" height="14" viewBox="0 0 12 12" aria-hidden="true" style={{ color: 'var(--muted)', flex: 'none' }}>
      <circle cx="6" cy="6" r="2.2" fill="currentColor" />
    </svg>
  );
}

const label: Record<CheckLine['state'], string> = { ok: 'Passed', fail: 'Did not pass', info: 'Note' };

export function Checks({ model, f }: { model: Model; f: Facts }) {
  if (!model.checks) return null;
  const lines = integrity(model, f);
  const failed = lines.filter(l => l.state === 'fail').length;
  const tie = tieOut(f);
  return (
    <section className={css.checks} aria-labelledby="checks-head">
      <h2 id="checks-head" className={css.checksHead} style={failed ? { color: 'var(--neg)' } : undefined}>
        <Mark state={failed ? 'fail' : 'ok'} />
        {failed === 0 ? 'Every dollar is accounted for.' : failed === 1 ? 'One check did not pass.' : `${failed} checks did not pass.`}
      </h2>
      <p className={css.checksSub}>{tie.sum}. {tie.note}</p>
      <details className={`${css.disclose} noPrint mt-3`}>
        <summary className="cursor-pointer text-[13px]">Show the {lines.length} checks the model runs</summary>
        <div className="mt-2">
          {lines.map(l => (
            <div key={l.title} className={css.checkRow}>
              <span className="mt-[2px]" title={label[l.state]}><Mark state={l.state} /><span className={css.srOnly}>{label[l.state]}: </span></span>
              <div>
                <div>{l.title}</div>
                <div className="text-[var(--muted)]">{l.detail}</div>
              </div>
            </div>
          ))}
        </div>
      </details>
    </section>
  );
}
