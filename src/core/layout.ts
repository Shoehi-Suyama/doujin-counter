import type { Rect } from './types';

export const COLS = 12;
export const MIN_W = 3;
export const MIN_H = 3;
export const MAX_H = 20;
export const DEFAULT_W = 6;
export const DEFAULT_H = 4;

export type Layouts = Record<string, Rect>;
export type Corner = 'nw' | 'ne' | 'sw' | 'se';

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);

export const overlaps = (a: Rect, b: Rect) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

export const inBounds = (r: Rect) =>
  r.x >= 0 && r.y >= 0 && r.w >= MIN_W && r.h >= MIN_H && r.h <= MAX_H && r.x + r.w <= COLS;

const isFree = (r: Rect, others: Rect[]) => inBounds(r) && !others.some((o) => overlaps(r, o));

export const bottomOf = (rects: Rect[]) => rects.reduce((m, r) => Math.max(m, r.y + r.h), 0);

/** 上から順に探して最初の空き場所を返す。空きがなければ最下段の下になる */
export function findFree(others: Rect[], w = DEFAULT_W, h = DEFAULT_H): Rect {
  for (let y = 0; ; y++)
    for (let x = 0; x + w <= COLS; x++) {
      const r = { x, y, w, h };
      if (isFree(r, others)) return r;
    }
}

/** 初期配置。商品数が少ないほど1つを大きくする */
export function initialLayouts(ids: string[]): Layouts {
  const w = ids.length <= 3 ? 12 : ids.length <= 8 ? 6 : 4;
  const perRow = COLS / w;
  return Object.fromEntries(
    ids.map((id, i) => [
      id,
      { x: (i % perRow) * w, y: Math.floor(i / perRow) * DEFAULT_H, w, h: DEFAULT_H },
    ]),
  );
}

const othersOf = (layouts: Layouts, ...ids: string[]) =>
  Object.entries(layouts)
    .filter(([k]) => !ids.includes(k))
    .map(([, r]) => r);

/**
 * id を (x, y) へ動かした結果を返す。重なりは決して作らない。
 * 空いていればそこへ、他のボタンの上なら入れ替え、入れ替えられなければ最も近い空き場所へ置く。
 */
export function moveTile(layouts: Layouts, id: string, x: number, y: number): Layouts {
  const from = layouts[id];
  const others = othersOf(layouts, id);
  const to: Rect = { ...from, x: clamp(x, 0, COLS - from.w), y: Math.max(0, y) };
  if (isFree(to, others)) return { ...layouts, [id]: to };

  const cx = to.x + to.w / 2;
  const cy = to.y + to.h / 2;
  const target = Object.keys(layouts).find((k) => {
    const r = layouts[k];
    return k !== id && cx >= r.x && cx <= r.x + r.w && cy >= r.y && cy <= r.y + r.h;
  });
  if (target) {
    const t = layouts[target];
    const rest = othersOf(layouts, id, target);
    const a = { ...from, x: t.x, y: t.y };
    const b = { ...t, x: from.x, y: from.y };
    if (isFree(a, [...rest, b]) && isFree(b, rest)) return { ...layouts, [id]: a, [target]: b };
  }

  let best = from;
  let bestD = Infinity;
  const maxY = Math.max(bottomOf(others), to.y);
  for (let yy = 0; yy <= maxY; yy++)
    for (let xx = 0; xx + from.w <= COLS; xx++) {
      const d = (xx - to.x) ** 2 + (yy - to.y) ** 2;
      if (d < bestD && isFree({ ...from, x: xx, y: yy }, others)) {
        best = { ...from, x: xx, y: yy };
        bestD = d;
      }
    }
  return { ...layouts, [id]: best };
}

/** 角をドラッグした結果を返す。画面端や他のボタンに当たった所で止まる */
export function resizeTile(layouts: Layouts, id: string, corner: Corner, dx: number, dy: number): Layouts {
  const others = othersOf(layouts, id);
  let r = layouts[id];
  const west = corner.endsWith('w');
  const north = corner.startsWith('n');
  let leftX = Math.abs(dx);
  let leftY = Math.abs(dy);
  const sx = Math.sign(dx);
  const sy = Math.sign(dy);
  while (leftX > 0 || leftY > 0) {
    let moved = false;
    if (leftX > 0) {
      leftX--;
      const n = west ? { ...r, x: r.x + sx, w: r.w - sx } : { ...r, w: r.w + sx };
      if (isFree(n, others)) {
        r = n;
        moved = true;
      } else leftX = 0;
    }
    if (leftY > 0) {
      leftY--;
      const n = north ? { ...r, y: r.y + sy, h: r.h - sy } : { ...r, h: r.h + sy };
      if (isFree(n, others)) {
        r = n;
        moved = true;
      } else leftY = 0;
    }
    if (!moved) break;
  }
  return { ...layouts, [id]: r };
}
