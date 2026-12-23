import { tagSpot } from './feedLayout.js';
import { describe, expect, it } from 'vitest';
import {
  cleanCrop,
  containHeight,
  coverOf,
  cropShare,
  dragCrop,
  filterPosts,
  formatIndex,
  handicapBadge,
  mediaFit,
  nearby,
  parseIndex,
  progressOf,
  shortAgo,
  stripColor,
  zoomCrop,
} from './feedLayout.js';

const phone = [393, 760]; // a feed post on an iPhone 15

describe('mediaFit', () => {
  it('fills the screen with vertical videos, never letterboxed', () => {
    expect(mediaFit({ width: 720, height: 1280, kind: 'video' }, ...phone)).toBe('cover');
    expect(mediaFit({ width: 1080, height: 1440, kind: 'video' }, ...phone)).toBe('cover');
    expect(mediaFit({ width: 1080, height: 1080, kind: 'video' }, ...phone)).toBe('cover');
  });
  it('keeps the whole frame of landscape videos', () => {
    expect(mediaFit({ width: 1280, height: 720, kind: 'video' }, ...phone)).toBe('contain');
  });
  it('a video of unknown size fills (it is almost always a vertical phone clip)', () => {
    expect(mediaFit({ kind: 'video' }, ...phone)).toBe('cover');
  });
  it('fills with tall photos, keeps 3:4 / square / wide photos whole', () => {
    expect(mediaFit({ width: 1080, height: 1920, kind: 'photo' }, ...phone)).toBe('cover');
    expect(mediaFit({ width: 1080, height: 1440, kind: 'photo' }, ...phone)).toBe('contain');
    expect(mediaFit({ width: 1000, height: 1000, kind: 'photo' }, ...phone)).toBe('contain');
    expect(mediaFit({ width: 1600, height: 900, kind: 'photo' }, ...phone)).toBe('contain');
    expect(mediaFit({ kind: 'photo' }, ...phone)).toBe('contain');
  });
  it('crop share', () => {
    expect(cropShare(1, 1)).toBe(0);
    expect(cropShare(2, 1)).toBeCloseTo(0.5);
    expect(cropShare(0.5, 1)).toBeCloseTo(0.5);
  });
  it('contain height fits the width and never passes the box', () => {
    expect(containHeight({ width: 1600, height: 900 }, 400, 800)).toBe(225);
    expect(containHeight({ width: 900, height: 3000 }, 400, 800)).toBe(800);
    expect(containHeight({}, 400, 800)).toBe(800);
  });
});

describe('feed helpers', () => {
  it('stripColor averages and darkens, skipping see-through pixels', () => {
    expect(stripColor([200, 100, 0, 255, 0, 100, 200, 255, 9, 9, 9, 0], 0.5)).toBe('rgb(50 50 50)');
    expect(stripColor([0, 0, 0, 0])).toBe(null);
  });
  it('shortAgo', () => {
    const now = Date.parse('2026-12-19T12:00:00Z');
    expect(shortAgo('2026-12-19T11:59:30Z', now)).toBe('now');
    expect(shortAgo('2026-12-19T11:15:00Z', now)).toBe('45m');
    expect(shortAgo('2026-12-19T10:00:00Z', now)).toBe('2h');
    expect(shortAgo('2026-12-16T12:00:00Z', now)).toBe('3d');
    expect(shortAgo('2026-12-01T12:00:00Z', now)).toBe('2w');
  });
  it('filters by media kind', () => {
    const posts = [
      { id: 1, media: [{ kind: 'video' }] },
      { id: 2, media: [{ kind: 'photo' }, { kind: 'video' }] },
      { id: 3, media: [{ kind: 'photo' }] },
      { id: 4, media: [] },
    ];
    expect(filterPosts(posts, 'all')).toBe(posts);
    expect(filterPosts(posts, 'video').map((p) => p.id)).toEqual([1, 2]);
    expect(filterPosts(posts, 'photo').map((p) => p.id)).toEqual([2, 3]);
  });
  it('loads only the posts around the one on screen', () => {
    expect([0, 1, 2, 3, 4, 5].filter((i) => nearby(i, 2))).toEqual([1, 2, 3, 4]);
    expect([0, 1, 2, 3].filter((i) => nearby(i, 0))).toEqual([0, 1, 2]);
  });
  it('progress', () => {
    expect(progressOf(5, 10)).toBe(0.5);
    expect(progressOf(12, 10)).toBe(1);
    expect(progressOf(3, NaN)).toBe(0);
  });
});

describe('cover crop', () => {
  it('cleans saved values', () => {
    expect(cleanCrop(null)).toEqual({ x: 50, y: 50, zoom: 1 });
    expect(cleanCrop({ x: -5, y: 140, zoom: 9 })).toEqual({
      x: 0,
      y: 100,
      zoom: 4,
    });
    expect(cleanCrop({ x: '30', y: 'a', zoom: 0.2 })).toEqual({
      x: 30,
      y: 50,
      zoom: 1,
    });
  });
  it('dragging right shows more of the left side', () => {
    // A 3:2 photo in a 400 × 180 box covers at 400 × 266.7: 86.7 px spare height, none sideways.
    const c = dragCrop({ x: 50, y: 50, zoom: 1 }, 40, 20, 400, 180, 1.5);
    expect(c.x).toBe(50);
    expect(c.y).toBeCloseTo(50 - (20 / 86.67) * 100, 1);
    // Zoomed in, sideways moves too.
    const z = dragCrop({ x: 50, y: 50, zoom: 2 }, 40, 0, 400, 180, 1.5);
    expect(z.x).toBeCloseTo(40);
    expect(dragCrop({ x: 2, y: 50, zoom: 2 }, 400, 0, 400, 180, 1.5).x).toBe(0);
  });
  it('pinch zoom stays between 1 and 4', () => {
    expect(zoomCrop({ zoom: 1 }, 1.5).zoom).toBe(1.5);
    expect(zoomCrop({ zoom: 3 }, 2).zoom).toBe(4);
    expect(zoomCrop({ zoom: 1.2 }, 0.5).zoom).toBe(1);
  });
  it('picks the photo, a Scribble background, or the default flag', () => {
    expect(coverOf({ coverPath: 'u/cover.jpg', coverCrop: { x: 10 } })).toEqual({
      kind: 'photo',
      path: 'u/cover.jpg',
      crop: { x: 10, y: 50, zoom: 1 },
    });
    expect(coverOf({ coverStyle: 'pine' })).toEqual({
      kind: 'style',
      style: 'pine',
    });
    expect(coverOf({ coverStyle: 'nope' })).toEqual({
      kind: 'style',
      style: 'flag',
    });
    expect(coverOf(null)).toEqual({ kind: 'style', style: 'flag' });
  });
});

describe('handicap badge', () => {
  it('shows the real index, never a made-up one', () => {
    expect(handicapBadge({ index: 6.9, mine: false })).toEqual({
      show: true,
      value: '6.9',
      verified: false,
      hidden: false,
    });
    expect(handicapBadge({ index: 0, mine: false })).toMatchObject({
      show: true,
      value: '0.0',
    });
    expect(handicapBadge({ index: null, mine: false })).toEqual({
      show: false,
    });
    expect(handicapBadge({ index: undefined, mine: false })).toEqual({
      show: false,
    });
  });
  it('the owner gets an add option, and sees a hidden one marked hidden', () => {
    expect(handicapBadge({ index: null, mine: true })).toEqual({
      show: true,
      add: true,
    });
    expect(handicapBadge({ index: 12, mine: true, shared: false })).toMatchObject({ value: '12.0', hidden: true });
    expect(handicapBadge({ index: 12, mine: false, shared: false })).toEqual({
      show: false,
    });
  });
  it('plus handicaps', () => {
    expect(formatIndex(-2.1)).toBe('+2.1');
    expect(formatIndex(18)).toBe('18.0');
  });
  it('parses what the golfer types', () => {
    expect(parseIndex('6.9')).toEqual({ value: 6.9 });
    expect(parseIndex('+2.1')).toEqual({ value: -2.1 });
    expect(parseIndex('12,4')).toEqual({ value: 12.4 });
    expect(parseIndex('')).toHaveProperty('error');
    expect(parseIndex('60')).toHaveProperty('error');
    expect(parseIndex('abc')).toHaveProperty('error');
  });
});

describe('tagSpot', () => {
  const spot = tagSpot;
  it('lands on the person whether the photo fills the screen or shows whole', () => {
    expect(spot({ x: 0.5, y: 0.5 }, { width: 1000, height: 500 }, 400, 800)).toEqual({ left: 200, top: 400 });
    // Whole: 400x200 in the middle, so a quarter down the photo is at 350.
    expect(spot({ x: 0.25, y: 0.25 }, { width: 1000, height: 500 }, 400, 800)).toEqual({ left: 100, top: 350 });
    // Filling: 800 tall means 500 wide, 50 cut off each side.
    expect(spot({ x: 0.5, y: 0.25 }, { width: 500, height: 800 }, 400, 800, 'cover')).toEqual({ left: 200, top: 200 });
    expect(spot({ x: 0.4, y: 0.25 }, { width: 500, height: 800 }, 400, 800, 'cover')).toEqual({ left: 150, top: 200 });
  });
  it('keeps names on screen', () => {
    expect(spot({ x: 0, y: 1 }, { width: 400, height: 800 }, 400, 800, 'cover', { top: 100, bottom: 250 })).toEqual({ left: 70, top: 550 });
  });
});
