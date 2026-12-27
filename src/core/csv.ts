import type { Sale } from './types';
import type { Row } from './stats';
import { isoDate, time } from './format';

const cell = (v: string | number) => {
  const s = String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** Excel でも文字化けしないよう BOM 付き・CRLF で出力する */
const toCsv = (rows: (string | number)[][]) =>
  '\ufeff' + rows.map((r) => r.map(cell).join(',') + '\r\n').join('');

export const summaryCsv = (rows: Row[]) =>
  toCsv([['商品名', '販売価格', '販売数', '売上金額'], ...rows.map((r) => [r.name, r.price, r.qty, r.amount])]);

export const historyCsv = (sales: Sale[]) =>
  toCsv([
    ['販売日', '販売時刻', '商品名', '販売価格', '数量', '売上金額', '状態', '取消時刻'],
    ...sales.map((s) => [
      isoDate(s.at),
      time(s.at),
      s.name,
      s.price,
      s.qty,
      s.price * s.qty,
      s.canceledAt === null ? '有効' : '取り消し済み',
      s.canceledAt === null ? '' : time(s.canceledAt),
    ]),
  ]);
