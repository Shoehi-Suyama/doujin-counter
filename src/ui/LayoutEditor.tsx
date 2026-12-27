import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { bottomOf, moveTile, resizeTile, type Corner, type Layouts } from '../core/layout';
import { remainingOf } from '../core/stats';
import type { Product } from '../core/types';
import { store, useUi } from './app';
import { rectStyle, TileFace, useCell } from './Counter';

interface Drag {
  pointerId: number;
  id: string;
  corner: Corner | null;
  x0: number;
  y0: number;
  scroll0: number;
  x: number;
  y: number;
}

const CORNERS: Corner[] = ['nw', 'ne', 'sw', 'se'];

export function LayoutEditor({ products, layouts, counts, sold, onEnd }: {
  products: Product[];
  layouts: Layouts;
  counts: Record<string, number>;
  sold: Record<string, number>;
  onEnd: () => void;
}) {
  const { ask } = useUi();
  const scroller = useRef<HTMLDivElement>(null);
  const cell = useCell(scroller);
  const [selected, setSelected] = useState<string | null>(null);
  const [initial] = useState(layouts);
  const drag = useRef<Drag | null>(null);
  const [view, setView] = useState<{ id: string; moving: boolean; dx: number; dy: number; next: Layouts } | null>(null);
  const viewRef = useRef(view);

  const update = () => {
    const d = drag.current;
    if (!d || !cell) return;
    const dx = d.x - d.x0;
    const dy = d.y - d.y0 + scroller.current!.scrollTop - d.scroll0;
    const from = layouts[d.id];
    const cx = Math.round(dx / cell);
    const cy = Math.round(dy / cell);
    const next = d.corner
      ? resizeTile(layouts, d.id, d.corner, cx, cy)
      : cx || cy
        ? moveTile(layouts, d.id, from.x + cx, from.y + cy)
        : layouts;
    viewRef.current = { id: d.id, moving: !d.corner, dx, dy, next };
    setView(viewRef.current);
  };
  const updateRef = useRef(update);
  updateRef.current = update;

  // 画面の上端・下端までドラッグしたら自動でスクロールする
  const dragging = view !== null;
  useEffect(() => {
    if (!dragging) return;
    let raf = 0;
    const tick = () => {
      const el = scroller.current;
      const d = drag.current;
      if (el && d) {
        const b = el.getBoundingClientRect();
        const edge = 44;
        const v = d.y < b.top + edge ? d.y - b.top - edge : d.y > b.bottom - edge ? d.y - b.bottom + edge : 0;
        if (v) {
          const before = el.scrollTop;
          el.scrollTop += Math.max(-9, Math.min(9, v / 4));
          if (el.scrollTop !== before) updateRef.current();
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [dragging]);

  const begin = (e: PointerEvent<HTMLElement>, id: string, corner: Corner | null) => {
    e.stopPropagation();
    if (drag.current || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setSelected(id);
    drag.current = {
      pointerId: e.pointerId, id, corner,
      x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY,
      scroll0: scroller.current!.scrollTop,
    };
    update();
  };
  const move = (e: PointerEvent) => {
    if (drag.current?.pointerId !== e.pointerId) return;
    drag.current.x = e.clientX;
    drag.current.y = e.clientY;
    update();
  };
  const end = (e: PointerEvent) => {
    if (drag.current?.pointerId !== e.pointerId) return;
    if (e.type === 'pointerup' && viewRef.current) store.saveLayouts(viewRef.current.next);
    drag.current = null;
    viewRef.current = null;
    setView(null);
  };
  const handlers = (id: string, corner: Corner | null) => ({
    onPointerDown: (e: PointerEvent<HTMLElement>) => begin(e, id, corner),
    onPointerMove: move,
    onPointerUp: end,
    onPointerCancel: end,
  });

  const shown = view?.next ?? layouts;
  // ドラッグ中に高さが変わるとスクロール位置が跳ねるので、下に余白を多めに取る
  const rows = Math.max(bottomOf(Object.values(layouts)), bottomOf(Object.values(shown))) + 8;
  const page = (dir: number) => scroller.current?.scrollBy({ top: dir * scroller.current.clientHeight * 0.6 });

  return (
    <div className="screen editor">
      <header className="edit-head">
        <div>
          <strong>配置を編集中</strong>
          <span>販売は記録されません</span>
        </div>
        <button type="button" className="btn primary" onClick={onEnd}>保存して終了</button>
      </header>
      <div className="board" ref={scroller} onPointerDown={() => setSelected(null)}>
        <div className="canvas grid" style={{ height: rows * cell, backgroundSize: `${cell}px ${cell}px` }}>
          {cell > 0 && view && <div className="ghost" style={rectStyle(shown[view.id], cell)} />}
          {cell > 0 &&
            products.map((p) => {
              const held = view?.moving && view.id === p.id;
              const r = held ? layouts[p.id] : shown[p.id];
              return (
                <div
                  key={p.id}
                  className={`tile edit${selected === p.id ? ' selected' : ''}${held ? ' held' : ''}`}
                  style={{
                    ...rectStyle(r, cell),
                    ...(held ? { transform: `translate(${view.dx}px, ${view.dy}px)` } : {}),
                  }}
                  data-name={p.name}
                  {...handlers(p.id, null)}
                >
                  <TileFace product={p} count={counts[p.id] ?? 0} remaining={remainingOf(p, sold)} />
                  {selected === p.id &&
                    CORNERS.map((c) => <span key={c} className={`handle ${c}`} {...handlers(p.id, c)} />)}
                </div>
              );
            })}
        </div>
      </div>
      <div className="edit-foot">
        <p>ドラッグで移動、四隅の丸でサイズ変更。</p>
        <div className="edit-tools">
          <button type="button" className="btn" onClick={() => page(-1)} aria-label="上へスクロール">▲</button>
          <button type="button" className="btn" onClick={() => page(1)} aria-label="下へスクロール">▼</button>
          <button type="button" className="btn" onClick={() => store.saveLayouts(initial)}>編集前に戻す</button>
          <button
            type="button"
            className="btn"
            onClick={async () => {
              if (await ask({
                title: '初期配置に戻しますか？',
                body: 'すべてのボタンの位置と大きさを、商品の並び順どおりに整列し直します。販売記録は変わりません。',
                ok: '初期配置に戻す',
              })) store.resetLayout();
            }}
          >
            初期配置
          </button>
        </div>
      </div>
    </div>
  );
}
