const pad = (n: number) => String(n).padStart(2, '0');

export const yen = (n: number) => `${n.toLocaleString('ja-JP')}円`;

export const time = (ms: number) => {
  const d = new Date(ms);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
};

export const isoDate = (ms: number) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

export const eventLabel = (name: string) => name || 'イベント名未設定';

/** 全角数字・カンマ・「円」を許容して価格を読む。不正なら null */
export function parsePrice(input: string): number | null {
  const s = input.normalize('NFKC').replace(/[,\s円¥]/g, '');
  if (!/^\d{1,7}$/.test(s)) return null;
  return Number(s);
}
