/** レイアウト用グリッド上の矩形。単位はマス（横 COLS マス、マスは正方形） */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Product {
  id: string;
  name: string;
  /** 税込・円 */
  price: number;
  category: string;
  color: string;
  order: number;
  visible: boolean;
  /**
   * 仕入れた総数。残り在庫は「総数 − これまでの有効な販売数」で求めるので、
   * 販売・取り消し・リセットのたびに在庫を書き換える必要がなく、ずれない。null は在庫管理なし
   */
  stockTotal: number | null;
  /** 非表示のまま初期配置に戻した商品などは null。表示時に空き場所へ置く */
  layout: Rect | null;
}

export interface SaleEvent {
  id: string;
  name: string;
  /** YYYY-MM-DD */
  date: string;
  createdAt: number;
}

/** 販売1件。商品名と価格は販売時点の値を写し取る */
export interface Sale {
  id: string;
  seq: number;
  eventId: string;
  productId: string;
  name: string;
  price: number;
  qty: number;
  at: number;
  /** 取り消した時刻。null なら有効 */
  canceledAt: number | null;
}

export interface AppData {
  products: Product[];
  events: SaleEvent[];
  sales: Sale[];
  currentEventId: string;
}
