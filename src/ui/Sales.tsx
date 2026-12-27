import { useMemo, useState } from 'react';
import { activeSales, rowsByProduct, totals } from '../core/stats';
import { historyCsv, summaryCsv } from '../core/csv';
import { eventLabel, isoDate, time, yen } from '../core/format';
import { exportFile, useStore, useUi } from './app';

const PAGE = 100;

export function Sales() {
  const s = useStore();
  const [eventId, setEventId] = useState(s.currentEventId);
  const [limit, setLimit] = useState(PAGE);
  const event = s.events.find((e) => e.id === eventId) ?? s.events[0];
  const isCurrent = event.id === s.currentEventId;

  const all = useMemo(() => s.sales.filter((x) => x.eventId === event.id), [s.sales, event.id]);
  const active = useMemo(() => activeSales(s.sales, event.id), [s.sales, event.id]);
  const total = totals(active);
  const rows = useMemo(() => rowsByProduct(active, s.products, isCurrent), [active, s.products, isCurrent]);
  const history = useMemo(() => [...all].reverse(), [all]);

  return (
    <div className="screen page">
      <h1>売上</h1>
      {s.events.length > 1 ? (
        <label className="field">
          <span>イベント</span>
          <select value={event.id} onChange={(e) => { setEventId(e.target.value); setLimit(PAGE); }}>
            {[...s.events].reverse().map((e) => (
              <option key={e.id} value={e.id}>
                {eventLabel(e.name)}（{e.date}）{e.id === s.currentEventId ? ' 販売中' : ''}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <p className="note">{eventLabel(event.name)}（{event.date}）</p>
      )}

      <dl className="summary">
        <div className="wide"><dt>総売上金額</dt><dd>{yen(total.amount)}</dd></div>
        <div><dt>総販売数</dt><dd>{total.qty.toLocaleString('ja-JP')}点</dd></div>
        <div><dt>販売商品数</dt><dd>{total.kinds}種類</dd></div>
      </dl>

      <h2>商品別</h2>
      {rows.length === 0 ? <p className="note">まだ商品がありません。</p> : (
        <table>
          <thead><tr><th>商品名</th><th>価格</th><th>数</th><th>売上</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key}>
                <td>{r.name}</td>
                <td>{yen(r.price)}</td>
                <td>{r.qty}</td>
                <td><b>{yen(r.amount)}</b></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <CsvButtons eventId={event.id} />

      <h2>販売履歴</h2>
      {history.length === 0 ? <p className="note">まだ販売記録がありません。</p> : (
        <ul className="history">
          {history.slice(0, limit).map((x) => (
            <li key={x.id} className={x.canceledAt !== null ? 'canceled' : ''}>
              <time>{isoDate(x.at) !== event.date && <small>{isoDate(x.at).slice(5).replace('-', '/')}</small>}{time(x.at)}</time>
              <div className="history-name">
                <span>{x.name}</span>
                {x.canceledAt !== null && <em>取り消し済み（{time(x.canceledAt)}）</em>}
              </div>
              <div className="history-amount">
                <b>{yen(x.price * x.qty)}</b>
                <small>{yen(x.price)}×{x.qty}</small>
              </div>
            </li>
          ))}
        </ul>
      )}
      {history.length > limit && (
        <button type="button" className="btn block" onClick={() => setLimit(limit + PAGE * 5)}>
          さらに表示（残り{history.length - limit}件）
        </button>
      )}
    </div>
  );
}

export function CsvButtons({ eventId }: { eventId: string }) {
  const s = useStore();
  const { notify } = useUi();
  const event = s.events.find((e) => e.id === eventId)!;
  const out = async (label: string, text: string) => {
    const r = await exportFile(`${label}_${event.name || 'イベント'}_${event.date}.csv`, 'text/csv', text);
    if (r === 'done') notify('CSVを書き出しました');
  };
  return (
    <div className="btn-row">
      <button
        type="button"
        className="btn"
        onClick={() =>
          out('売上', summaryCsv(rowsByProduct(activeSales(s.sales, eventId), s.products, eventId === s.currentEventId)))
        }
      >
        商品別CSV
      </button>
      <button type="button" className="btn" onClick={() => out('販売履歴', historyCsv(s.sales.filter((x) => x.eventId === eventId)))}>
        販売履歴CSV
      </button>
    </div>
  );
}
