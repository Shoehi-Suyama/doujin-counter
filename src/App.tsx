import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { store, UiContext, useStore, type Ask } from './ui/app';
import { Counter, EditScreen } from './ui/Counter';
import { Products } from './ui/Products';
import { Sales } from './ui/Sales';
import { Settings } from './ui/Settings';

type Tab = 'counter' | 'sales' | 'products' | 'settings';
const TABS: { id: Tab; label: string; icon: JSX.Element }[] = [
  { id: 'counter', label: 'カウンター', icon: <path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM16.5 13v7M13 16.5h7" /> },
  { id: 'sales', label: '売上', icon: <path d="M5 20v-7M12 20V4M19 20V9" /> },
  { id: 'products', label: '商品管理', icon: <path d="M4 5h16v14H4zM4 10h16M9 10v9" /> },
  { id: 'settings', label: '設定', icon: <path d="M4 7h9M17 7h3M4 17h3M11 17h9M15 4.5v5M9 14.5v5" /> },
];

export default function App() {
  const s = useStore();
  const [tab, setTab] = useState<Tab>('counter');
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(false);
  const [question, setQuestion] = useState<(Ask & { done: (ok: boolean) => void }) | null>(null);
  const [notice, setNotice] = useState<{ text: string; kind: 'ok' | 'error' } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>();

  const ask = useCallback(
    (a: Ask) =>
      new Promise<boolean>((resolve) =>
        setQuestion({ ...a, done: (ok) => { setQuestion(null); resolve(ok); } }),
      ),
    [],
  );
  const notify = useCallback((text: string, kind: 'ok' | 'error' = 'ok') => {
    clearTimeout(timer.current);
    setNotice({ text, kind });
    // エラーは読み終えて閉じるまで残す
    if (kind === 'ok') timer.current = setTimeout(() => setNotice(null), 2500);
  }, []);
  const ui = useMemo(() => ({ ask, notify }), [ask, notify]);

  useEffect(() => {
    // 前面に戻ったとき・背面に回るときに、未保存があればすぐ書き込む
    const flush = () => void store.flush();
    document.addEventListener('visibilitychange', flush);
    return () => document.removeEventListener('visibilitychange', flush);
  }, []);

  const go = (t: Tab) => {
    setEditing(false);
    setAdding(false);
    setNotice(null);
    setTab(t);
  };

  if (s.status !== 'ready')
    return (
      <div className="boot">
        {s.status === 'error' && (
          <>
            <p>保存データを読み込めませんでした。データは消えていません。</p>
            <button type="button" className="btn primary" onClick={() => void store.init()}>もう一度読み込む</button>
          </>
        )}
      </div>
    );

  return (
    <UiContext.Provider value={ui}>
      <div className="app">
        {s.save === 'retrying' && (
          <div className="save-alert" role="alert">保存を再試行しています。アプリを閉じないでください</div>
        )}
        <main>
          {tab === 'counter' && editing && <EditScreen onEnd={() => setEditing(false)} />}
          {tab === 'counter' && !editing && (
            <Counter onAddProduct={() => { go('products'); setAdding(s.products.length === 0); }} />
          )}
          {tab === 'sales' && <Sales />}
          {tab === 'products' && (
            <Products adding={adding} onAddingDone={() => setAdding(false)} onEditLayout={() => { go('counter'); setEditing(true); }} />
          )}
          {tab === 'settings' && <Settings />}
          {notice && tab !== 'counter' && (
            <button type="button" className={`notice ${notice.kind}`} role="status" onClick={() => setNotice(null)}>
              {notice.text}{notice.kind === 'error' && <b>閉じる</b>}
            </button>
          )}
        </main>
        <nav className="tabs">
          {TABS.map((t) => (
            <button key={t.id} type="button" aria-current={tab === t.id ? 'page' : undefined} onClick={() => go(t.id)}>
              <svg viewBox="0 0 24 24" aria-hidden="true">{t.icon}</svg>
              {t.label}
            </button>
          ))}
        </nav>
        {question && (
          <div className="dialog-back">
            <div className="dialog" role="alertdialog" aria-modal="true" aria-label={question.title}>
              <strong>{question.title}</strong>
              <p>{question.body}</p>
              <div className="btn-row">
                <button type="button" className="btn" onClick={() => question.done(false)}>キャンセル</button>
                <button type="button" className={`btn ${question.danger ? 'danger solid' : 'primary'}`} onClick={() => question.done(true)}>{question.ok}</button>
              </div>
            </div>
          </div>
        )}
      </div>
    </UiContext.Provider>
  );
}
