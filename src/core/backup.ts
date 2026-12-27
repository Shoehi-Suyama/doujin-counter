import type { AppData, Component, Product, Rect, Sale, SaleEvent } from './types';
import { findFree, inBounds, overlaps } from './layout';

const APP = 'doujin-counter';
/** 2: セット販売を追加。1 も読み込める */
const VERSION = 2;

interface Count {
  eventId: string;
  productId: string;
  qty: number;
  amount: number;
}

/** 商品ごとの販売数。復元時に履歴から数え直した値と突き合わせ、破損を検出する */
function countsOf(sales: Sale[]): Count[] {
  const m = new Map<string, Count>();
  for (const s of sales) {
    if (s.canceledAt !== null) continue;
    const key = JSON.stringify([s.eventId, s.productId]);
    const c = m.get(key) ?? { eventId: s.eventId, productId: s.productId, qty: 0, amount: 0 };
    c.qty += s.qty;
    c.amount += s.price * s.qty;
    m.set(key, c);
  }
  return [...m.values()];
}

export const createBackup = (data: AppData, now: number) =>
  JSON.stringify(
    { app: APP, version: VERSION, exportedAt: now, data, counts: countsOf(data.sales) },
    null,
    1,
  );

export class BackupError extends Error {}

const fail = (msg: string): never => {
  throw new BackupError(msg);
};
const broken = (what: string): never => fail(`バックアップが破損しています（${what}）。復元は行っていません。`);

type Obj = Record<string, unknown>;
const obj = (v: unknown, what: string): Obj =>
  typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Obj) : broken(what);
const arr = (v: unknown, what: string): unknown[] => (Array.isArray(v) ? v : broken(what));
const str = (v: unknown, what: string): string => (typeof v === 'string' ? v : broken(what));
const id = (v: unknown, what: string): string => str(v, what) || broken(what);
const int = (v: unknown, what: string): number =>
  typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 ? v : broken(what);
const unique = (ids: (string | number)[], what: string) => {
  if (new Set(ids).size !== ids.length) broken(what);
};

function rect(v: unknown): Rect | null {
  if (v === null) return null;
  const o = obj(v, 'ボタンの配置');
  const [x, y, w, h] = ['x', 'y', 'w', 'h'].map((k) => int(o[k], 'ボタンの配置'));
  const r = { x, y, w, h };
  return inBounds(r) ? r : broken('ボタンの配置');
}

function components(v: unknown): Component[] {
  const list = arr(v, 'セットの構成').map((x) => {
    const o = obj(x, 'セットの構成');
    return { productId: id(o.productId, 'セットの構成'), qty: int(o.qty, 'セットの構成') || broken('セットの構成') };
  });
  unique(list.map((c) => c.productId), 'セットの構成');
  return list;
}

export function parseBackup(text: string): { data: AppData; exportedAt: number } {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    fail('ファイルを読み取れません。JSON形式ではないか、途中で切れています。');
  }
  if (typeof raw !== 'object' || raw === null || (raw as Obj).app !== APP)
    fail('このアプリのバックアップファイルではありません。');
  const root = raw as Obj;
  if (root.version !== 1 && root.version !== VERSION) fail('対応していない形式のバックアップです。');
  const exportedAt = int(root.exportedAt, '作成日時');
  const d = obj(root.data, 'データ本体');

  const products = arr(d.products, '商品情報').map((v): Product => {
    const o = obj(v, '商品情報');
    const color = str(o.color, '表示色');
    if (!/^#[0-9a-f]{6}$/i.test(color)) broken('表示色');
    if (typeof o.visible !== 'boolean') broken('商品情報');
    return {
      id: id(o.id, '商品情報'),
      name: id(o.name, '商品名'),
      price: int(o.price, '販売価格'),
      category: str(o.category, 'カテゴリ'),
      color,
      order: int(o.order, '表示順'),
      visible: o.visible as boolean,
      // 在庫機能の追加前に作られたバックアップには項目がない
      stockTotal: o.stockTotal == null ? null : int(o.stockTotal, '在庫数'),
      components: o.components == null ? [] : components(o.components),
      layout: rect(o.layout),
    };
  });
  const events = arr(d.events, 'イベント情報').map((v): SaleEvent => {
    const o = obj(v, 'イベント情報');
    return {
      id: id(o.id, 'イベント情報'),
      name: str(o.name, 'イベント情報'),
      date: str(o.date, 'イベント情報'),
      createdAt: int(o.createdAt, 'イベント情報'),
    };
  });
  const eventIds = new Set(events.map((e) => e.id));
  const sales = arr(d.sales, '販売履歴').map((v): Sale => {
    const o = obj(v, '販売履歴');
    const eventId = id(o.eventId, '販売履歴');
    if (!eventIds.has(eventId)) broken('販売履歴のイベント');
    return {
      id: id(o.id, '販売履歴'),
      seq: int(o.seq, '販売履歴'),
      eventId,
      productId: id(o.productId, '販売履歴'),
      name: str(o.name, '販売履歴'),
      price: int(o.price, '販売履歴の価格'),
      qty: int(o.qty, '販売履歴の数量'),
      at: int(o.at, '販売時刻'),
      canceledAt: o.canceledAt === null ? null : int(o.canceledAt, '取消時刻'),
      ...(o.components == null ? {} : { components: components(o.components) }),
    };
  });
  const currentEventId = id(d.currentEventId, '現在のイベント');
  if (!eventIds.has(currentEventId)) broken('現在のイベント');
  unique(products.map((p) => p.id), '商品の重複');
  const singles = new Set(products.filter((p) => !p.components.length).map((p) => p.id));
  if (products.some((p) => p.components.some((c) => !singles.has(c.productId)))) broken('セットの構成');
  unique(events.map((e) => e.id), 'イベントの重複');
  unique(sales.map((s) => s.id), '販売履歴の重複');
  unique(sales.map((s) => s.seq), '販売履歴の順序');

  const normalize = (counts: unknown[]) =>
    counts
      .map((v) => {
        const o = obj(v, '販売数');
        return JSON.stringify([o.eventId, o.productId, o.qty, o.amount]);
      })
      .sort()
      .join();
  if (normalize(arr(root.counts, '販売数')) !== normalize(countsOf(sales)))
    broken('販売数と販売履歴が一致しません');

  sales.sort((a, b) => a.seq - b.seq);
  products.sort((a, b) => a.order - b.order);
  // 表示中のボタンが重なっていたら空き場所へ逃がす
  const placed: Rect[] = [];
  for (const p of products) {
    if (!p.visible) continue;
    if (!p.layout || placed.some((r) => overlaps(r, p.layout!))) p.layout = findFree(placed);
    placed.push(p.layout);
  }
  return { data: { products, events, sales, currentEventId }, exportedAt };
}
