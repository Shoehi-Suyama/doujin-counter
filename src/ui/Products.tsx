import { useState } from 'react';
import { COLORS, nextColor, textOn } from '../core/colors';
import { parsePrice, yen } from '../core/format';
import { LOW_STOCK, sellableSets, setsUsing, stockMap } from '../core/stats';
import type { Component, Product } from '../core/types';
import { store, useStore, useUi } from './app';

export function Products({ adding, onAddingDone, onEditLayout }: {
  adding: boolean;
  onAddingDone: () => void;
  onEditLayout: () => void;
}) {
  const s = useStore();
  const [form, setForm] = useState<Product | 'new' | null>(adding ? 'new' : null);
  const stock = stockMap(s.products, s.sales);
  const nameOf = (id: string) => s.products.find((p) => p.id === id)?.name ?? '';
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
                    {p.components.length > 0 && (
                      <small>セット：{p.components.map((c) => `${nameOf(c.productId)}×${c.qty}`).join('、')}</small>
                    )}
                    <StockText remaining={stock[p.id]} isSet={p.components.length > 0} />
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

function StockText({ remaining, isSet }: { remaining: number | null; isSet: boolean }) {
  if (remaining === null) return null;
  const text = isSet ? `販売可能 残り${remaining}セット` : `在庫 残り${remaining}`;
  if (remaining > LOW_STOCK) return <small>{text}</small>;
  const empty = isSet ? '在庫が足りず、セットを作れません' : '在庫がありません';
  return <small className="stock-low">{remaining === 0 ? empty : `${text}（残りわずか）`}</small>;
}

const MAX_PER_SET = 99;

/** セットに入れる単品と個数を選ぶ */
function SetPicker({ singles, components, onChange }: {
  singles: Product[];
  components: Component[];
  onChange: (c: Component[]) => void;
}) {
  const qtyOf = (id: string) => components.find((c) => c.productId === id)?.qty ?? 0;
  const change = (id: string, qty: number) =>
    // 並びは商品一覧の順にそろえる
    onChange(
      singles.flatMap((p) => {
        const n = p.id === id ? qty : qtyOf(p.id);
        return n > 0 ? [{ productId: p.id, qty: n }] : [];
      }),
    );
  return (
    <ul className="set-picker">
      {singles.map((p) => {
        const n = qtyOf(p.id);
        return (
          <li key={p.id} className={n ? 'in-set' : ''}>
            <span className="swatch" style={{ background: p.color }} />
            <span className="set-name">{p.name}</span>
            <button type="button" className="btn small" disabled={n === 0} aria-label={`${p.name}を減らす`} onClick={() => change(p.id, n - 1)}>−</button>
            <b>{n}</b>
            <button type="button" className="btn small" disabled={n >= MAX_PER_SET} aria-label={`${p.name}を増やす`} onClick={() => change(p.id, n + 1)}>＋</button>
          </li>
        );
      })}
    </ul>
  );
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
  const remaining = stockMap(s.products, s.sales);
  const [isSet, setIsSet] = useState(!!product?.components.length);
  const [components, setComponents] = useState(product?.components ?? []);
  const singles = s.products.filter((p) => !p.components.length && p.id !== product?.id);
  const usedIn = product ? setsUsing(s.products, product.id) : [];
  const sellable = sellableSets(components, remaining);
  const [stock0] = useState(() => product && !product.components.length ? String(remaining[product.id] ?? '') : '');
  const [stock, setStock] = useState(stock0);
  const [tried, setTried] = useState(false);
  const value = parsePrice(price);
  const nameError = tried && !name.trim() ? '商品名を入力してください' : '';
  const priceError = tried && value === null ? '0〜9,999,999の整数で入力してください' : '';
  const stockValue = stock.trim() ? parsePrice(stock) : null;
  const stockBad = !isSet && stock.trim() !== '' && stockValue === null;
  const categories = [...new Set(['同人誌', 'グッズ', ...s.products.map((p) => p.category).filter(Boolean)])];

  const save = () => {
    setTried(true);
    if (!name.trim() || value === null || stockBad || (isSet && !components.length)) return;
    const input = {
      name: name.trim(), price: value, category: category.trim(), color, position,
      stock: stock === stock0 ? undefined : stockValue,
      components: isSet ? components : [],
    };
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
          <div className="field">
            <span>種類</span>
            <div className="chips">
              <button type="button" className="chip" aria-pressed={!isSet} onClick={() => setIsSet(false)}>単品</button>
              <button type="button" className="chip" aria-pressed={isSet} disabled={usedIn.length > 0} onClick={() => setIsSet(true)}>セット</button>
            </div>
            {usedIn.length > 0 && <small>「{usedIn.map((p) => p.name).join('」「')}」に入っている商品です。</small>}
          </div>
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
          {isSet ? (
            <div className="field">
              <span>セットの中身（必須）</span>
              {singles.length ? (
                <SetPicker singles={singles} components={components} onChange={setComponents} />
              ) : (
                <p className="note">先に、セットに入れる商品を単品で登録してください。</p>
              )}
              {tried && !components.length && <em className="error">セットに入れる商品を1つ以上選んでください</em>}
              {components.length > 0 && (
                <p className="set-stock">
                  {sellable === null ? '中身の商品に在庫数を入力すると、販売可能数を計算します。' : <>今の在庫で <b>あと{sellable}セット</b> 販売できます</>}
                </p>
              )}
              <small>セットを販売すると、中身の商品の在庫が減ります。残り数は販売ボタンに表示し、{LOW_STOCK}セット以下で赤く目立たせます。</small>
            </div>
          ) : (
          <label className="field">
            <span>{product ? '現在の在庫数' : '在庫数'}（任意）</span>
            <div className="with-unit">
              <input value={stock} inputMode="numeric" onChange={(e) => setStock(e.target.value)} placeholder="空欄なら在庫を管理しません" />
              <span>個</span>
            </div>
            {tried && stockBad && <em className="error">0〜9,999,999の整数で入力するか、空欄にしてください</em>}
            <small>販売すると減り、取り消すと戻ります。残り数は販売ボタンに表示し、{LOW_STOCK}個以下で赤く目立たせます。</small>
          </label>
          )}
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
          {product && (
            <>
              <button type="button" className="btn danger block" disabled={usedIn.length > 0} onClick={remove}>この商品を削除</button>
              {usedIn.length > 0 && (
                <p className="note">「{usedIn.map((p) => p.name).join('」「')}」に入っているため削除できません。先にセットから外してください。</p>
              )}
            </>
          )}
        </div>
      </form>
    </div>
  );
}
