/** 網站統一使用粵語（繁體・香港）。 */
export const LOCALES = [{ key: "yue", label: "粵語", short: "繁", htmlLang: "zh-HK" }] as const;

export type LocaleKey = "yue" | "cmn" | "en";

export const DEFAULT_LOCALE: LocaleKey = "yue";

export function isLocaleKey(value: string | null): value is LocaleKey {
  return value === DEFAULT_LOCALE;
}
