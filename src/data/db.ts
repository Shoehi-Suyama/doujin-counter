import type { Product, Sale, SaleEvent } from '../core/types';

export const DB_NAME = 'doujin-counter';
const STORES = ['products', 'events', 'sales', 'meta'] as const;
type StoreName = (typeof STORES)[number];

export interface Meta {
  id: 'app';
  currentEventId: string;
}

/** すべて「同じ操作を2回適用しても結果が同じ」書き込みだけにする（再送しても二重計上しない） */
export type Op =
  | { t: 'put'; s: 'products'; v: Product }
  | { t: 'put'; s: 'events'; v: SaleEvent }
  | { t: 'put'; s: 'sales'; v: Sale }
  | { t: 'put'; s: 'meta'; v: Meta }
  | { t: 'del'; s: StoreName; k: string }
  | { t: 'clear'; s: StoreName };

let conn: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  conn ??= new Promise<IDBDatabase>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('IndexedDB open timeout')), 8000);
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      for (const s of STORES) req.result.createObjectStore(s, { keyPath: 'id' });
    };
    req.onsuccess = () => {
      clearTimeout(timer);
      const db = req.result;
      db.onclose = () => (conn = null);
      db.onversionchange = () => closeDb();
      resolve(db);
    };
    req.onerror = () => {
      clearTimeout(timer);
      reject(req.error);
    };
  }).catch((e) => {
    conn = null;
    throw e;
  });
  return conn;
}

/** iOS はバックグラウンド復帰後に接続が切れることがあるため、失敗時は閉じて開き直す */
export function closeDb() {
  void conn?.then((db) => db.close()).catch(() => {});
  conn = null;
}

export async function writeOps(ops: Op[]): Promise<void> {
  const db = await open();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORES, 'readwrite', { durability: 'strict' });
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? new Error('transaction aborted'));
    for (const op of ops) {
      const store = tx.objectStore(op.s);
      if (op.t === 'put') store.put(op.v);
      else if (op.t === 'del') store.delete(op.k);
      else store.clear();
    }
  });
}

export async function readAll() {
  const db = await open();
  return new Promise<{ products: Product[]; events: SaleEvent[]; sales: Sale[]; meta: Meta[] }>(
    (resolve, reject) => {
      const tx = db.transaction(STORES, 'readonly');
      const reqs = STORES.map((s) => tx.objectStore(s).getAll());
      tx.oncomplete = () => {
        const [products, events, sales, meta] = reqs.map((r) => r.result);
        resolve({ products, events, sales, meta });
      };
      tx.onabort = () => reject(tx.error ?? new Error('read aborted'));
    },
  );
}
