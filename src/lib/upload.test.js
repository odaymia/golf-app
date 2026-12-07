import { describe, expect, it } from 'vitest';
import {
  chunkRanges,
  fileFraction,
  overallProgress,
  progressLabel,
  progressWeight,
  retryable,
  retryDelay,
  runLimited,
  shrunkBytes,
  tusMetadata,
  videoPlan,
  TUS_CHUNK,
} from './upload.js';

const MB = 1024 * 1024;

describe('videoPlan', () => {
  it('shrinks 4K to 720p, keeping the shape', () => {
    expect(videoPlan({ width: 3840, height: 2160, duration: 30, size: 180 * MB })).toEqual({
      shrink: true,
      width: 1280,
      height: 720,
      bitrate: 3_000_000,
    });
  });

  it('keeps portrait videos portrait', () => {
    const p = videoPlan({ width: 1080, height: 1920, duration: 20, size: 40 * MB });
    expect(p).toMatchObject({ shrink: true, width: 720, height: 1280 });
  });

  it('rounds to even sizes', () => {
    const p = videoPlan({ width: 1918, height: 1077, duration: 10, size: 30 * MB });
    expect(p.width % 2).toBe(0);
    expect(p.height % 2).toBe(0);
  });

  it('leaves small, light videos alone', () => {
    expect(videoPlan({ width: 1280, height: 720, duration: 60, size: 20 * MB }).shrink).toBe(false);
    expect(videoPlan({ width: 640, height: 360, duration: 10, size: 1 * MB }).shrink).toBe(false);
  });

  it('shrinks a 720p video recorded at a very high bitrate', () => {
    // 60 MB for 10 s = 50 Mbps
    expect(videoPlan({ width: 1280, height: 720, duration: 10, size: 60 * MB })).toMatchObject({ shrink: true, width: 1280, height: 720 });
  });

  it('shrinks big videos even when the length is unknown', () => {
    expect(videoPlan({ width: 1920, height: 1080, duration: NaN, size: 10 * MB }).shrink).toBe(true);
  });

  it('does nothing without a size', () => {
    expect(videoPlan({ width: 0, height: 0, duration: 5, size: 5 * MB }).shrink).toBe(false);
  });
});

describe('shrunkBytes', () => {
  it('a minute is about 23 MB', () => {
    expect(shrunkBytes(60) / MB).toBeCloseTo(22.4, 0);
  });
});

describe('chunkRanges', () => {
  it('splits into 6 MB pieces with a smaller last one', () => {
    expect(chunkRanges(13 * MB)).toEqual([
      [0, TUS_CHUNK],
      [TUS_CHUNK, 2 * TUS_CHUNK],
      [2 * TUS_CHUNK, 13 * MB],
    ]);
  });
  it('one piece for small files, none for empty ones', () => {
    expect(chunkRanges(100)).toEqual([[0, 100]]);
    expect(chunkRanges(0)).toEqual([]);
  });
});

describe('tusMetadata', () => {
  it('base64-encodes each value and skips empty ones', () => {
    expect(tusMetadata({ bucketName: 'media', objectName: 'u/p/0.mp4', contentType: 'video/mp4', cacheControl: '', x: null })).toBe(
      'bucketName bWVkaWE=,objectName dS9wLzAubXA0,contentType dmlkZW8vbXA0',
    );
  });
  it('handles non-English text', () => {
    expect(tusMetadata({ a: 'é' })).toBe('a w6k=');
  });
});

describe('retries', () => {
  it('waits longer each time, up to 10 s', () => {
    expect([1, 2, 3, 4, 5, 6].map(retryDelay)).toEqual([1000, 2000, 4000, 8000, 10000, 10000]);
  });
  it('retries no-signal and server hiccups, not refusals', () => {
    expect([0, 408, 429, 500, 503].every(retryable)).toBe(true);
    expect([400, 401, 403, 404, 409, 413].some(retryable)).toBe(false);
  });
});

describe('progress', () => {
  it('weights files by size', () => {
    expect(
      overallProgress([
        { weight: 3, fraction: 1 },
        { weight: 1, fraction: 0 },
      ]),
    ).toBe(0.75);
  });
  it('is 0 with nothing, and clamps odd values', () => {
    expect(overallProgress([])).toBe(0);
    expect(overallProgress([{ weight: 1, fraction: 2 }])).toBe(1);
    expect(overallProgress([{ weight: 1, fraction: NaN }])).toBe(0);
  });
  it('a shrunk video spends 40% shrinking', () => {
    expect(fileFraction({ shrinking: true, shrink: 1, upload: 0 })).toBeCloseTo(0.4);
    expect(fileFraction({ shrinking: true, shrink: 1, upload: 0.5 })).toBeCloseTo(0.7);
    expect(fileFraction({ shrinking: false, upload: 0.5 })).toBe(0.5);
  });
  it('videos count by size, photos a little', () => {
    expect(progressWeight({ type: 'video/quicktime', size: 80 * MB })).toBe(80 * MB);
    expect(progressWeight({ type: 'video/mp4', size: 10 })).toBe(1_000_000);
    expect(progressWeight({ type: 'image/jpeg', size: 12 * MB })).toBe(300_000);
  });
  it('labels', () => {
    expect(progressLabel({ fraction: 0.426, stage: 'uploading' })).toBe('Uploading… 42%');
    expect(progressLabel({ fraction: 0.1, stage: 'shrinking' })).toBe('Shrinking video… 10%');
    expect(progressLabel({ fraction: 1, stage: 'saving' })).toBe('Posting…');
  });
});

describe('runLimited', () => {
  const tick = () => new Promise((r) => setTimeout(r, 1));

  it('runs at most `limit` at once and keeps results in order', async () => {
    let running = 0;
    let most = 0;
    const out = await runLimited([1, 2, 3, 4, 5, 6, 7], 3, async (n) => {
      running++;
      most = Math.max(most, running);
      await tick();
      running--;
      return n * 10;
    });
    expect(out).toEqual([10, 20, 30, 40, 50, 60, 70]);
    expect(most).toBe(3);
  });

  it('really runs them together', async () => {
    const started = [];
    await runLimited([1, 2, 3], 3, async (n) => {
      started.push(n);
      await tick();
      expect(started.length).toBe(3);
    });
  });

  it('stops starting new ones after a failure, and waits for running ones', async () => {
    const started = [];
    const finished = [];
    await expect(
      runLimited([1, 2, 3, 4, 5, 6], 2, async (n) => {
        started.push(n);
        await tick();
        if (n === 2) throw new Error('no signal');
        await tick();
        finished.push(n);
      }),
    ).rejects.toThrow('no signal');
    expect(started).not.toContain(6);
    expect(finished).toContain(1); // the one running alongside still finished
  });

  it('handles no items', async () => {
    expect(await runLimited([], 3, async () => 1)).toEqual([]);
  });
});
