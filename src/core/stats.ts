import type { Component, Product, Sale } from './types';

export interface Totals {
  amount: number;
  qty: number;
  /** 1個以上売れた商品の種類数 */
  kinds: number;
}

export interface Row {
  key: string;
  name: string;
  price: number;
  qty: number;
  amount: number;
}

export const activeSales = (sales: Sale[], eventId: string) =>
  sales.filter((s) => s.eventId === eventId && s.canceledAt === null);

export function totals(active: Sale[]): Totals {
  let amount = 0;
  let qty = 0;
  for (const s of active) {
    amount += s.price * s.qty;
    qty += s.qty;
  }
  return { amount, qty, kinds: new Set(active.map((s) => s.productId)).size };
}

export function countByProduct(active: Sale[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const s of active) out[s.productId] = (out[s.productId] ?? 0) + s.qty;
  return out;
}

export const LOW_STOCK = 10;

export type StockMap = Record<string, number | null>;

/** 全イベントを通して在庫から出ていった数。セットの販売は、構成する単品の数として数える */
export function usedByProduct(sales: Sale[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const s of sales) {
    if (s.canceledAt !== null) continue;
    for (const c of s.components ?? [{ productId: s.productId, qty: 1 }])
      out[c.productId] = (out[c.productId] ?? 0) + c.qty * s.qty;
  }
  return out;
}

/** 在庫から作れるセット数。在庫を管理していない単品は制限にしない。すべて管理なしなら null */
export function sellableSets(components: Component[], stock: StockMap): number | null {
  const limits = components.flatMap((c) => {
    const n = stock[c.productId];
    return n == null ? [] : [Math.floor(n / c.qty)];
  });
  return limits.length ? Math.min(...limits) : null;
}

/** 商品ごとの残り（セットは販売可能数）。在庫管理なしは null。登録数より多く売れた場合も 0 とする */
export function stockMap(products: Product[], sales: Sale[]): StockMap {
  const used = usedByProduct(sales);
  const out: StockMap = {};
  for (const p of products)
    if (!p.components.length) out[p.id] = p.stockTotal === null ? null : Math.max(0, p.stockTotal - (used[p.id] ?? 0));
  for (const p of products) if (p.components.length) out[p.id] = sellableSets(p.components, out);
  return out;
}

export const setsUsing = (products: Product[], id: string) =>
  products.filter((p) => p.components.some((c) => c.productId === id));

/**
 * 商品別集計。途中で価格を変えた商品は価格ごとに行を分けるので、常に 価格×数量＝売上 になる。
 * includeUnsold なら、表示中でまだ売れていない商品も 0 個として並べる。
 */
export function rowsByProduct(active: Sale[], products: Product[], includeUnsold: boolean): Row[] {
  const byId = new Map(products.map((p) => [p.id, p]));
  const rows = new Map<string, Row & { order: number }>();
  for (const s of active) {
    const key = `${s.productId}|${s.price}`;
    const p = byId.get(s.productId);
    const row = rows.get(key) ?? {
      key,
      name: p?.name ?? s.name,
      price: s.price,
      qty: 0,
      amount: 0,
      order: p?.order ?? Infinity,
    };
    row.qty += s.qty;
    row.amount += s.price * s.qty;
    rows.set(key, row);
  }
  if (includeUnsold) {
    const sold = new Set(active.map((s) => s.productId));
    for (const p of products)
      if (p.visible && !sold.has(p.id))
        rows.set(p.id, { key: p.id, name: p.name, price: p.price, qty: 0, amount: 0, order: p.order });
  }
  return [...rows.values()]
    .sort((a, b) => (a.order === b.order ? 0 : a.order < b.order ? -1 : 1))
    .map(({ order: _order, ...row }) => row);
}
