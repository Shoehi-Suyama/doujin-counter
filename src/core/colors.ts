/** 屋外でも判別しやすい濃色中心の配色。文字色は白か黒の読みやすい方を使う */
export const COLORS: { value: string; label: string }[] = [
  { value: '#c82d19', label: '赤' },
  { value: '#0b5bd3', label: '青' },
  { value: '#00754a', label: '緑' },
  { value: '#ffc400', label: '黄' },
  { value: '#6b3fa0', label: '紫' },
  { value: '#c2185b', label: 'ピンク' },
  { value: '#ff8a1f', label: 'オレンジ' },
  { value: '#8edcf5', label: '水色' },
  { value: '#75471f', label: '茶' },
  { value: '#2b2f36', label: '黒' },
];

export const nextColor = (used: string[]): string => {
  const count = (c: string) => used.filter((u) => u === c).length;
  return COLORS.reduce((best, c) => (count(c.value) < count(best.value) ? c : best)).value;
};

export function textOn(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return 1.05 / (l + 0.05) >= (l + 0.05) / 0.05 ? '#ffffff' : '#111111';
}
