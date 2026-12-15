/**
 * AI 評分引擎（甲方評分表，2026-10 v3）：
 * - binary 章節（嬰幼兒/小童/寵物/家務烹飪）：按完整 passCriteria/failCriteria 逐題 PASS/FAIL → 總分 + 三檔建議
 * - aptitude：scale 情境題按 bands 評 5/3/1 → M1-M4 模組分（各 /10）；DISC 選擇題計數 → 主導型
 * 失敗唔阻面試：單章失敗標「評分失敗」，其餘章節照樣輸出。
 */

import { getSupabase } from "@/lib/booking/db";
import {
  BINARY_TIERS,
  DISC_PROFILES,
  ASSESSMENT_SECTION_TITLES,
} from "@/lib/interview/question-banks-v3";
import { hasInterviewLlm, llmJson } from "@/lib/interview/llm";

export interface ScoredItem {
  question: string;
  answer: string;
  score: number;
  max: number;
  note: string;
}

export interface AssessmentMetadata {
  candidate?: string;
  nationality?: string;
  language?: string;
  interviewDate?: string;
  interviewer?: string;
  petType?: string;
}

export interface SectionAssessment {
  section: string;
  title: string;
  total: number;
  max: number;
  tier?: string;
  tierLabel?: string;
  /** 整章備註／需特別提醒事項 */
  note?: string;
  metadata?: AssessmentMetadata;
  invalidReason?: string;
  /** scale 章節嘅模組分（M1-M4） */
  modules?: { key: string; total: number; max: number }[];
  items: ScoredItem[];
}

export interface DiscAssessment {
  section: "disc";
  counts: { D: number; I: number; S: number; C: number };
  dominant: string;
  secondary: string;
  label: string;
  description: string;
  note?: string;
}

export type AssessmentEntry = SectionAssessment | DiscAssessment;

type RubricRow = {
  kind: string;
  max?: number;
  passKeys?: string[];
  failKeys?: string[];
  passCriteria?: string;
  failCriteria?: string;
  role?: string;
  bands?: Record<string, string>;
  module?: string;
  options?: { key: string; disc: string; text: Record<string, string> }[];
};

/** 調用 LLM 評一整章，返回逐題分數、依據及整章特別提醒。 */
async function llmScoreSectionOnce(
  items: { question: string; promptYue?: string; answer: string; rubric: RubricRow }[]
): Promise<{ scores: { score: number; note: string }[]; sectionNote: string }> {
  if (!hasLlm()) throw new Error("人工智能服務未配置，未能評分");
  const lines = items
    .map((it, i) => {
      const pass = it.rubric.passCriteria || (it.rubric.passKeys || []).join("；");
      const fail = it.rubric.failCriteria || (it.rubric.failKeys || []).join("；");
      return (
        `Q${i + 1}（題目）：${it.question}\n` +
        (it.promptYue ? `Q${i + 1}（粵語原題）：${it.promptYue}\n` : "") +
        `Q${i + 1}（工人回答）：${it.answer || "（無回答）"}\n` +
        (it.rubric.kind === "binary"
          ? `PASS 完整標準：${pass}。必須回答出全部必要行為；唔係答中一個關鍵詞就 Pass。FAIL 標準：${fail}。空答、拒答、答非所問或資料不足都是 0 分。`
          : `評分標準：5分＝${it.rubric.bands?.["5"] || ""}；3分＝${it.rubric.bands?.["3"] || ""}；1分＝${it.rubric.bands?.["1"] || ""}。只可以俾 5 / 3 / 1；空答或資料不足為 1 分。`)
      );
    })
    .join("\n\n");
  const scoreRule = items[0]?.rubric.kind === "binary"
    ? "每題 score 只可以是 1（Pass）或 0（Fail），絕對不可以使用 10 分制或其他數字。"
    : "每題 score 只可以是 5、3 或 1，絕對不可以使用其他數字。";
  const raw = await llmJson(
    `你係外傭面試評分員，嚴格按每題完整評分標準打分，唔好留情。${scoreRule}全部用繁體中文。只輸出 JSON：{\"scores\": [{\"score\": number, \"note\": string(一句評語，指出答中/缺少邊項必要行為)}], \"sectionNote\": string(整章面試備註及需特別提醒事項)}，scores 數組長度同題數一致。`,
    `【逐題評分】\n${lines}`
  );
  if (process.env.INTERVIEW_SCORING_DEBUG === "1") {
    console.log("[assess] raw scoring JSON:", raw.slice(0, 6000));
  }
  const parsed = JSON.parse(raw);
  const arr = Array.isArray(parsed.scores) ? parsed.scores : [];
  if (arr.length !== items.length) throw new Error(`評分數量不符：預期 ${items.length}，實際 ${arr.length}`);
  for (const [index, item] of items.entries()) {
    const value = Number(arr[index]?.score);
    if (item.rubric.kind === "binary" && value !== 0 && value !== 1) {
      throw new Error(`第 ${index + 1} 題 binary 分數非法：${String(arr[index]?.score)}`);
    }
    if (item.rubric.kind === "scale" && ![1, 3, 5].includes(value)) {
      throw new Error(`第 ${index + 1} 題 scale 分數非法：${String(arr[index]?.score)}`);
    }
  }
  const scores = items.map((it, i) => {
    const s = arr[i] || {};
    const rawScore = Number(s.score);
    let score: number;
    if (it.rubric.kind === "binary") score = it.answer.trim() && rawScore === 1 ? 1 : 0;
    else score = !it.answer.trim() ? 1 : rawScore === 5 ? 5 : rawScore === 3 ? 3 : 1;
    return { score, note: String(s.note || "").slice(0, 300) };
  });
  return { scores, sectionNote: String(parsed.sectionNote || "").slice(0, 600) };
}

/** 上游偶發錯誤／壞 JSON 時重試一次；仍失敗則由章節標記「評分失敗」並可稍後再生成。 */
export async function llmScoreSection(
  items: { question: string; promptYue?: string; answer: string; rubric: RubricRow }[]
): Promise<{ scores: { score: number; note: string }[]; sectionNote: string }> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      return await llmScoreSectionOnce(items);
    } catch (error) {
      lastError = error;
      if (attempt === 0) await new Promise((resolve) => setTimeout(resolve, 1500));
    }
  }
  throw lastError;
}

function hasLlm(): boolean {
  return hasInterviewLlm();
}

/**
 * 生成整場面試嘅評分結果（實時逐題模式）。
 * 只處理帶 rubric 嘅題目；冇 rubric 嘅章節直接跳過。
 */
export function binaryTierForScore(total: number) {
  return BINARY_TIERS.find((t) => total >= t.min) || BINARY_TIERS[BINARY_TIERS.length - 1];
}

export async function generateAssessments(interviewId: string): Promise<AssessmentEntry[]> {
  const supabase = getSupabase();
  if (!supabase) return [];

  const { data: interviewMeta } = await supabase
    .from("interviews")
    .select("worker_name, created_at, flow_state")
    .eq("id", interviewId)
    .maybeSingle();
  const flow = (interviewMeta?.flow_state || {}) as {
    lang?: string;
    supplement?: { data?: Record<string, unknown> };
  };
  const supplement = flow.supplement?.data || {};
  const metadata: AssessmentMetadata = {
    candidate: String(interviewMeta?.worker_name || ""),
    nationality: String(supplement.nationality || ""),
    language: String(flow.lang || ""),
    interviewDate: String(interviewMeta?.created_at || ""),
    interviewer: "人工智能面試評估員",
    petType: String(supplement.petType || ""),
  };

  const { data: answers } = await supabase
    .from("interview_answers")
    .select("question_id, question_text, transcript")
    .eq("interview_id", interviewId)
    .order("created_at", { ascending: true });
  if (!answers || answers.length === 0) return [];
  const nationalityAnswer = answers.find((a) => /what is your nationality/i.test(String(a.question_text || "")));
  if (!metadata.nationality && nationalityAnswer?.transcript) metadata.nationality = String(nationalityAnswer.transcript);

  const qids = [...new Set(answers.map((a) => a.question_id).filter(Boolean))] as string[];
  const { data: qrows } = await supabase
    .from("interview_questions")
    .select("id, rubric")
    .in("id", qids);
  const rubricMap = new Map(
    (qrows || []).map((q) => [q.id as string, (q.rubric || null) as RubricRow | null])
  );

  interface Row {
    section: string;
    question: string;
    promptYue?: string;
    answer: string;
    rubric: RubricRow;
  }
  const discRows: { answer: string; rubric: RubricRow }[] = [];
  for (const a of answers) {
    const rubric = a.question_id ? rubricMap.get(a.question_id as string) : null;
    if (rubric?.kind === "choice") {
      discRows.push({ answer: String(a.transcript || ""), rubric });
    }
  }

  // 按 category 分組（binary 章節 + comprehensive scale）
  const { data: qrowsWithCat } = await supabase
    .from("interview_questions")
    .select("id, category")
    .in("id", qids);
  const catMap = new Map((qrowsWithCat || []).map((q) => [q.id as string, q.category as string]));

  const byCategory = new Map<string, Row[]>();
  for (const a of answers) {
    const rubric = a.question_id ? rubricMap.get(a.question_id as string) : null;
    if (!rubric || rubric.kind === "choice") continue;
    const cat = a.question_id ? catMap.get(a.question_id as string) || "" : "";
    if (!cat) continue;
    const row: Row = {
      section: cat,
      question: a.question_text,
      promptYue: (rubric as { promptYue?: string }).promptYue,
      answer: String(a.transcript || ""),
      rubric,
    };
    if (!byCategory.has(cat)) byCategory.set(cat, []);
    byCategory.get(cat)!.push(row);
  }

  const out: AssessmentEntry[] = [];

  // ── binary 章節（infant-care / child-care / pet-care / housework-cooking）──
  for (const [cat, rows] of byCategory) {
    if (rows[0]?.rubric.kind !== "binary") continue;
    const title = ASSESSMENT_SECTION_TITLES[cat]?.zh || cat;
    try {
      const { scores, sectionNote } = await llmScoreSection(rows);
      const items: ScoredItem[] = rows.map((r, i) => ({
        question: r.promptYue || "中文題目未有提供",
        answer: r.answer,
        score: scores[i]?.score ?? 0,
        max: 1,
        note: scores[i]?.note ?? "",
      }));
      const total = items.reduce((s, it) => s + it.score, 0);
      const max = items.length;
      const tierDef = binaryTierForScore(total);
      out.push({
        section: cat,
        title,
        total,
        max,
        tier: tierDef.tier,
        tierLabel: tierDef.label.zh,
        note: sectionNote,
        metadata,
        items,
      });
    } catch (e) {
      console.error(`[assess] ${cat} 評分失敗:`, e);
      out.push({
        section: cat,
        title,
        total: 0,
        max: rows.length,
        tier: "failed",
        tierLabel: "評分失敗",
        note: "評分生成失敗，請重試；以下 0 分不是實際評分。",
        metadata,
        items: rows.map((r) => ({ question: r.promptYue || "中文題目未有提供", answer: r.answer, score: 0, max: 1, note: "未評分" })),
      });
    }
  }

  // ── aptitude：scale 情境題（M1-M4）；comprehensive 為舊數據兼容 ──
  const scaleRows = [...(byCategory.get("aptitude") || []), ...(byCategory.get("comprehensive") || [])]
    .filter((r) => r.rubric.kind === "scale");
  if (scaleRows.length > 0) {
    try {
      const { scores, sectionNote } = await llmScoreSection(scaleRows);
      const items: ScoredItem[] = scaleRows.map((r, i) => ({
        question: r.promptYue || "中文題目未有提供",
        answer: r.answer,
        score: scores[i]?.score ?? 1,
        max: 5,
        note: scores[i]?.note ?? "",
      }));
      // 模組分：每模組 2 題 × /5 = /10
      const modules = (["M1", "M2", "M3", "M4"] as const).map((m) => {
        const mItems = items.filter((_, i) => scaleRows[i].rubric.module === m);
        return { key: m, total: mItems.reduce((s, it) => s + it.score, 0), max: mItems.length * 5 };
      });
      out.push({
        section: "aptitude",
        title: ASSESSMENT_SECTION_TITLES.aptitude?.zh || ASSESSMENT_SECTION_TITLES.comprehensive?.zh || "綜合能力測試",
        // 原表只輸出 M1–M4，沒有跨模組總分或合格線。
        total: 0,
        max: 0,
        modules,
        note: sectionNote,
        metadata,
        items,
      });
    } catch (e) {
      console.error("[assess] aptitude 評分失敗:", e);
      out.push({
        section: "aptitude",
        title: ASSESSMENT_SECTION_TITLES.aptitude?.zh || "綜合能力測試",
        total: 0,
        max: 0,
        tier: "failed",
        tierLabel: "評分失敗",
        note: "評分生成失敗，請重試；以下分數不是實際評分。",
        metadata,
        items: scaleRows.map((r) => ({ question: r.promptYue || "中文題目未有提供", answer: r.answer, score: 0, max: 5, note: "未評分" })),
      });
    }
  }

  // DISC：選擇題計數（唔使 AI）
  if (discRows.length > 0) {
    const counts = { D: 0, I: 0, S: 0, C: 0 };
    let unanswered = 0;
    for (const d of discRows) {
      const opt = (d.rubric.options || []).find((o) => o.key === d.answer.trim().toUpperCase());
      if (opt && counts[opt.disc as keyof typeof counts] !== undefined) counts[opt.disc as "D" | "I" | "S" | "C"] += 1;
      else unanswered += 1;
    }
    const sorted = (Object.entries(counts) as [string, number][]).sort((a, b) => b[1] - a[1]);
    const answered = discRows.length - unanswered;
    const highest = sorted[0]?.[1] || 0;
    const leaders = answered > 0 ? sorted.filter(([, count]) => count === highest).map(([key]) => key) : [];
    const secondHighest = answered > leaders.length ? sorted[leaders.length]?.[1] || 0 : 0;
    const secondaryTypes = secondHighest > 0
      ? sorted.slice(leaders.length).filter(([, count]) => count === secondHighest).map(([key]) => key)
      : [];
    const profile = leaders.length === 1 ? DISC_PROFILES[leaders[0]] : null;
    const tieNote = leaders.length > 1 ? "主導型並列（原表沒有指定破平局規則）" : "";
    out.push({
      section: "disc",
      counts,
      dominant: leaders.join("/"),
      secondary: secondaryTypes.join("/"),
      label: profile?.label || (leaders.length > 1 ? `並列：${leaders.map((key) => DISC_PROFILES[key]?.label || key).join("、")}` : "未完成性格測試"),
      description: profile?.description || "",
      note: [unanswered > 0 ? `${unanswered} 題未作答` : "", tieNote].filter(Boolean).join("；") || undefined,
    });
  }

  return out;
}
