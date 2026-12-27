import type { AppData, Component, Product, Sale, SaleEvent } from '../core/types';
import { createBackup } from '../core/backup';
import { isoDate } from '../core/format';
import { setsUsing, usedByProduct } from '../core/stats';
import { findFree, initialLayouts, overlaps, type Layouts } from '../core/layout';
import { readAll, writeOps, type Op } from './db';
import { Persister, type SaveStatus } from './persister';

export interface State extends AppData {
  status: 'loading' | 'ready' | 'error';
  save: SaveStatus;
}

export type ProductInput = Pick<Product, 'name' | 'price' | 'category' | 'color'> & {
  position: number;
  /** 現在の残り在庫。null は在庫管理なし、省略すると変更しない */
  stock?: number | null;
  /** セットの構成。空なら単品、省略すると変更しない */
  components?: Component[];
};

const uid = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');

const newEvent = (name: string, date: string): SaleEvent => ({ id: uid(), name, date, createdAt: Date.now() });

const layoutsOf = (products: Product[]) => products.flatMap((p) => (p.visible && p.layout ? [p.layout] : []));

export function createStore() {
  let state: State = {
    status: 'loading',
    save: 'ok',
    products: [],
    events: [],
    sales: [],
    currentEventId: '',
  };
  let nextSeq = 1;
  const listeners = new Set<() => void>();
  const set = (patch: Partial<State>) => {
    state = { ...state, ...patch };
    listeners.forEach((l) => l());
  };
  const persister = new Persister((save) => {
    if (save !== state.save) set({ save });
  });

  /** 画面の状態を同期的に更新し、変更分を保存キューへ積む */
  const commit = (patch: Partial<AppData>, ops: Op[]) => {
    if (state.status !== 'ready') return;
    persister.push(ops);
    set(patch);
  };

  const setProducts = (next: Product[], extra: Op[] = []) => {
    const ordered = next.map((p, i) => (p.order === i ? p : { ...p, order: i }));
    const changed = ordered.filter((p) => !state.products.includes(p));
    commit({ products: ordered }, [...extra, ...changed.map((v): Op => ({ t: 'put', s: 'products', v }))]);
  };

  const load = (data: AppData) => {
    nextSeq = data.sales.reduce((m, s) => Math.max(m, s.seq), 0) + 1;
    set({ ...data, status: 'ready' });
  };

  const lastActive = (): Sale | undefined => {
    for (let i = state.sales.length - 1; i >= 0; i--) {
      const s = state.sales[i];
      if (s.eventId === state.currentEventId && s.canceledAt === null) return s;
    }
  };

  return {
    get: () => state,
    subscribe: (l: () => void) => {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
    flush: () => persister.flush(),

    async init() {
      set({ status: 'loading' });
      try {
        await persister.recover();
        const d = await readAll();
        // 在庫・セット機能の追加前に保存された商品を補う
        d.products = d.products.map((p) => ({ ...p, stockTotal: p.stockTotal ?? null, components: p.components ?? [] }));
        d.products.sort((a, b) => a.order - b.order);
        d.sales.sort((a, b) => a.seq - b.seq);
        d.events.sort((a, b) => a.createdAt - b.createdAt);
        if (!d.events.length) {
          const e = newEvent('', isoDate(Date.now()));
          await writeOps([
            { t: 'put', s: 'events', v: e },
            { t: 'put', s: 'meta', v: { id: 'app', currentEventId: e.id } },
          ]);
          d.events = [e];
        }
        const saved = d.meta[0]?.currentEventId;
        const currentEventId = d.events.some((e) => e.id === saved) ? saved : d.events[d.events.length - 1].id;
        load({ products: d.products, events: d.events, sales: d.sales, currentEventId });
      } catch (e) {
        console.error(e);
        set({ status: 'error' });
      }
    },

    // ---- 販売 ----
    sell(productId: string) {
      const p = state.products.find((x) => x.id === productId);
      if (!p || state.status !== 'ready') return;
      const sale: Sale = {
        id: uid(),
        seq: nextSeq++,
        eventId: state.currentEventId,
        productId,
        name: p.name,
        price: p.price,
        qty: 1,
        at: Date.now(),
        canceledAt: null,
        ...(p.components.length ? { components: p.components } : {}),
      };
      commit({ sales: [...state.sales, sale] }, [{ t: 'put', s: 'sales', v: sale }]);
    },
    undo() {
      const last = lastActive();
      if (!last) return;
      const v = { ...last, canceledAt: Date.now() };
      commit({ sales: state.sales.map((s) => (s === last ? v : s)) }, [{ t: 'put', s: 'sales', v }]);
    },
    resetSales() {
      const target = state.sales.filter((s) => s.eventId === state.currentEventId);
      commit(
        { sales: state.sales.filter((s) => s.eventId !== state.currentEventId) },
        target.map((s) => ({ t: 'del', s: 'sales', k: s.id })),
      );
    },

    // ---- 商品 ----
    addProduct({ position, stock = null, components = [], ...input }: ProductInput) {
      const p: Product = {
        ...input,
        id: uid(),
        order: -1,
        visible: true,
        stockTotal: components.length ? null : stock,
        components,
        layout: findFree(layoutsOf(state.products)),
      };
      const next = [...state.products];
      next.splice(position, 0, p);
      setProducts(next);
    },
    updateProduct(id: string, { position, stock, ...input }: ProductInput) {
      const old = state.products.find((p) => p.id === id);
      if (!old) return;
      const next = state.products.filter((p) => p.id !== id);
      const isSet = (input.components ?? old.components).length > 0;
      const stockTotal =
        isSet || stock === null
          ? null
          : stock === undefined
            ? old.stockTotal
            : stock + (usedByProduct(state.sales)[id] ?? 0);
      next.splice(position, 0, { ...old, ...input, stockTotal });
      setProducts(next);
    },
    deleteProduct(id: string) {
      // セットの構成が欠けると販売可能数が狂うため、使われている単品は消さない
      if (setsUsing(state.products, id).length) return;
      setProducts(
        state.products.filter((p) => p.id !== id),
        [{ t: 'del', s: 'products', k: id }],
      );
    },
    setVisible(id: string, visible: boolean) {
      const others = layoutsOf(state.products.filter((p) => p.id !== id));
      setProducts(
        state.products.map((p) => {
          if (p.id !== id) return p;
          if (!visible) return { ...p, visible };
          const keep = p.layout && !others.some((r) => overlaps(r, p.layout!));
          return { ...p, visible, layout: keep ? p.layout : findFree(others, p.layout?.w, p.layout?.h) };
        }),
      );
    },
    moveProduct(id: string, delta: -1 | 1) {
      const i = state.products.findIndex((p) => p.id === id);
      const j = i + delta;
      if (i < 0 || j < 0 || j >= state.products.length) return;
      const next = [...state.products];
      [next[i], next[j]] = [next[j], next[i]];
      setProducts(next);
    },

    // ---- レイアウト ----
    saveLayouts(layouts: Layouts) {
      setProducts(
        state.products.map((p) => {
          const r = layouts[p.id];
          const o = p.layout;
          if (!r || (o && o.x === r.x && o.y === r.y && o.w === r.w && o.h === r.h)) return p;
          return { ...p, layout: r };
        }),
      );
    },
    resetLayout() {
      const layouts = initialLayouts(state.products.filter((p) => p.visible).map((p) => p.id));
      setProducts(state.products.map((p) => ({ ...p, layout: layouts[p.id] ?? null })));
    },

    // ---- イベント ----
    updateEvent(id: string, patch: Partial<Pick<SaleEvent, 'name' | 'date'>>) {
      const old = state.events.find((e) => e.id === id);
      if (!old) return;
      const v = { ...old, ...patch };
      commit({ events: state.events.map((e) => (e === old ? v : e)) }, [{ t: 'put', s: 'events', v }]);
    },
    createEvent(name: string, date: string) {
      const v = newEvent(name, date);
      commit({ events: [...state.events, v], currentEventId: v.id }, [
        { t: 'put', s: 'events', v },
        { t: 'put', s: 'meta', v: { id: 'app', currentEventId: v.id } },
      ]);
    },
    switchEvent(id: string) {
      if (!state.events.some((e) => e.id === id)) return;
      commit({ currentEventId: id }, [{ t: 'put', s: 'meta', v: { id: 'app', currentEventId: id } }]);
    },

    // ---- バックアップ ----
    backup() {
      const { products, events, sales, currentEventId } = state;
      return createBackup({ products, events, sales, currentEventId }, Date.now());
    },
    /** 検証済みデータで全体を置き換える。1トランザクションなので途中で失敗しても元のまま残る */
    async restore(data: AppData) {
      if (!(await persister.flush())) throw new Error('未保存の記録があるため復元できません');
      await writeOps([
        ...(['products', 'events', 'sales', 'meta'] as const).map((s): Op => ({ t: 'clear', s })),
        ...data.products.map((v): Op => ({ t: 'put', s: 'products', v })),
        ...data.events.map((v): Op => ({ t: 'put', s: 'events', v })),
        ...data.sales.map((v): Op => ({ t: 'put', s: 'sales', v })),
        { t: 'put', s: 'meta', v: { id: 'app', currentEventId: data.currentEventId } },
      ]);
      load(data);
    },
  };
}

export type Store = ReturnType<typeof createStore>;
