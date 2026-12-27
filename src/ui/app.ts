import { createContext, useContext, useSyncExternalStore } from 'react';
import { createStore } from '../data/store';

export const store = createStore();
export const useStore = () => useSyncExternalStore(store.subscribe, store.get);

export interface Ask {
  title: string;
  body: string;
  ok: string;
  danger?: boolean;
}
export interface AppUi {
  ask: (a: Ask) => Promise<boolean>;
  notify: (text: string, kind?: 'ok' | 'error') => void;
}
export const UiContext = createContext<AppUi>(null!);
export const useUi = () => useContext(UiContext);

/** ファイルを書き出す。iPhone では共有シート（「"ファイル"に保存」）、それ以外ではダウンロード */
export async function exportFile(name: string, type: string, text: string): Promise<'done' | 'canceled'> {
  const file = new File([text], name.replace(/[\\/:*?"<>|\s]+/g, '_'), { type });
  if (navigator.maxTouchPoints > 1 && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return 'done';
    } catch (e) {
      if ((e as Error).name === 'AbortError') return 'canceled';
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return 'done';
}
