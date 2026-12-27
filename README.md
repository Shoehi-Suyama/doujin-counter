# 即売会カウンター

同人誌即売会の販売数と売上を、商品ボタンのタップだけで記録する iPhone 向け PWA。
通信・サーバー・外部 API は使わず、データはすべて端末内（IndexedDB）に保存する。

## 開発

```
npm install
npm run dev      # 開発サーバー（Service Worker は無効）
npm test         # 集計・配置・保存・復元のテスト
npm run build    # dist/ を生成（sw.js も自動生成）
npm run preview  # 本番ビルドの確認（オフライン動作はこちらで確認）
npm run icons    # アイコンPNGを再生成
```

iPhone で使うには `dist/` を HTTPS で公開する必要がある（`.github/workflows` は GitHub Pages 用）。

## 構成

- `src/core/` 集計・配置計算・CSV・バックアップ検証（画面に依存しない関数）
- `src/data/` IndexedDB への保存と状態管理
- `src/ui/` 4画面と配置編集
- `scripts/sw-template.js` オフライン用 Service Worker のひな形

## 設計上の決まり

- 販売記録は、販売時点の商品名と価格を写し取る。価格変更や商品削除は過去の記録に影響しない。
- 取り消しは記録を消さず `canceledAt` を付ける。
- 途中で価格を変えた商品は、商品別集計で価格ごとに行を分ける。
- 残り在庫は「仕入れ総数 − 全イベントの有効な販売数」で求める。在庫が 0 でも販売は止めない。
- 配置は横12マスのグリッド座標で保存する。重なりとはみ出しは `src/core/layout.ts` が防ぐ。
- 保存前の操作は localStorage にも控え、保存失敗や強制終了の後に書き直す。
- アプリの更新は、すべて閉じて次に起動したときに反映される（販売中に切り替わらない）。
