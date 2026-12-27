import { useState } from 'react';
import { COLORS, nextColor, textOn } from '../core/colors';
import { parsePrice, yen } from '../core/format';
import { LOW_STOCK, remainingOf, soldByProduct } from '../core/stats';
import type { Product } from '../core/types';
import { store, useStore, useUi } from './app';

export function Products({ adding, onAddingDone, onEditLayout }: {
  adding: boolean;
  onAddingDone: () => void;
  onEditLayout: () => void;
}) {
  const s = useStore();
  const [form, setForm] = useState<Product | 'new' | null>(adding ? 'new' : null);
  const sold = soldByProduct(s.sales);
  const close = () => {
    setForm(null);
    onAddingDone();
  };

  return (
    <div className="screen page">
      <h1>商品管理</h1>
      <div className="btn-row">
        <button type="button" className="btn primary" onClick={() => setForm('new')}>商品を追加</button>
        <button type="button" className="btn" disabled={!s.products.some((p) => p.visible)} onClick={onEditLayout}>
          ボタン配置を編集
        </button>
      </div>
      {s.products.length === 0 ? (
        <p className="note">商品はまだありません。「商品を追加」から登録してください。</p>
      ) : (
        <>
          <ul className="products">
            {s.products.map((p, i) => (
              <li key={p.id} className={p.visible ? '' : 'hidden-product'}>
                <button type="button" className="product-main" onClick={() => setForm(p)}>
                  <span className="swatch" style={{ background: p.color }} />
                  <span className="product-text">
                    <b>{p.name}</b>
                    <small>{yen(p.price)}{p.category && `・${p.category}`}</small>
                    <StockText remaining={remainingOf(p, sold)} />
                  </span>
                  <span className="edit-word">編集</span>
                </button>
                <div className="product-tools">
                  <label className="toggle">
                    <input type="checkbox" checked={p.visible} onChange={(e) => store.setVisible(p.id, e.target.checked)} />
                    カウンターに表示
                  </label>
                  <button type="button" className="btn small" disabled={i === 0} aria-label={`${p.name}を上へ`} onClick={() => store.moveProduct(p.id, -1)}>▲</button>
                  <button type="button" className="btn small" disabled={i === s.products.length - 1} aria-label={`${p.name}を下へ`} onClick={() => store.moveProduct(p.id, 1)}>▼</button>
                </div>
              </li>
            ))}
          </ul>
          <p className="note">並び順は売上の一覧と「初期配置」に使われます。編集済みのボタン配置は動きません。</p>
        </>
      )}
      {form && <ProductForm key={form === 'new' ? 'new' : form.id} product={form === 'new' ? null : form} onClose={close} />}
    </div>
  );
}

function StockText({ remaining }: { remaining: number | null }) {
  if (remaining === null) return null;
  if (remaining > LOW_STOCK) return <small>在庫 残り{remaining}</small>;
  return <small className="stock-low">{remaining === 0 ? '在庫がありません' : `在庫 残り${remaining}（残りわずか）`}</small>;
}

function ProductForm({ product, onClose }: { product: Product | null; onClose: () => void }) {
  const s = useStore();
  const { ask, notify } = useUi();
  const last = product ? s.products.length - 1 : s.products.length;
  const [name, setName] = useState(product?.name ?? '');
  const [price, setPrice] = useState(product ? String(product.price) : '');
  const [category, setCategory] = useState(product?.category ?? '');
  const [color, setColor] = useState(product?.color ?? nextColor(s.products.map((p) => p.color)));
  const [position, setPosition] = useState(product ? s.products.findIndex((p) => p.id === product.id) : last);
  const [stock0] = useState(() => String((product && remainingOf(product, soldByProduct(s.sales))) ?? ''));
  const [stock, setStock] = useState(stock0);
  const [tried, setTried] = useState(false);
  const value = parsePrice(price);
  const nameError = tried && !name.trim() ? '商品名を入力してください' : '';
  const priceError = tried && value === null ? '0〜9,999,999の整数で入力してください' : '';
  const stockValue = stock.trim() ? parsePrice(stock) : null;
  const stockBad = stock.trim() !== '' && stockValue === null;
  const categories = [...new Set(['同人誌', 'グッズ', ...s.products.map((p) => p.category).filter(Boolean)])];

  const save = () => {
    setTried(true);
    if (!name.trim() || value === null || stockBad) return;
    const input = { name: name.trim(), price: value, category: category.trim(), color, position, stock: stock === stock0 ? undefined : stockValue };
    if (product) store.updateProduct(product.id, input);
    else store.addProduct(input);
    notify(product ? '商品を更新しました' : `「${input.name}」を追加しました`);
    onClose();
  };
  const remove = async () => {
    if (!product) return;
    const ok = await ask({
      title: `「${product.name}」を削除しますか？`,
      body: '商品とボタンの配置を削除します。これまでの販売履歴と売上は残ります。',
      ok: '削除する',
      danger: true,
    });
    if (!ok) return;
    store.deleteProduct(product.id);
    notify('商品を削除しました');
    onClose();
  };

  return (
    <div className="sheet" role="dialog" aria-modal="true" aria-label={product ? '商品を編集' : '商品を追加'}>
      <form className="sheet-inner" noValidate onSubmit={(e) => { e.preventDefault(); save(); }}>
        <header className="sheet-head">
          <button type="button" className="btn" onClick={onClose}>キャンセル</button>
          <strong>{product ? '商品を編集' : '商品を追加'}</strong>
          <button type="submit" className="btn primary">保存</button>
        </header>
        <div className="sheet-body">
          <label className="field">
            <span>商品名（必須）</span>
            <input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="例：新刊「冬の本」" />
            {nameError && <em className="error">{nameError}</em>}
          </label>
          <label className="field">
            <span>販売価格・税込（必須）</span>
            <div className="with-unit">
              <input value={price} inputMode="numeric" onChange={(e) => setPrice(e.target.value)} placeholder="500" />
              <span>円</span>
            </div>
            {priceError && <em className="error">{priceError}</em>}
            {product && <small>価格を変えても、これまでの売上は変わりません。</small>}
          </label>
          <label className="field">
            <span>{product ? '現在の在庫数' : '在庫数'}（任意）</span>
            <div className="with-unit">
              <input value={stock} inputMode="numeric" onChange={(e) => setStock(e.target.value)} placeholder="空欄なら在庫を管理しません" />
              <span>個</span>
            </div>
            {tried && stockBad && <em className="error">0〜9,999,999の整数で入力するか、空欄にしてください</em>}
            <small>販売すると減り、取り消すと戻ります。残り{LOW_STOCK}個以下になると販売ボタンに表示します。</small>
          </label>
          <div className="field">
            <span>カテゴリ</span>
            <div className="chips">
              {categories.map((c) => (
                <button key={c} type="button" className="chip" aria-pressed={category === c} onClick={() => setCategory(category === c ? '' : c)}>{c}</button>
              ))}
            </div>
            <input value={category} maxLength={20} aria-label="カテゴリ" onChange={(e) => setCategory(e.target.value)} placeholder="自由に入力もできます" />
          </div>
          <div className="field">
            <span>表示色</span>
            <div className="colors">
              {COLORS.map((c) => (
                <button
                  key={c.value}
                  type="button"
                  aria-label={c.label}
                  aria-pressed={color === c.value}
                  style={{ background: c.value, color: textOn(c.value) }}
                  onClick={() => setColor(c.value)}
                >
                  {color === c.value ? '✓' : ''}
                </button>
              ))}
            </div>
          </div>
          <label className="field">
            <span>表示順</span>
            <select value={position} onChange={(e) => setPosition(Number(e.target.value))}>
              {Array.from({ length: last + 1 }, (_, i) => <option key={i} value={i}>{i + 1}番目</option>)}
            </select>
          </label>
          {product && <button type="button" className="btn danger block" onClick={remove}>この商品を削除</button>}
        </div>
      </form>
    </div>
  );
}
