/** 傭易做品牌常量 */

export const brand = {
  name: "傭易做",
  nameFull: "傭易做服務有限公司",
  nameCn: "傭易做",
  tagline: "連結僱主與工人・一站式服務安排",
  taglineEn: "連結人心，照顧所需",
  /** 品牌漸變：靛藍 → 青 */
  gradientFrom: "#4cb896",
  gradientTo: "#2a9470",
  /** 淺底點綴色（需要更高對比度時用深靛） */
  accent: "#35a07a",
  accentDeep: "#2a8163",
} as const;

export const contact = {
  email: "hello@nexuslink.services",
  phone: "+852 0000 0000",
  /**
   * 公司 WhatsApp 號碼（wa.me 格式：純數字，帶區號，冇 + / 空格 / 連字號）。
   * TODO: 用戶尚未提供實際號碼——收到後直接替換下面呢個值即可全站生效。
   */
  whatsappNumber: "85200000000",
} as const;

/** 全站 WhatsApp 對話鏈接 */
export const whatsappLink = `https://wa.me/${contact.whatsappNumber}`;

/** 滾動 reveal 統一參數（對齊 lighthare：0.85s cubic-bezier(.18,.7,.2,1)） */
export const REVEAL_EASE = [0.18, 0.7, 0.2, 1] as const;

/** 全站統一使用中文品牌名。 */
export function brandName(_locale: string): string {
  void _locale;
  return brand.nameCn;
}
