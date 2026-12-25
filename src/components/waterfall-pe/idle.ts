'use client';
// Runs batches of engine reruns in idle time, one rerun per step, so a slider drag never waits on them.
import { useEffect, useRef, useState } from 'react';
import { facts } from './facts';
import type { Facts } from './facts';
import { modelOf } from './terms';
import type { PEInputs } from './events';

export type Task<T> = Generator<void, T, void>;

/** One full engine run of these inputs, deal events and deal terms included. */
export const run = (a: PEInputs): Facts | null => facts(modelOf(a));

/** A task that is a single engine run. */
export function* once<T>(fn: () => T): Task<T> { const v = fn(); yield; return v; }

type IdleWindow = Window & {
  requestIdleCallback?: (cb: (d: { timeRemaining: () => number; didTimeout: boolean }) => void, o?: { timeout: number }) => number;
  cancelIdleCallback?: (id: number) => void;
};

/**
 * Recomputes the tasks whenever `key` changes, after `delay` ms of quiet. Keeps the previous results on screen
 * (with stale = true) until the new ones are complete.
 */
export function useIdleTasks<T>(key: string, make: () => Task<T>[], delay = 200): { results: T[] | null; stale: boolean } {
  const [state, setState] = useState<{ key: string; results: T[] } | null>(null);
  const makeRef = useRef(make);
  makeRef.current = make;
  useEffect(() => {
    const w = window as IdleWindow;
    let cancelled = false, handle = 0, timer = 0;
    const tasks = makeRef.current();
    const out: T[] = new Array(tasks.length);
    let i = 0;
    const schedule = () => {
      if (w.requestIdleCallback) handle = w.requestIdleCallback(work, { timeout: 600 });
      else timer = window.setTimeout(() => work({ timeRemaining: () => 8, didTimeout: false }), 16);
    };
    const work = (d: { timeRemaining: () => number; didTimeout: boolean }) => {
      if (cancelled) return;
      let steps = 0;
      // On a timeout, do a few steps and yield again rather than block a frame.
      while (i < tasks.length && (d.timeRemaining() > 1 || (d.didTimeout && steps < 4))) {
        const r = tasks[i].next();
        steps++;
        if (r.done) { out[i] = r.value; i++; }
      }
      if (i < tasks.length) schedule();
      else setState({ key, results: out });
    };
    const t0 = window.setTimeout(schedule, delay);
    return () => {
      cancelled = true; clearTimeout(t0); clearTimeout(timer);
      if (handle && w.cancelIdleCallback) w.cancelIdleCallback(handle);
    };
  }, [key, delay]);
  return { results: state?.results ?? null, stale: !state || state.key !== key };
}

export type Solve = { kind: 'value'; x: number } | { kind: 'always' } | { kind: 'never'; hi: number };

/**
 * Smallest x in [lo, hi] where test passes, by bisection on full engine reruns.
 * Every target used here only gets easier with more cash, so the answer is unique.
 */
export function* solve(build: (x: number) => Facts | null, test: (f: Facts) => boolean, lo: number, hi: number, iters = 30): Task<Solve> {
  const ok = (x: number) => { const f = build(x); return !!f && test(f); };
  const top = ok(hi); yield;
  if (!top) return { kind: 'never', hi };
  const bottom = ok(lo); yield;
  if (bottom) return { kind: 'always' };
  for (let n = 0; n < iters; n++) {
    const mid = (lo + hi) / 2;
    if (ok(mid)) hi = mid; else lo = mid;
    yield;
  }
  return { kind: 'value', x: hi };
}
