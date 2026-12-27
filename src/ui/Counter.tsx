import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent, type RefObject } from 'react';
import { activeSales, countByProduct, LOW_STOCK, stockMap, totals } from '../core/stats';
import { bottomOf, COLS, type Layouts } from '../core/layout';
import { textOn } from '../core/colors';
import { eventLabel, yen } from '../core/format';
import type { Product, Rect } from '../core/types';
import { store, useStore } from './app';
import { LayoutEditor } from './LayoutEditor';

export const rectStyle = (r: Rect, cell: number): CSSProperties => ({
  left: r.x * cell,
  top: r.y * cell,
  width: r.w * cell,
  height: r.h * cell,
});

export function TileFace({ product, count, remaining }: { product: Product; count: number; remaining: number | null }) {
  const low = remaining !== null && remaining <= LOW_STOCK;
  return (
    <span className={`tile-face${remaining === null ? '' : ' has-stock'}`} style={{ background: product.color, color: textOn(product.color) }}>
      <span className="tile-name">{product.name}</span>
      <span className="tile-foot">
        <span className="tile-price">{yen(product.price)}</span>
        {remaining !== null && (
          <span className={`stock-badge${remaining === 0 ? ' low out' : low ? ' low' : ''}`}>残り{remaining}</span>
        )}
        <span className="tile-count">{count}</span>
      </span>
    </span>
  );
}

/** 表示幅から1マスの大きさ(px)を求める */
export function useCell(ref: RefObject<HTMLElement>) {
  const [cell, setCell] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current!;
    const measure = () => setCell(el.clientWidth / COLS);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return cell;
}

let savedScroll = 0;

function SellButton({ product, rect, cell, count, remaining, scroller }: {
  product: Product;
  rect: Rect;
  cell: number;
  count: number;
  remaining: number | null;
  scroller: RefObject<HTMLElement>;
}) {
  // 両手で同じボタンを素早く叩いても落とさないよう、指ごとに追跡する（値は押した時のスクロール位置）
  const down = useRef(new Map<number, number>());
  const lastPointer = useRef(-Infinity);

  const sell = (el: HTMLElement) => {
    store.sell(product.id);
    el.querySelector('.tile-face')?.animate(
      [{ boxShadow: 'inset 0 0 0 8px #fff, 0 0 0 4px #111' }, { boxShadow: 'inset 0 0 0 8px #fff, 0 0 0 4px #111' }],
      { duration: 160 },
    );
  };
  const release = (e: PointerEvent<HTMLButtonElement>) => {
    const scroll0 = down.current.get(e.pointerId);
    if (scroll0 === undefined) return;
    down.current.delete(e.pointerId);
    if (!down.current.size) delete e.currentTarget.dataset.down;
    lastPointer.current = e.timeStamp;
    if (e.type !== 'pointerup') return;
    // 指が多少ずれても、ボタンの中で離せば1回と数える。スクロールした場合は数えない
    const b = e.currentTarget.getBoundingClientRect();
    const inside = e.clientX >= b.left && e.clientX <= b.right && e.clientY >= b.top && e.clientY <= b.bottom;
    if (inside && Math.abs((scroller.current?.scrollTop ?? 0) - scroll0) < 4) sell(e.currentTarget);
  };

  return (
    <button
      type="button"
      className="tile"
      style={rectStyle(rect, cell)}
      aria-label={`${product.name} ${yen(product.price)} 販売数${count}${remaining === null ? '' : ` 残り${remaining}`}`}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        down.current.set(e.pointerId, scroller.current?.scrollTop ?? 0);
        e.currentTarget.dataset.down = '';
      }}
      onPointerUp={release}
      onPointerCancel={release}
      onPointerLeave={release}
      // VoiceOver やキーボードからの操作用。指での操作は pointerup で記録済みなので数えない
      onClick={(e) => {
        if (e.timeStamp - lastPointer.current > 700) sell(e.currentTarget);
      }}
    >
      <TileFace product={product} count={count} remaining={remaining} />
    </button>
  );
}

export function EditScreen({ onEnd }: { onEnd: () => void }) {
  const s = useStore();
  const products = s.products.filter((p) => p.visible && p.layout);
  const layouts: Layouts = Object.fromEntries(products.map((p) => [p.id, p.layout!]));
  const counts = countByProduct(activeSales(s.sales, s.currentEventId));
  const stock = stockMap(s.products, s.sales);
  return <LayoutEditor products={products} layouts={layouts} counts={counts} stock={stock} onEnd={onEnd} />;
}

export function Counter({ onAddProduct }: { onAddProduct: () => void }) {
  const s = useStore();
  const scroller = useRef<HTMLDivElement>(null);
  const cell = useCell(scroller);
  const active = useMemo(() => activeSales(s.sales, s.currentEventId), [s.sales, s.currentEventId]);
  const counts = useMemo(() => countByProduct(active), [active]);
  const stock = useMemo(() => stockMap(s.products, s.sales), [s.products, s.sales]);
  const total = useMemo(() => totals(active), [active]);
  const products = useMemo(() => s.products.filter((p) => p.visible && p.layout), [s.products]);
  const last = active[active.length - 1];
  const event = s.events.find((e) => e.id === s.currentEventId);

  useLayoutEffect(() => {
    if (cell && scroller.current) scroller.current.scrollTop = savedScroll;
  }, [cell]);

  return (
    <div className="screen counter">
      <header className="totals">
        {/* 売上金額は周囲の人の目に入るため、この画面には出さない（売上画面で確認する） */}
        <span className="totals-event">{eventLabel(event?.name ?? '')}</span>
        <strong className="totals-qty">{total.qty.toLocaleString('ja-JP')}点</strong>
      </header>
      <div className="board" ref={scroller} onScroll={(e) => (savedScroll = e.currentTarget.scrollTop)}>
        {products.length === 0 ? (
          <div className="empty">
            <p>{s.products.length ? '表示中の商品がありません。' : '商品を登録すると、ここに販売ボタンが並びます。'}</p>
            <button type="button" className="btn primary" onClick={onAddProduct}>
              {s.products.length ? '商品管理を開く' : '商品を登録する'}
            </button>
          </div>
        ) : (
          <div className="canvas" style={{ height: bottomOf(products.map((p) => p.layout!)) * cell }}>
            {cell > 0 &&
              products.map((p) => (
                <SellButton key={p.id} product={p} rect={p.layout!} cell={cell} count={counts[p.id] ?? 0} remaining={stock[p.id]} scroller={scroller} />
              ))}
          </div>
        )}
      </div>
      <button type="button" className="undo" disabled={!last} onClick={() => store.undo()}>
        <span className="undo-label">1つ取り消す</span>
        <span className="undo-target">{last ? `${last.name}　${yen(last.price)}` : '販売記録なし'}</span>
      </button>
    </div>
  );
}
