import { getSupabase } from "@/lib/booking/db";
import {
  ADVANCED_SECTION_KEYS,
  ADVANCED_SECTIONS,
  ADVANCED_SELECTABLE_SECTION_KEY_SET,
  ADVANCED_SELECTABLE_SECTIONS,
  ADVANCED_SELECTION_VERSION,
  BASIC_RESUME_SECTION_KEY,
  CORE_SECTIONS,
} from "@/lib/interview/shared-questions";
import { BASIC_SECTION_KEYS, BASIC_SECTIONS, LOOP_SECTIONS } from "@/lib/interview/question-banks-v3";
import { isTestInterview, selectTestQuestions } from "@/lib/interview/test-mode";
import {
  buildInterviewFlow,
  createLoopDefinitions,
  restoreFlowState,
  type FlowItem,
  type InterviewFlowState,
} from "@/lib/interview/flow";

export const MAX_ATTEMPTS = 3; // 每題最多作答次數
export const MAX_EMPLOYERS = 4; // 前僱主迴圈上限（甲方劇本 Q28 規則）
export const MAX_VIDEO_SECONDS = 90; // 單題錄製上限（前端強制）
export const MAX_VIDEO_SIZE = 60 * 1024 * 1024; // 60MB 直傳上限
export const MAX_PHOTO_SIZE = 10 * 1024 * 1024; // 照片直傳上限
export const PHOTO_ACCEPT = ["image/jpeg", "image/png"];
export const VIDEO_ACCEPT = ["video/webm", "video/mp4"];

export interface Interview {
  id: string;
  token: string;
  worker_name: string;
  /** 可選傭工編號（Advanced CV / 補充資料表單兼容） */
  maid_no?: string | null;
  resume_text: string | null;
  status: "pending" | "in_progress" | "processing" | "completed";
  report: Record<string, unknown> | null;
  customer_id: string | null;
  /** 計劃類型：basic=核實 CV；advanced=自製 CV（按所選分類動態出題） */
  plan?: "basic" | "advanced" | null;
  /** 新版含 ADVANCED_SELECTION_VERSION 標記；舊格式則保留 70 題主體＋basic-info 的歷史語義。 */
  sections?: string[] | null;
  /** 面試模式：continuous=整段錄製（Basic）；per-question=實時逐題（Advanced v2） */
  mode?: "continuous" | "per-question";
  generation_errors?: { stage?: string; message?: string }[] | null;
  /** 作品照片 [{kind, label, path}] */
  photos?: { kind: string; label: string; path: string }[] | null;
  /** 工人端可恢復流程狀態（服務端保存 memory answeredAt / delaySeconds） */
  flow_state?: InterviewFlowState | null;
  created_at: string;
}

export interface Question {
  id: string;
  question: string;
  focus: string | null;
  sort_order: number;
  /** 分類 key（公共題庫 = 表單章節；用戶自定義題目為 null） */
  category?: string | null;
  customer_id?: string | null;
  /** 各語言譯文：{ en, id, tl, zh } */
  translations?: Record<string, string> | null;
  /** 各語言 TTS 音頻 storage 路徑 */
  audio?: Record<string, string> | null;
  /** 評分標準（評分表題目 / DISC 選擇題） */
  rubric?: Record<string, unknown> | null;
}

export async function getInterviewByToken(token: string): Promise<Interview | null> {
  const supabase = getSupabase();
  if (!supabase) return null;
  const { data } = await supabase
    .from("interviews")
    .select("id, token, worker_name, maid_no, resume_text, status, report, customer_id, plan, sections, mode, photos, flow_state, generation_errors, created_at")
    .eq("token", token)
    .maybeSingle();
  return (data as Interview) || null;
}

/**
 * 取某位用戶的有效題目：「公共題庫（customer_id IS NULL）+ 自己的題目」。
 * ownerId 為 null 時只取公共題庫。
 * 工人端作答時，按該場面試的歸屬人取題；公共題排前（按 sort_order），自定義題排後。
 */
export async function getActiveQuestionsForOwner(ownerId: string | null): Promise<Question[]> {
  const supabase = getSupabase();
  if (!supabase) return [];
  let query = supabase
    .from("interview_questions")
    .select("id, customer_id, question, focus, sort_order, category, translations, audio, rubric")
    .eq("active", true);
  query = ownerId
    ? query.or(`customer_id.is.null,customer_id.eq.${ownerId}`)
    : query.is("customer_id", null);
  const { data } = await query
    .order("customer_id", { ascending: true, nullsFirst: true })
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true });
  if (!ownerId) return (data as Question[]) || [];
  const { data: preferences } = await supabase
    .from("interview_question_preferences")
    .select("question_id, active")
    .eq("customer_id", ownerId)
    .eq("active", false);
  const disabled = new Set((preferences || []).map((p) => p.question_id as string));
  return ((data as Question[]) || []).filter((q) =>
    q.customer_id || q.category === "basic-info" || String(q.category || "").startsWith("adv-") || !disabled.has(q.id)
  );
}

/** 舊面試維持原順序；新版按《可選分類》順序排列，自定義題始終在最後。 */
const LEGACY_FLOW_CATEGORY_ORDER = new Map(
  [...CORE_SECTIONS, ...ADVANCED_SECTIONS, ...BASIC_SECTIONS].map(
    (section, index) => [section.key, index] as const
  )
);
const MODULAR_FLOW_CATEGORY_ORDER = new Map(
  [...ADVANCED_SELECTABLE_SECTIONS, ...BASIC_SECTIONS].map(
    (section, index) => [section.key, index] as const
  )
);
const LEGACY_ADVANCED_KEY_SET = new Set(ADVANCED_SECTION_KEYS);
const CORE_CATEGORY_SET = new Set(CORE_SECTIONS.map((s) => s.key));
const BASIC_CATEGORY_SET = new Set(BASIC_SECTION_KEYS);

function sortForInterviewFlow<T extends { category?: string | null; sort_order: number; id: string }>(
  questions: T[],
  categoryOrder: ReadonlyMap<string, number> = LEGACY_FLOW_CATEGORY_ORDER
): T[] {
  return [...questions].sort((a, b) => {
    const ao = a.category ? (categoryOrder.get(a.category) ?? 900) : 1000;
    const bo = b.category ? (categoryOrder.get(b.category) ?? 900) : 1000;
    return ao - bo || (a.sort_order ?? 0) - (b.sort_order ?? 0) || a.id.localeCompare(b.id);
  });
}

/** 純選題邏輯，供資料庫取題及單元測試共用。 */
export function filterQuestionsForInterview(
  interview: Pick<Interview, "plan" | "sections">,
  all: Question[]
): Question[] {
  if (interview.plan === "advanced") {
    const rawSections = Array.isArray(interview.sections) ? interview.sections : [];
    // 舊面試只可能保存舊可選模組；新格式有版本標記，亦兼容直接寫入新章節 key 的資料。
    const modular = rawSections.includes(ADVANCED_SELECTION_VERSION) || rawSections.some(
      (section) => ADVANCED_SELECTABLE_SECTION_KEY_SET.has(section) && !LEGACY_ADVANCED_KEY_SET.has(section)
    );

    if (modular) {
      const picked = new Set(
        rawSections.filter((section) => ADVANCED_SELECTABLE_SECTION_KEY_SET.has(section))
      );
      if (rawSections.includes("comprehensive")) {
        picked.add("aptitude");
        picked.add("personality");
      }
      const includeBasicResume = rawSections.includes(BASIC_RESUME_SECTION_KEY);
      return sortForInterviewFlow(
        all.filter((q) =>
          !q.category ||
          picked.has(q.category) ||
          (includeBasicResume && BASIC_CATEGORY_SET.has(q.category || ""))
        ),
        MODULAR_FLOW_CATEGORY_ORDER
      );
    }

    // 舊格式：保留原 70 題主體＋basic-info，避免進行中的歷史面試因升級而改變題單。
    const picked = new Set(
      ADVANCED_SECTIONS.filter((section) => section.required).map((section) => section.key)
    );
    for (const section of rawSections) {
      if (LEGACY_ADVANCED_KEY_SET.has(section) || section === "comprehensive") picked.add(section);
    }
    if (picked.has("comprehensive")) {
      picked.add("aptitude");
      picked.add("personality");
    }
    return sortForInterviewFlow(all.filter(
      (q) => !q.category || CORE_CATEGORY_SET.has(q.category) || picked.has(q.category)
    ));
  }

  // basic / 無 plan（舊面試）：只出新版 Basic 章節 + 自定義題。
  const basicKeys = new Set(BASIC_SECTION_KEYS);
  return sortForInterviewFlow(all.filter(
    (q) => !q.category || basicKeys.has(q.category)
  ));
}

export async function getQuestionsForInterview(interview: Interview): Promise<Question[]> {
  const all = await getActiveQuestionsForOwner(interview.customer_id);
  // 快速測試面試：只取 2 條常規題，其他面試完全不受影響
  if (isTestInterview(interview.sections)) return selectTestQuestions(all);
  return filterQuestionsForInterview(interview, all);
}

/** 共用示範題庫（後台未指定歸屬人的題目） */
export async function getActiveQuestions(): Promise<Question[]> {
  return getActiveQuestionsForOwner(null);
}

/** 該面試每題的作答情況：attempts 次數 + 是否已通過 */
export async function getAnswerProgress(
  interviewId: string
): Promise<Record<string, { attempts: number; passed: boolean }>> {
  const supabase = getSupabase();
  if (!supabase) return {};
  const { data } = await supabase
    .from("interview_answers")
    .select("question_id, runtime_key, passed")
    .eq("interview_id", interviewId);
  const progress: Record<string, { attempts: number; passed: boolean }> = {};
  for (const a of data || []) {
    const qid = (a.runtime_key as string) || (a.question_id as string);
    if (!qid) continue;
    if (!progress[qid]) progress[qid] = { attempts: 0, passed: false };
    progress[qid].attempts += 1;
    if (a.passed) progress[qid].passed = true;
  }
  return progress;
}

/** 多場面試的作答題數統計（列表頁進度顯示用；只統計指定 id，避免全表掃描） */
export async function getAnswerCountsByInterview(interviewIds: string[]): Promise<Record<string, number>> {
  if (interviewIds.length === 0) return {};
  const supabase = getSupabase();
  if (!supabase) return {};
  const { data } = await supabase
    .from("interview_answers")
    .select("interview_id")
    .in("interview_id", interviewIds);
  const counts: Record<string, number> = {};
  for (const row of data || []) {
    const id = row.interview_id as string;
    counts[id] = (counts[id] || 0) + 1;
  }
  return counts;
}

/** 同一套純流程引擎供工人端與 API 使用，確保 runtimeKey / 雇主展開一致。 */
export function buildRuntimeFlowForInterview(
  interview: Interview,
  questions: Question[],
  employerCount?: number | null
): FlowItem[] {
  const state = restoreFlowState(interview.flow_state);
  return buildInterviewFlow({
    questions,
    plan: interview.plan === "advanced" ? "advanced" : "basic",
    employerCount: employerCount === undefined ? state.employerCount : employerCount,
    loopDefinitions: createLoopDefinitions(questions, LOOP_SECTIONS),
  });
}

export function getRuntimeLoopDefinitions(questions: Question[]) {
  return createLoopDefinitions(questions, LOOP_SECTIONS);
}

/** 當前應答的題目（順序作答）：第一個未通過的題 */
export function currentQuestion(
  questions: Question[],
  progress: Record<string, { attempts: number; passed: boolean }>
): Question | null {
  return questions.find((q) => !progress[q.id]?.passed) || null;
}
