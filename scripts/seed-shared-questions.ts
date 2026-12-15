/**
 * 公共題庫種子腳本：舊 Basic 72 題（保留 5 個可選分類）+ Basic50 / Core70 + Advanced 附加題庫
 *
 * 用法：
 *   npm run seed:questions                    # 插入缺失題目 + 為缺譯文/音頻嘅題目生成資產
 *   npm run seed:questions -- --force         # 全部重新生成 5 語譯文 + TTS 音頻
 *   npm run seed:questions -- --limit 3       # 只處理前 3 題（試跑用）
 *   npm run seed:questions -- --set advanced  # 只種 basic-info（舊面試兼容）+ elderly-care 共 16 題
 *   npm run seed:questions -- --set core70    # 只種 Advanced v2 主體審查表題庫（11 章節 70 題）
 *   npm run seed:questions -- --force --lang yue        # 只重新生成粵語音頻
 *   npm run seed:questions -- --force --lang zh,yue     # 只重新生成普通話 + 粵語
 *
 * 需要 .env.local 配置：SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY
 * 以及 MiniMax/Gemini key，或本地 INTERVIEW_AI_PROVIDER=openhubs + OPENHUBS_API_KEY，用於翻譯 + TTS。
 *
 * 冪等：以「章節 + 題目原文」匹配已有公共題（customer_id IS NULL），可反覆運行；
 * existing row 會校正 rubric / category / active / sort_order，不會改寫 question_text；
 * 舊 comprehensive 題按原文遷移到 aptitude / personality，舊版 8 題模組保持下線；
 * 已齊 5 語譯文 + 音頻嘅題目會自動跳過（斷點續跑）。
 */
import { readFileSync } from "fs";
import { resolve } from "path";

// ─── 載入 .env.local / .env（動態 import 之前完成，模塊頂層會讀 env） ───
for (const file of [".env.local", ".env"]) {
  try {
    const content = readFileSync(resolve(process.cwd(), file), "utf-8");
    for (const line of content.split("\n")) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m && process.env[m[1]] === undefined) {
        process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
      }
    }
  } catch {
    /* 文件不存在則跳過 */
  }
}

const FORCE = process.argv.includes("--force");
const limitIdx = process.argv.indexOf("--limit");
const LIMIT = limitIdx >= 0 ? Number(process.argv[limitIdx + 1]) || 0 : 0;

const LANGS = ["en", "id", "tl", "zh", "yue"] as const;
type LangCode = (typeof LANGS)[number];

/** --lang yue / --lang zh,yue：僅處理指定語言（省略 = 全部 5 語） */
const langIdx = process.argv.indexOf("--lang");
const LANG_FILTER: LangCode[] | undefined =
  langIdx >= 0
    ? (process.argv[langIdx + 1] || "")
        .split(",")
        .map((s) => s.trim())
        .filter((s): s is LangCode => (LANGS as readonly string[]).includes(s))
    : undefined;
if (langIdx >= 0 && (!LANG_FILTER || LANG_FILTER.length === 0)) {
  console.error(`✗ --lang 參數無效，可用語言：${LANGS.join(",")}`);
  process.exit(1);
}
const TARGET_LANGS: readonly LangCode[] = LANG_FILTER?.length ? LANG_FILTER : LANGS;

async function main() {
  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    console.error("✗ 缺少 SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY，請先配置 .env.local");
    process.exit(1);
  }
  if (!process.env.MINIMAX_API_KEY && !process.env.GEMINI_API_KEY && !process.env.OPENHUBS_API_KEY) {
    console.warn("⚠ 未配置面試 AI key：題目會入庫，但無法生成譯文同 TTS 音頻");
  }

  const { getSupabase } = await import("../src/lib/booking/db");
  const { generateQuestionAssets } = await import("../src/lib/interview/tts");
  const {
    SHARED_QUESTIONS,
    ADVANCED_QUESTIONS,
    CORE70_QUESTIONS,
    REACTIVATED_SHARED_SECTION_KEY_SET,
  } = await import("../src/lib/interview/shared-questions");
  const {
    BASIC50_QUESTIONS,
    ASSESSMENT_QUESTIONS,
    APTITUDE_QUESTIONS,
    PERSONALITY_QUESTIONS,
  } = await import("../src/lib/interview/question-banks-v3");

  /** --set basic/advanced/core70/basic-v3/assessments：只種對應題庫；缺省 = 全部 */
  const SET_FILTER = process.argv.includes("--set") ? process.argv[process.argv.indexOf("--set") + 1] : "";
  const SHARED_SET = ["advanced", "core70", "basic-v3", "assessments"].includes(SET_FILTER) ? [] : SHARED_QUESTIONS;
  const ADVANCED_SET = ["basic", "core70", "basic-v3", "assessments"].includes(SET_FILTER) ? [] : ADVANCED_QUESTIONS;
  const CORE_SET = SET_FILTER === "core70" || SET_FILTER === "" ? CORE70_QUESTIONS : [];
  const BASIC_V3_SET = SET_FILTER === "basic-v3" || SET_FILTER === "" ? BASIC50_QUESTIONS : [];
  const ASSESS_SET = ["assessments", "advanced", ""].includes(SET_FILTER)
    ? [...ASSESSMENT_QUESTIONS, ...APTITUDE_QUESTIONS, ...PERSONALITY_QUESTIONS]
    : [];
  type SeedItem = { section: string; question: string; rubric?: Record<string, unknown>; active?: boolean };
  const ALL_SEED: SeedItem[] = [
    // 只有《可選分類》仍使用的 5 章恢復啟用；行政資料及其餘重複舊章節繼續封存。
    ...SHARED_SET.map((q) => ({ ...q, active: REACTIVATED_SHARED_SECTION_KEY_SET.has(q.section) })),
    ...CORE_SET,
    ...BASIC_V3_SET,
    ...ASSESS_SET,
    ...ADVANCED_SET,
  ];

  const supabase = getSupabase();
  if (!supabase) {
    console.error("✗ Supabase 連接失敗");
    process.exit(1);
  }

  const queue = LIMIT > 0 ? ALL_SEED.slice(0, LIMIT) : ALL_SEED;
  const langNote = LANG_FILTER?.length ? `，限 ${TARGET_LANGS.join("/")} 語音頻` : "";
  console.log(
    `公共題庫種子：共 ${queue.length} 題（舊公共題 ${SHARED_SET.length} + Core70 ${CORE_SET.length} + Basic50 ${BASIC_V3_SET.length} + 評分/能力/DISC ${ASSESS_SET.length} + Advanced基本資料及長者 ${ADVANCED_SET.length}）${FORCE ? "（強制重新生成）" : ""}${langNote}\n`
  );

  // 已有公共題按「章節|題目原文」索引；只有 comprehensive 允許跨章節遷移，
  // 避免 Basic / Core70 / Advanced 的同文題目互相覆蓋或改寫 question_text。
  const { data: existingRows, error: loadErr } = await supabase
    .from("interview_questions")
    .select("id, question, category, sort_order, translations, audio, active")
    .is("customer_id", null);
  if (loadErr) {
    console.error("✗ 讀取已有題目失敗:", loadErr.message);
    process.exit(1);
  }
  const existingRowsData = existingRows || [];
  const existing = new Map(
    existingRowsData.map((r) => [`${r.category as string}|${r.question as string}`, r])
  );

  // 僅在處理新評分題庫時清理其舊版：現行同文題會在下方遷移並重新啟用，
  // 其餘 comprehensive 及舊 8 題模組全部保持下線。
  let deactivated = 0;
  if (ASSESS_SET.length > 0) {
    const currentTexts = new Map<string, Set<string>>();
    for (const item of ASSESS_SET) {
      if (!currentTexts.has(item.section)) currentTexts.set(item.section, new Set());
      currentTexts.get(item.section)!.add(item.question);
    }
    const replacedCategories = new Set([
      "comprehensive", "personality", "aptitude", "infant-care", "child-care", "pet-care", "housework-cooking",
    ]);
    const staleIds = existingRowsData
      .filter((r) => r.active !== false && replacedCategories.has(String(r.category)))
      .filter((r) => String(r.category) === "comprehensive" || !currentTexts.get(String(r.category))?.has(String(r.question)))
      .map((r) => r.id as string);
    if (staleIds.length > 0) {
      const { error } = await supabase.from("interview_questions").update({ active: false }).in("id", staleIds);
      if (error) {
        console.error("✗ 舊題下線失敗:", error.message);
        process.exit(1);
      }
      deactivated = staleIds.length;
    }
  }

  const claimedExistingIds = new Set<string>();
  let inserted = 0;
  let updated = 0;
  let migrated = 0;
  let skipped = 0;
  let assetsOk = 0;
  let assetsFailed = 0;

  for (const [i, item] of queue.entries()) {
    const no = String(i + 1).padStart(2, " ");
    const short = item.question.length > 60 ? `${item.question.slice(0, 57)}…` : item.question;

    // 1) 先找同章節同文題；找不到時僅遷移舊 comprehensive 的同文題。
    let row = existing.get(`${item.section}|${item.question}`);
    if (!row && (item.section === "aptitude" || item.section === "personality")) {
      row = existingRowsData.find(
        (r) => r.category === "comprehensive" && r.question === item.question && !claimedExistingIds.has(r.id as string)
      );
    }
    let id = row?.id as string | undefined;
    if (row) claimedExistingIds.add(id!);

    if (!id) {
      const { data, error } = await supabase
        .from("interview_questions")
        .insert({
          question: item.question,
          category: item.section,
          sort_order: i,
          active: item.active ?? true,
          customer_id: null,
          rubric: item.rubric ?? null,
        })
        .select("id")
        .single();
      if (error || !data) {
        console.error(`✗ [${no}] 插入失敗：${short}\n  ${error?.message}`);
        assetsFailed += 1;
        continue;
      }
      id = data.id as string;
      inserted += 1;
    } else {
      // existing row 一律校正四個欄位；不更新 question，亦唔郁譯文音頻。
      const wasLegacyComprehensive = row!.category === "comprehensive" && row!.category !== item.section;
      const { error } = await supabase
        .from("interview_questions")
        .update({
          category: item.section,
          sort_order: i,
          active: item.active ?? true,
          rubric: item.rubric ?? null,
        })
        .eq("id", id);
      if (error) {
        console.error(`✗ [${no}] 更新失敗：${short}\n  ${error.message}`);
        assetsFailed += 1;
        continue;
      }
      updated += 1;
      if (wasLegacyComprehensive) migrated += 1;
    }

    // 2) 檢查資產完整性（目標語言的譯文 + 音頻），齊就跳過
    // 遷移後沿用原 row 的資產，避免 category 改變導致誤判為缺失。
    const translations = (row?.translations || {}) as Record<string, string>;
    const audio = (row?.audio || {}) as Record<string, string>;
    const options = (item.rubric?.options as { key: string; disc: string; text: Record<string, string> }[] | undefined) || [];
    const optionsComplete = item.rubric?.kind !== "choice" || options.every((opt) =>
      ["id", "tl", "yue"].every((lang) => Boolean(opt.text?.[lang]))
    );
    const complete =
      id &&
      row &&
      optionsComplete &&
      TARGET_LANGS.every((l) => translations[l]) &&
      TARGET_LANGS.every((l) => audio[l]);
    if (complete && !FORCE) {
      skipped += 1;
      console.log(`– [${no}] 已齊全，跳過：${short}`);
      continue;
    }

    // 3) 生成譯文 + TTS 音頻（--lang 時僅生成目標語言，其餘保留）
    process.stdout.write(`… [${no}] 生成譯文/音頻：${short} `);
    try {
      const assets = await generateQuestionAssets(id, item.question, LANG_FILTER);
      const okLangs = TARGET_LANGS.filter((l) => assets.audio[l]).length;
      const total = TARGET_LANGS.length;
      if (assets.warnings.length) {
        assetsFailed += 1;
        console.log(`\n⚠ 部分失敗（音頻 ${okLangs}/${total}）：`);
        for (const w of assets.warnings) console.log(`    ${w.split("\n")[0]}`);
      } else {
        assetsOk += 1;
        console.log(`✓（音頻 ${okLangs}/${total}）`);
      }
    } catch (e) {
      assetsFailed += 1;
      console.log(`\n✗ 生成失敗：${e instanceof Error ? e.message : String(e)}`);
    }

    // 4) DISC 選擇題：翻譯選項文本（zh 原文 → id/tl/yue）並回寫 rubric
    if (item.rubric?.kind === "choice" && id) {
      const { translateQuestion } = await import("../src/lib/interview/tts");
      let changed = false;
      for (const opt of options) {
        if (!opt.text?.zh) continue;
        if (opt.text.id && opt.text.tl && opt.text.yue) continue; // 已翻譯
        try {
          const t = await translateQuestion(opt.text.zh);
          opt.text = { ...opt.text, id: t.id || opt.text.id || "", tl: t.tl || opt.text.tl || "", yue: t.yue || opt.text.yue || "" };
          changed = true;
        } catch (e) {
          console.log(`\n⚠ DISC 選項翻譯失敗（${opt.key}）：${e instanceof Error ? e.message : String(e)}`);
        }
      }
      if (changed) {
        const { error: rubErr } = await supabase
          .from("interview_questions")
          .update({ rubric: item.rubric })
          .eq("id", id);
        if (rubErr) console.log(`\n⚠ rubric 回寫失敗：${rubErr.message}`);
      }
    }
  }

  console.log(`\n完成：新增 ${inserted}｜更新 ${updated}（comprehensive 遷移 ${migrated}）｜舊題下線 ${deactivated}｜資產已齊跳過 ${skipped}｜音頻生成成功 ${assetsOk}｜失敗 ${assetsFailed}`);
  if (assetsFailed > 0) {
    console.log("有失敗項，可稍後再跑一次（已齊全嘅會自動跳過）");
    process.exit(2);
  }
}

main().catch((e) => {
  console.error("✗ 執行失敗:", e);
  process.exit(1);
});
