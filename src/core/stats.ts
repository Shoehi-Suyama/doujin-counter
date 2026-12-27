import type { Product, Sale } from './types';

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

/** 全イベントを通した商品ごとの有効な販売数 */
export const soldByProduct = (sales: Sale[]) => countByProduct(sales.filter((s) => s.canceledAt === null));

/** 残り在庫。在庫管理なしなら null。登録数より多く売れた場合も 0 とする */
export const remainingOf = (p: Product, sold: Record<string, number>): number | null =>
  p.stockTotal === null ? null : Math.max(0, p.stockTotal - (sold[p.id] ?? 0));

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
