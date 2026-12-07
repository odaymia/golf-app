import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startHeartbeat } from './usage.js';

const fakeDoc = (state = 'visible') => {
  const listeners = new Set();
  return {
    visibilityState: state,
    addEventListener: (_, fn) => listeners.add(fn),
    removeEventListener: (_, fn) => listeners.delete(fn),
    set(s) {
      this.visibilityState = s;
      listeners.forEach((fn) => fn());
    },
    listeners,
  };
};

describe('time-in-app heartbeat', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('pings right away and once a minute while on screen', () => {
    const rpc = vi.fn(() => Promise.resolve({}));
    const stop = startHeartbeat({ doc: fakeDoc(), nav: { onLine: true }, rpc });
    expect(rpc).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(60_000 * 3);
    expect(rpc).toHaveBeenCalledTimes(4);
    stop();
    vi.advanceTimersByTime(60_000 * 3);
    expect(rpc).toHaveBeenCalledTimes(4);
  });

  it('stops in the background and starts again on return', () => {
    const rpc = vi.fn(() => Promise.resolve({}));
    const doc = fakeDoc();
    const stop = startHeartbeat({ doc, nav: { onLine: true }, rpc });
    doc.set('hidden');
    vi.advanceTimersByTime(60_000 * 5);
    expect(rpc).toHaveBeenCalledTimes(1);
    doc.set('visible');
    expect(rpc).toHaveBeenCalledTimes(2);
    stop();
    expect(doc.listeners.size).toBe(0);
  });

  it('does nothing when opened in the background or offline', () => {
    const rpc = vi.fn(() => Promise.resolve({}));
    startHeartbeat({ doc: fakeDoc('hidden'), nav: { onLine: true }, rpc })();
    const nav = { onLine: false };
    const stop = startHeartbeat({ doc: fakeDoc(), nav, rpc });
    vi.advanceTimersByTime(60_000);
    expect(rpc).not.toHaveBeenCalled();
    nav.onLine = true;
    vi.advanceTimersByTime(60_000);
    expect(rpc).toHaveBeenCalledTimes(1);
    stop();
  });

  it('never throws when the call fails', async () => {
    const stop = startHeartbeat({ doc: fakeDoc(), nav: {}, rpc: () => Promise.reject(new Error('offline')) });
    const stop2 = startHeartbeat({ doc: fakeDoc(), nav: {}, rpc: () => { throw new Error('boom'); } });
    await vi.advanceTimersByTimeAsync(60_000);
    stop();
    stop2();
  });
});
