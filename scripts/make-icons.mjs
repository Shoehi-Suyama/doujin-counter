// アイコンPNGを生成する（外部ライブラリ不使用）: npm run icons
import { deflateSync, crc32 } from 'node:zlib';
import { writeFileSync } from 'node:fs';

const box = (x, y, x0, y0, x1, y1, r) => {
  const dx = Math.max(x0 + r - x, 0, x - (x1 - r));
  const dy = Math.max(y0 + r - y, 0, y - (y1 - r));
  return x >= x0 && x <= x1 && y >= y0 && y <= y1 && dx * dx + dy * dy <= r * r;
};
// 0..1 座標。大きなボタン1つ＋小さなボタン2つ、大きなボタンに「＋」
const color = (x, y) => {
  if (box(x, y, 0.35, 0.36, 0.41, 0.64, 0.01) || box(x, y, 0.24, 0.47, 0.52, 0.53, 0.01)) return [255, 255, 255];
  if (box(x, y, 0.17, 0.2, 0.59, 0.8, 0.05)) return [200, 45, 25];
  if (box(x, y, 0.63, 0.2, 0.83, 0.48, 0.05)) return [255, 196, 0];
  if (box(x, y, 0.63, 0.52, 0.83, 0.8, 0.05)) return [11, 91, 211];
  return [255, 255, 255];
};
const chunk = (type, data) => {
  const body = Buffer.concat([Buffer.from(type), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
};
const png = (n) => {
  const S = 4;
  const raw = Buffer.alloc(n * (n * 3 + 1));
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const sum = [0, 0, 0];
      for (let a = 0; a < S * S; a++) {
        const c = color((i + ((a % S) + 0.5) / S) / n, (j + (Math.floor(a / S) + 0.5) / S) / n);
        c.forEach((v, k) => (sum[k] += v));
      }
      sum.forEach((v, k) => (raw[j * (n * 3 + 1) + 1 + i * 3 + k] = Math.round(v / (S * S))));
    }
  const head = Buffer.alloc(13);
  head.writeUInt32BE(n, 0);
  head.writeUInt32BE(n, 4);
  head.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', head),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
};
for (const [name, n] of [['apple-touch-icon', 180], ['icon-192', 192], ['icon-512', 512], ['favicon-32', 32]])
  writeFileSync(`public/${name}.png`, png(n));
