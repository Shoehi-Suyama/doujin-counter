import { closeDb, writeOps, type Op } from './db';

const JOURNAL = 'doujin-counter:journal';
export type SaveStatus = 'ok' | 'retrying';

/**
 * IndexedDB への書き込みを順番どおりに行う。
 * 書き終わるまでの操作は localStorage にも同期的に控えておき、
 * タップ直後にアプリが落ちても次回起動時に書き直せるようにする。
 */
export class Persister {
  private queue: Op[][] = [];
  private running: Promise<void> | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(private onStatus: (s: SaveStatus) => void) {}

  /** 前回書き残した操作があれば反映する */
  async recover() {
    let ops: Op[][] = [];
    try {
      ops = JSON.parse(localStorage.getItem(JOURNAL) ?? '[]');
    } catch {
      /* 控えが読めなければ IndexedDB の内容を正とする */
    }
    if (ops.length) {
      await writeOps(ops.flat());
      this.queue = [];
      this.journal();
    }
  }

  push(ops: Op[]) {
    this.queue.push(ops);
    this.journal();
    if (!this.timer) void this.flush();
  }

  /** 待機中の書き込みをすべて試みる。保存できたら true */
  async flush(): Promise<boolean> {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.running ??= this.drain().finally(() => (this.running = null));
    await this.running;
    return this.queue.length === 0;
  }

  private async drain() {
    while (this.queue.length) {
      const n = this.queue.length;
      try {
        await writeOps(this.queue.slice(0, n).flat());
      } catch (e) {
        console.error('保存に失敗しました。再試行します', e);
        closeDb();
        this.onStatus('retrying');
        this.timer = setTimeout(() => void this.flush(), 1000);
        return;
      }
      this.queue.splice(0, n);
      this.journal();
      this.onStatus('ok');
    }
  }

  private journal() {
    try {
      if (this.queue.length) localStorage.setItem(JOURNAL, JSON.stringify(this.queue));
      else localStorage.removeItem(JOURNAL);
    } catch {
      // 古い控えを残すと次回起動時に巻き戻るので消す
      try {
        localStorage.removeItem(JOURNAL);
      } catch {
        /* localStorage 自体が使えない */
      }
    }
  }
}
