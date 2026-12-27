import { useEffect, useRef, useState } from 'react';
import { BackupError, parseBackup } from '../core/backup';
import { eventLabel, isoDate, time, yen } from '../core/format';
import { activeSales, totals } from '../core/stats';
import { exportFile, store, useStore, useUi } from './app';
import { CsvButtons } from './Sales';

export function Settings() {
  const s = useStore();
  const { ask, notify } = useUi();
  const file = useRef<HTMLInputElement>(null);
  const [creating, setCreating] = useState(false);
  const event = s.events.find((e) => e.id === s.currentEventId)!;
  const total = totals(activeSales(s.sales, event.id));
  const past = s.events.filter((e) => e.id !== event.id).reverse();

  const backup = async () => {
    const r = await exportFile(`即売会カウンター_${isoDate(Date.now())}_${time(Date.now()).replace(/:/g, '')}.json`, 'application/json', store.backup());
    if (r === 'done') notify('バックアップを書き出しました');
  };
  const restore = async (f: File) => {
    try {
      const { data, exportedAt } = parseBackup(await f.text());
      const ok = await ask({
        title: 'このバックアップを復元しますか？',
        body: `${isoDate(exportedAt)} ${time(exportedAt)} 作成／商品${data.products.length}件・イベント${data.events.length}件・販売履歴${data.sales.length}件。いま端末にあるデータはすべて置き換わり、元に戻せません。`,
        ok: '置き換えて復元',
        danger: true,
      });
      if (!ok) return;
      await store.restore(data);
      notify('バックアップを復元しました');
    } catch (e) {
      console.error(e);
      notify(e instanceof BackupError ? e.message : '復元できませんでした。元のデータはそのまま残っています。', 'error');
    }
  };

  return (
    <div className="screen page">
      <h1>設定</h1>

      <h2>販売中のイベント</h2>
      <label className="field">
        <span>イベント名</span>
        <input value={event.name} maxLength={60} placeholder="例：コミックマーケット" onChange={(e) => store.updateEvent(event.id, { name: e.target.value })} />
      </label>
      <label className="field">
        <span>開催日</span>
        <input type="date" value={event.date} onChange={(e) => e.target.value && store.updateEvent(event.id, { date: e.target.value })} />
      </label>
      <button type="button" className="btn block" onClick={() => setCreating(true)}>新しいイベントを始める</button>
      {past.length > 0 && (
        <details>
          <summary>過去のイベント（{past.length}件）</summary>
          <ul className="events">
            {past.map((e) => (
              <li key={e.id}>
                <div><b>{eventLabel(e.name)}</b><small>{e.date}・{yen(totals(activeSales(s.sales, e.id)).amount)}</small></div>
                <button
                  type="button"
                  className="btn small"
                  onClick={async () => {
                    if (await ask({
                      title: `「${eventLabel(e.name)}」に切り替えますか？`,
                      body: 'これからの販売は、このイベントの記録に追加されます。',
                      ok: '切り替える',
                    })) store.switchEvent(e.id);
                  }}
                >
                  切り替え
                </button>
              </li>
            ))}
          </ul>
          <p className="note">売上を見るだけなら、売上画面のイベント欄から選べます。</p>
        </details>
      )}

      <h2>バックアップ</h2>
      <p className="note">商品・全イベントの販売履歴・ボタン配置を1つのファイルに保存します。</p>
      <div className="btn-row">
        <button type="button" className="btn" onClick={backup}>書き出す</button>
        <button type="button" className="btn" onClick={() => file.current?.click()}>復元する</button>
      </div>
      <input
        ref={file}
        type="file"
        accept=".json,application/json"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void restore(f);
        }}
      />

      <h2>CSV出力</h2>
      <CsvButtons eventId={event.id} />

      <h2>販売記録のリセット</h2>
      <p className="note">販売中のイベントの記録だけを消します。商品と過去のイベントは残ります。</p>
      <button
        type="button"
        className="btn danger block"
        disabled={!s.sales.some((x) => x.eventId === event.id)}
        onClick={async () => {
          if (await ask({
            title: '販売記録をリセットしますか？',
            body: `「${eventLabel(event.name)}」の${total.qty}点・${yen(total.amount)}と、その履歴を消します。元に戻せません。在庫数を設定した商品は、消した販売数の分だけ在庫が戻ります。`,
            ok: 'リセットする',
            danger: true,
          })) {
            store.resetSales();
            notify('販売記録をリセットしました');
          }
        }}
      >
        販売記録をリセット
      </button>

      <AppInfo />
      {creating && <NewEvent onClose={() => setCreating(false)} />}
    </div>
  );
}

function NewEvent({ onClose }: { onClose: () => void }) {
  const { notify } = useUi();
  const [name, setName] = useState('');
  const [date, setDate] = useState(isoDate(Date.now()));
  return (
    <div className="sheet" role="dialog" aria-modal="true" aria-label="新しいイベント">
      <form
        className="sheet-inner"
        onSubmit={(e) => {
          e.preventDefault();
          store.createEvent(name.trim(), date || isoDate(Date.now()));
          notify('新しいイベントを始めました');
          onClose();
        }}
      >
        <header className="sheet-head">
          <button type="button" className="btn" onClick={onClose}>キャンセル</button>
          <strong>新しいイベント</strong>
          <button type="submit" className="btn primary">始める</button>
        </header>
        <div className="sheet-body">
          <label className="field"><span>イベント名</span><input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} /></label>
          <label className="field"><span>開催日</span><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
          <p className="note">販売数は0から始まります。いまのイベントの記録は残り、商品とボタン配置はそのまま使えます。</p>
        </div>
      </form>
    </div>
  );
}

function AppInfo() {
  const [offline, setOffline] = useState(false);
  const standalone = window.matchMedia('(display-mode: standalone)').matches;
  useEffect(() => {
    let alive = true;
    void navigator.serviceWorker?.ready.then(() => alive && setOffline(true));
    return () => {
      alive = false;
    };
  }, []);
  return (
    <>
      <h2>アプリ情報</h2>
      <dl className="info">
        <div><dt>バージョン</dt><dd>{__APP_VERSION__}</dd></div>
        <div><dt>オフライン</dt><dd>{offline ? '使用できます' : '準備できていません'}</dd></div>
        <div><dt>起動方法</dt><dd>{standalone ? 'ホーム画面' : 'ブラウザ'}</dd></div>
        <div><dt>データの保存先</dt><dd>この端末の中だけ</dd></div>
      </dl>
      {!standalone && (
        <p className="note strong">
          Safariの共有ボタンから「ホーム画面に追加」し、追加したアイコンから起動してください。Safariで登録したデータは引き継がれないため、商品の登録はホーム画面から起動した後に行ってください。
        </p>
      )}
    </>
  );
}
