import { bottomOf, COLS, findFree, inBounds, initialLayouts, moveTile, overlaps, resizeTile, type Corner, type Layouts } from './layout';
import { BackupError, createBackup, parseBackup } from './backup';
import { summaryCsv, historyCsv } from './csv';
import { parsePrice } from './format';
import { COLORS, textOn } from './colors';
import { activeSales, rowsByProduct, sellableSets, totals } from './stats';
import type { AppData, Product, Sale } from './types';

const valid = (l: Layouts) => {
  const r = Object.values(l);
  return r.every(inBounds) && r.every((a, i) => r.every((b, j) => i >= j || !overlaps(a, b)));
};

describe('配置', () => {
  it('初期配置は商品数によらず重ならず、はみ出さない', () => {
    for (let n = 0; n <= 30; n++) expect(valid(initialLayouts(Array.from({ length: n }, (_, i) => `p${i}`)))).toBe(true);
  });
  it('空き場所があればそこへ、なければ最下段へ追加する', () => {
    const l = initialLayouts(['a', 'b', 'c', 'd']);
    const { b, ...rest } = l;
    expect(findFree(Object.values(rest))).toEqual(b);
    expect(findFree(Object.values(l)).y).toBe(bottomOf(Object.values(l)));
  });
  it('同じ大きさのボタンの上に落とすと入れ替わる', () => {
    const l = initialLayouts(['a', 'b', 'c', 'd']);
    const m = moveTile(l, 'a', 5, 1);
    expect(m.a).toEqual(l.b);
    expect(m.b).toEqual(l.a);
  });
  it('ランダムに移動・サイズ変更を繰り返しても重ならず、はみ出さない', () => {
    let seed = 7;
    const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
    let l = initialLayouts(ids);
    for (let i = 0; i < 3000; i++) {
      const id = ids[rnd(ids.length)];
      l = rnd(2)
        ? moveTile(l, id, rnd(20) - 4, rnd(30) - 4)
        : resizeTile(l, id, (['nw', 'ne', 'sw', 'se'] as Corner[])[rnd(4)], rnd(17) - 8, rnd(17) - 8);
      if (!valid(l)) throw new Error(`step ${i}: ${JSON.stringify(l)}`);
    }
  });
  it('サイズ変更は隣のボタンの手前で止まる', () => {
    const l = { a: { x: 0, y: 0, w: 4, h: 4 }, b: { x: 6, y: 0, w: 6, h: 4 } };
    expect(resizeTile(l, 'a', 'se', 8, 3).a).toEqual({ x: 0, y: 0, w: 6, h: 7 });
    expect(resizeTile(l, 'b', 'se', COLS, 0).b.w).toBe(6);
  });
});

const product = (id: string, price: number, order: number): Product => ({
  id, name: id, price, category: '', color: '#c82d19', order, visible: true, stockTotal: order === 0 ? 30 : null, components: [], layout: { x: 0, y: order * 4, w: 6, h: 4 },
});
const sale = (seq: number, productId: string, price: number, canceledAt: number | null = null): Sale => ({
  id: `s${seq}`, seq, eventId: 'e', productId, name: productId, price, qty: 1, at: 1000 * seq, canceledAt,
});
const data = (): AppData => ({
  products: [product('新刊, "A"', 700, 0), product('B', 300, 1), product('C', 100, 2)],
  events: [{ id: 'e', name: '冬コミ', date: '2026-12-30', createdAt: 1 }],
  sales: [sale(1, '新刊, "A"', 500), sale(2, 'B', 300), sale(3, '新刊, "A"', 700), sale(4, 'B', 300, 9000), sale(5, '削除済み', 200)],
  currentEventId: 'e',
});

describe('集計とCSV', () => {
  it('価格変更・取り消し・削除済み商品を正しく扱い、合計と一致する', () => {
    const d = data();
    const active = activeSales(d.sales, 'e');
    const rows = rowsByProduct(active, d.products, true);
    expect(totals(active)).toEqual({ amount: 1700, qty: 4, kinds: 3 });
    expect(rows.map((r) => [r.name, r.price, r.qty, r.amount])).toEqual([
      ['新刊, "A"', 500, 1, 500],
      ['新刊, "A"', 700, 1, 700],
      ['B', 300, 1, 300],
      ['C', 100, 0, 0],
      ['削除済み', 200, 1, 200],
    ]);
    const csv = summaryCsv(rows);
    expect(csv.startsWith('\ufeff商品名,販売価格,販売数,売上金額\r\n"新刊, ""A""",500,1,500\r\n')).toBe(true);
    const sum = csv.trim().split('\r\n').slice(1).reduce((n, line) => n + Number(line.split(',').pop()), 0);
    expect(sum).toBe(1700);
    expect(historyCsv(d.sales)).toContain('取り消し済み');
  });
  it('価格入力は全角やカンマを許し、不正な値を拒否する', () => {
    expect(parsePrice('１,０００円')).toBe(1000);
    expect(parsePrice('0')).toBe(0);
    for (const s of ['', '-5', '1.5', 'abc', '99999999']) expect(parsePrice(s)).toBeNull();
  });
  it('どの表示色でも文字のコントラスト比が4.5以上', () => {
    const lum = (hex: string) => {
      const [r, g, b] = [1, 3, 5].map((i) => {
        const v = parseInt(hex.slice(i, i + 2), 16) / 255;
        return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05;
    };
    for (const c of COLORS) {
      const [a, b] = [lum(c.value), lum(textOn(c.value))];
      expect(Math.max(a, b) / Math.min(a, b)).toBeGreaterThan(4.5);
    }
  });
});

it('販売可能セット数は、必要個数で割った最小の数になる', () => {
  const c = [{ productId: 'a', qty: 2 }, { productId: 'b', qty: 1 }, { productId: 'n', qty: 1 }];
  expect(sellableSets(c, { a: 7, b: 5, n: null })).toBe(3);
  expect(sellableSets(c, { a: 1, b: 5, n: null })).toBe(0);
  expect(sellableSets(c, { a: null, b: null, n: null })).toBeNull();
});

describe('バックアップ', () => {
  it('書き出して読み込むと同じ内容になる', () => {
    expect(parseBackup(createBackup(data(), 123))).toEqual({ data: data(), exportedAt: 123 });
  });
  it('壊れたファイルや別のファイルを拒否する', () => {
    const good = createBackup(data(), 1);
    const edit = (f: (o: any) => void) => {
      const o = JSON.parse(good);
      f(o);
      return JSON.stringify(o);
    };
    const bad = [
      '', 'null', '[]', '{}', good.slice(0, -40),
      edit((o) => (o.version = 99)),
      edit((o) => delete o.data.sales),
      edit((o) => o.data.sales.pop()),
      edit((o) => (o.data.sales[0].price = 5000)),
      edit((o) => (o.data.sales[0].price = '500')),
      edit((o) => (o.data.sales[1].id = 's1')),
      edit((o) => (o.data.currentEventId = 'x')),
      edit((o) => (o.data.products[0].layout.x = 11)),
      edit((o) => (o.data.products[0].color = 'url(x)')),
      edit((o) => (o.data.events = [])),
    ];
    for (const b of bad) expect(() => parseBackup(b)).toThrow(BackupError);
  });
  it('在庫機能の追加前のバックアップも読み込める', () => {
    const o = JSON.parse(createBackup(data(), 1));
    for (const p of o.data.products) { delete p.stockTotal; delete p.components; }
    o.version = 1;
    expect(parseBackup(JSON.stringify(o)).data.products.every((p) => p.stockTotal === null)).toBe(true);
  });
  it('セットの構成も復元し、存在しない単品やセット同士の入れ子は拒否する', () => {
    const d = data();
    const c = [{ productId: d.products[0].id, qty: 2 }, { productId: 'B', qty: 1 }];
    d.products.push({ ...product('セット', 1500, 3), components: c });
    d.sales.push({ ...sale(6, 'セット', 1500), components: c });
    expect(parseBackup(createBackup(d, 1)).data).toEqual(d);
    for (const productId of ['ない', 'セット']) {
      const e = data();
      e.products.push({ ...product('セット', 1500, 3), components: [{ productId, qty: 1 }] });
      expect(() => parseBackup(createBackup(e, 1))).toThrow(BackupError);
    }
  });
  it('重なった配置は読み込み時に直す', () => {
    const d = data();
    d.products[1].layout = { ...d.products[0].layout! };
    const r = parseBackup(createBackup(d, 1)).data.products;
    expect(valid(Object.fromEntries(r.map((p) => [p.id, p.layout!])))).toBe(true);
  });
});
