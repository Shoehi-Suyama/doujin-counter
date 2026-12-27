import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { activeSales, countByProduct, stockMap, totals } from '../core/stats';
import { parseBackup } from '../core/backup';
import { overlaps } from '../core/layout';
import { closeDb } from './db';
import { createStore, type Store } from './store';

const mem = new Map<string, string>();
// 書き込み途中のまま終えると、次のテストのデータベースに混ざる
afterEach(async () => {
  for (const s of opened.splice(0)) await s.flush();
});
beforeEach(() => {
  closeDb();
  globalThis.indexedDB = new IDBFactory();
  mem.clear();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => void mem.set(k, v),
    removeItem: (k: string) => void mem.delete(k),
  });
});

const input = (name: string, price: number) => ({ name, price, category: '', color: '#c82d19', position: 999 });
const opened: Store[] = [];
const start = async () => {
  const s = createStore();
  opened.push(s);
  await s.init();
  expect(s.get().status).toBe('ready');
  return s;
};
/** アプリの終了と再起動 */
const restart = async (s: Store) => {
  expect(await s.flush()).toBe(true);
  closeDb();
  return start();
};
const sum = (s: Store) => totals(activeSales(s.get().sales, s.get().currentEventId));
const idOf = (s: Store, name: string) => s.get().products.find((p) => p.name === name)!.id;

it('タップで加算、連続取り消し、履歴保持、再起動後の維持', async () => {
  let s = await start();
  s.addProduct(input('A', 500));
  s.addProduct(input('B', 1000));
  s.sell(idOf(s, 'A'));
  s.sell(idOf(s, 'B'));
  s.sell(idOf(s, 'A'));
  expect(sum(s)).toEqual({ amount: 2000, qty: 3, kinds: 2 });
  s.undo();
  s.undo();
  expect(sum(s)).toEqual({ amount: 500, qty: 1, kinds: 1 });
  s = await restart(s);
  expect(sum(s)).toEqual({ amount: 500, qty: 1, kinds: 1 });
  expect(s.get().sales.filter((x) => x.canceledAt !== null)).toHaveLength(2);
  s.undo();
  s.undo();
  expect(sum(s).qty).toBe(0);
});

it('500回の連続タップが欠落も重複もしない', async () => {
  let s = await start();
  s.addProduct(input('A', 300));
  const id = idOf(s, 'A');
  for (let i = 0; i < 500; i++) {
    s.sell(id);
    if (i % 50 === 0) await new Promise((r) => setTimeout(r));
  }
  expect(sum(s)).toEqual({ amount: 150000, qty: 500, kinds: 1 });
  s = await restart(s);
  expect(countByProduct(s.get().sales)[id]).toBe(500);
  expect(new Set(s.get().sales.map((x) => x.seq)).size).toBe(500);
});

it('価格変更と商品削除は過去の記録に影響しない', async () => {
  let s = await start();
  s.addProduct(input('A', 500));
  const id = idOf(s, 'A');
  s.sell(id);
  s.updateProduct(id, input('A改', 800));
  s.sell(id);
  expect(sum(s).amount).toBe(1300);
  s.deleteProduct(id);
  s = await restart(s);
  expect(s.get().products).toEqual([]);
  expect(s.get().sales.map((x) => [x.name, x.price])).toEqual([['A', 500], ['A改', 800]]);
});

it('配置は再起動後も維持され、商品の追加・削除・再表示で他の配置が変わらない', async () => {
  let s = await start();
  for (const n of ['A', 'B', 'C']) s.addProduct(input(n, 100));
  s.saveLayouts({ [idOf(s, 'A')]: { x: 1, y: 9, w: 8, h: 5 } });
  const snap = () => Object.fromEntries(s.get().products.map((p) => [p.name, p.layout]));
  const before = snap();
  s = await restart(s);
  expect(snap()).toEqual(before);
  s.addProduct({ ...input('D', 100), position: 0 });
  expect(snap()).toMatchObject(before);
  s.setVisible(idOf(s, 'B'), false);
  s.addProduct(input('E', 100));
  s.setVisible(idOf(s, 'B'), true);
  const { B: _b, ...rest } = before;
  expect(snap()).toMatchObject(rest);
  const rects = s.get().products.map((p) => p.layout!);
  rects.forEach((a, i) => rects.forEach((b, j) => i < j && expect(overlaps(a, b)).toBe(false)));
  s.deleteProduct(idOf(s, 'C'));
  s = await restart(s);
  expect(s.get().products.map((p) => p.name)).toEqual(['D', 'A', 'B', 'E']);
});

it('保存に失敗しても記録を失わず、復旧後に保存する', async () => {
  let s = await start();
  s.addProduct(input('A', 500));
  await s.flush();
  const err = vi.spyOn(console, 'error').mockImplementation(() => {});
  const real = globalThis.indexedDB;
  closeDb();
  await new Promise((r) => setTimeout(r));
  globalThis.indexedDB = { open: () => { throw new Error('down'); } } as unknown as IDBFactory;
  s.sell(idOf(s, 'A'));
  s.sell(idOf(s, 'A'));
  expect(await s.flush()).toBe(false);
  expect(s.get().save).toBe('retrying');
  expect(sum(s).qty).toBe(2);

  // この状態でアプリが落ちても、控えから復旧する
  const journal = new Map(mem);
  globalThis.indexedDB = real;
  expect(await s.flush()).toBe(true);
  expect(s.get().save).toBe('ok');
  expect(mem.size).toBe(0);
  journal.forEach((v, k) => mem.set(k, v));
  s = await start();
  expect(sum(s)).toEqual({ amount: 1000, qty: 2, kinds: 1 });
  err.mockRestore();
});

it('新しいイベントは0から始まり、過去の記録と商品は残る。リセットは現在のイベントだけ', async () => {
  let s = await start();
  s.addProduct(input('A', 500));
  s.sell(idOf(s, 'A'));
  const first = s.get().currentEventId;
  s.createEvent('夏コミ', '2027-08-14');
  expect(sum(s).qty).toBe(0);
  s.undo();
  s.sell(idOf(s, 'A'));
  s.resetSales();
  s = await restart(s);
  expect(sum(s).qty).toBe(0);
  expect(s.get().events).toHaveLength(2);
  expect(totals(activeSales(s.get().sales, first)).amount).toBe(500);
});

it('バックアップから全データを復元できる', async () => {
  let s = await start();
  s.addProduct(input('A', 500));
  s.sell(idOf(s, 'A'));
  s.sell(idOf(s, 'A'));
  s.undo();
  const text = s.backup();
  const { status: _s, ...before } = s.get();
  await s.flush();
  closeDb();
  globalThis.indexedDB = new IDBFactory();
  s = await start();
  s.addProduct(input('消える', 1));
  await s.restore(parseBackup(text).data);
  s = await restart(s);
  expect(s.get()).toMatchObject(before);
  expect(s.get().products).toHaveLength(1);
});

it('在庫は販売で減り、取り消し・リセットで戻り、編集とイベント切り替えの後も正しい', async () => {
  let s = await start();
  s.addProduct({ ...input('A', 500), stock: 12 });
  s.addProduct(input('管理なし', 100));
  const id = idOf(s, 'A');
  const left = (name = 'A') =>
    stockMap(s.get().products, s.get().sales)[idOf(s, name)];
  expect(left('管理なし')).toBeNull();
  s.sell(id);
  s.sell(id);
  expect(left()).toBe(10);
  s.undo();
  expect(left()).toBe(11);
  s.updateProduct(id, { ...input('A', 600), stock: 3 });
  expect(left()).toBe(3);
  s.updateProduct(id, input('A', 700));
  expect(left()).toBe(3);
  s.createEvent('次', '2027-08-14');
  expect(left()).toBe(3);
  for (let i = 0; i < 5; i++) s.sell(id);
  expect(left()).toBe(0);
  expect(sum(s).qty).toBe(5);
  s = await restart(s);
  expect(left()).toBe(0);
  s.resetSales();
  expect(left()).toBe(3);
  s.updateProduct(id, { ...input('A', 700), stock: null });
  expect(left()).toBeNull();
});

it('セット販売で構成する単品の在庫が減り、取り消し・構成変更・再起動の後も正しい', async () => {
  let s = await start();
  s.addProduct({ ...input('A', 500), stock: 20 });
  s.addProduct({ ...input('B', 300), stock: 12 });
  const [a, b] = [idOf(s, 'A'), idOf(s, 'B')];
  s.addProduct({ ...input('セット', 1200), components: [{ productId: a, qty: 2 }, { productId: b, qty: 1 }] });
  const set = idOf(s, 'セット');
  const stock = () => {
    const m = stockMap(s.get().products, s.get().sales);
    return [m[a], m[b], m[set]];
  };
  expect(stock()).toEqual([20, 12, 10]);
  s.sell(set);
  expect(stock()).toEqual([18, 11, 9]);
  expect(sum(s)).toEqual({ amount: 1200, qty: 1, kinds: 1 });
  expect(countByProduct(s.get().sales)).toEqual({ [set]: 1 });
  s.sell(a);
  expect(stock()).toEqual([17, 11, 8]);
  s.undo();
  s.undo();
  expect(stock()).toEqual([20, 12, 10]);

  // 構成を変えても、過去に売ったセットの分は当時の構成のまま
  s.sell(set);
  s.updateProduct(set, { ...input('セット', 1200), components: [{ productId: b, qty: 3 }] });
  expect(stock()).toEqual([18, 11, 3]);
  s = await restart(s);
  expect(stock()).toEqual([18, 11, 3]);

  // 単品の在庫を実数で直すと、販売可能数も追従する
  s.updateProduct(b, { ...input('B', 300), stock: 7 });
  expect(stock()).toEqual([18, 7, 2]);

  // セットで使っている単品は消せない。セットを消せば消せる
  s.deleteProduct(b);
  expect(s.get().products).toHaveLength(3);
  s.deleteProduct(set);
  s.deleteProduct(b);
  expect(s.get().products.map((p) => p.name)).toEqual(['A']);
  expect(stock()[0]).toBe(18);
  s.resetSales();
  expect(stock()[0]).toBe(20);
});
