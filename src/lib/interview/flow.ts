/**
 * 工人端逐題面試的純流程引擎。
 *
 * 此文件不可依賴 React / Next / Supabase，讓雇主迴圈、延遲記憶與恢復邏輯可獨立測試。
 */

export const ADVANCED_MAX_EMPLOYERS = 4;
export const BASIC_MAX_EMPLOYERS = 10;
export const MEMORY_DELAY_SECONDS = 600;
export const MEMORY_TIMEOUT_SECONDS = 900;

export type FlowPlan = "basic" | "advanced";
export type FlowLanguage = "en" | "id" | "tl" | "zh" | "yue";
export type FlowStep = "perq" | "employerCount" | "memoryWait" | "supplement" | "photos" | "attestation";
export type MemoryStatus = "idle" | "waiting" | "ready" | "timeout" | "completed";

export interface WorkerRubric {
  kind?: string;
  role?: string;
  options?: { key: string; text: Record<string, string> }[];
}

export interface FlowQuestion {
  id: string;
  question: string;
  category?: string | null;
  translations?: Record<string, string> | null;
  audio?: Record<string, string> | null;
  rubric?: Record<string, unknown> | WorkerRubric | null;
}

export interface WorkerQuestion {
  id: string;
  question: string;
  category: string | null;
  translations: Record<string, string>;
  audio: Record<string, string>;
  rubric: WorkerRubric | null;
}

/** 只輸出作答所需欄位，評分答案、DISC 映射與其他內部 rubric 永不送到工人端。 */
export function sanitizeWorkerQuestion(question: FlowQuestion): WorkerQuestion {
  const raw = (question.rubric || {}) as Record<string, unknown>;
  const kind = typeof raw.kind === "string" ? raw.kind : undefined;
  const role = typeof raw.role === "string" ? raw.role : undefined;
  const rubric: WorkerRubric = { ...(kind ? { kind } : {}), ...(role ? { role } : {}) };
  if (kind === "choice" && Array.isArray(raw.options)) {
    rubric.options = raw.options.flatMap((value) => {
      if (!value || typeof value !== "object") return [];
      const option = value as Record<string, unknown>;
      if (typeof option.key !== "string" || !/^[A-D]$/.test(option.key)) return [];
      const text: Record<string, string> = {};
      if (option.text && typeof option.text === "object" && !Array.isArray(option.text)) {
        for (const [lang, label] of Object.entries(option.text)) {
          if (typeof label === "string") text[lang] = label;
        }
      }
      return [{ key: option.key, text }];
    });
  }
  return {
    id: question.id,
    question: question.question,
    category: question.category || null,
    translations: { ...(question.translations || {}) },
    audio: { ...(question.audio || {}) },
    rubric: Object.keys(rubric).length > 0 ? rubric : null,
  };
}

export interface FlowItem {
  /** 普通題 = qid；雇主迴圈 = qid-eK。整場面試內唯一。 */
  runtimeKey: string;
  qid: string;
  display: string;
  displayTrans: Record<string, string>;
  category: string | null;
  /** 作答重試次數；雇主編號不再借用 attempt，避免不同合約互相覆蓋。 */
  attempt: number;
  employerIndex?: number;
  employerLabel?: string;
  kind?: string;
  role?: string;
  rubric: WorkerRubric | null;
}

export interface LoopSourceDefinition {
  countText: string;
  templates: { question: string }[];
}

export interface FlowLoopDefinition {
  category: string;
  countText: string;
  countQuestionId: string;
  templateQuestionIds: string[];
}

/** 將題庫模板定義綁定到數據庫 qid；不修改題庫本身。 */
export function createLoopDefinitions(
  questions: FlowQuestion[],
  sources: Record<string, LoopSourceDefinition>
): FlowLoopDefinition[] {
  const out: FlowLoopDefinition[] = [];
  for (const [category, source] of Object.entries(sources)) {
    const count = questions.find(
      (q) => q.category === category && q.question === source.countText
    );
    if (!count) continue;
    const templateQuestionIds = source.templates.flatMap((template) => {
      const match = questions.find(
        (q) => q.category === category && q.question === template.question
      );
      return match ? [match.id] : [];
    });
    out.push({ category, countText: source.countText, countQuestionId: count.id, templateQuestionIds });
  }
  return out;
}

export function maxEmployersForPlan(plan: FlowPlan): number {
  return plan === "advanced" ? ADVANCED_MAX_EMPLOYERS : BASIC_MAX_EMPLOYERS;
}

export function isValidEmployerCount(plan: FlowPlan, value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= 0 &&
    value <= maxEmployersForPlan(plan)
  );
}

function assertEmployerCount(plan: FlowPlan, count: number | null) {
  if (count !== null && !isValidEmployerCount(plan, count)) {
    throw new Error(`Invalid employer count for ${plan} plan`);
  }
}

function toFlowItem(question: FlowQuestion): FlowItem {
  const worker = sanitizeWorkerQuestion(question);
  return {
    runtimeKey: question.id,
    qid: question.id,
    display: question.question,
    displayTrans: worker.translations,
    category: worker.category,
    attempt: 1,
    kind: worker.rubric?.kind,
    role: worker.rubric?.role,
    rubric: worker.rubric,
  };
}

export interface BuildFlowOptions {
  questions: FlowQuestion[];
  plan: FlowPlan;
  employerCount: number | null;
  loopDefinitions?: FlowLoopDefinition[];
  employerPrefix?: (employerIndex: number) => string;
  employerLabel?: (employerIndex: number) => string;
}

/**
 * 建立實際作答題單：原迴圈模板永遠移除，再在數量題後展開 N 份。
 * memory-delayed 不在常規題單，僅由記憶狀態機於 600 秒後插入。
 */
export function buildInterviewFlow(options: BuildFlowOptions): FlowItem[] {
  const { questions, plan, employerCount } = options;
  assertEmployerCount(plan, employerCount);
  const loops = options.loopDefinitions || [];
  const byId = new Map(questions.map((q) => [q.id, q]));
  const loopByCountId = new Map(loops.map((loop) => [loop.countQuestionId, loop]));
  const templateIds = new Set(loops.flatMap((loop) => loop.templateQuestionIds));
  const items: FlowItem[] = [];

  for (const question of questions) {
    if (question.rubric?.role === "memory-delayed" || templateIds.has(question.id)) continue;
    items.push(toFlowItem(question));
    const loop = loopByCountId.get(question.id);
    if (!loop || !employerCount) continue;
    for (let k = 1; k <= employerCount; k += 1) {
      const prefix = options.employerPrefix?.(k) ?? `Employer #${k} — `;
      const label = options.employerLabel?.(k) ?? `Employer #${k}`;
      for (const templateId of loop.templateQuestionIds) {
        const template = byId.get(templateId);
        if (!template || template.rubric?.role === "memory-delayed") continue;
        const base = toFlowItem(template);
        items.push({
          ...base,
          runtimeKey: `${template.id}-e${k}`,
          display: prefix + template.question.replace(/\[k\]/g, String(k)),
          displayTrans: Object.fromEntries(
            Object.entries(base.displayTrans).map(([lang, text]) => [
              lang,
              prefix + text.replace(/\[k\]/g, String(k)),
            ])
          ),
          employerIndex: k,
          employerLabel: label,
        });
      }
    }
  }
  return items;
}

export function isLoopCountItem(item: FlowItem, loops: FlowLoopDefinition[]): boolean {
  return loops.some((loop) => loop.countQuestionId === item.qid && item.runtimeKey === item.qid);
}

export interface MemoryRuntimeItems {
  instruction: FlowItem | null;
  recall: FlowItem | null;
}

export function getMemoryRuntimeItems(questions: FlowQuestion[]): MemoryRuntimeItems {
  const instruction = questions.find((q) => q.rubric?.role === "memory-instruction");
  const recall = questions.find((q) => q.rubric?.role === "memory-delayed");
  return {
    instruction: instruction ? toFlowItem(instruction) : null,
    recall: recall ? toFlowItem(recall) : null,
  };
}

export interface MemoryFlowState {
  instructionRuntimeKey: string | null;
  recallRuntimeKey: string | null;
  /** 服務端收到立即複述答案的時間，客戶端不可指定。 */
  answeredAt: string | null;
  completedAt: string | null;
  /** 實際提交延遲回憶時，由服務端按 answeredAt 計算。 */
  delaySeconds: number | null;
  timedOut: boolean;
  status: MemoryStatus;
}

export interface SupplementFlowState {
  status: "pending" | "in_progress" | "completed";
  data: Record<string, unknown> | null;
}

export interface InterviewFlowState {
  version: 1;
  currentIndex: number;
  employerCount: number | null;
  lang: FlowLanguage;
  step: FlowStep;
  memory: MemoryFlowState;
  supplement: SupplementFlowState;
}

export function emptyMemoryState(): MemoryFlowState {
  return {
    instructionRuntimeKey: null,
    recallRuntimeKey: null,
    answeredAt: null,
    completedAt: null,
    delaySeconds: null,
    timedOut: false,
    status: "idle",
  };
}

export function createInitialFlowState(lang: FlowLanguage = "yue"): InterviewFlowState {
  return {
    version: 1,
    currentIndex: 0,
    employerCount: null,
    lang,
    step: "perq",
    memory: emptyMemoryState(),
    supplement: { status: "pending", data: null },
  };
}

export interface MemoryTiming {
  elapsedSeconds: number;
  remainingSeconds: number;
  status: "waiting" | "ready" | "timeout";
}

/** 邊界：599 等待、600 可作答、900 仍可作答、901 明確超時。 */
export function getMemoryTiming(answeredAt: string, nowMs: number): MemoryTiming {
  const answeredMs = new Date(answeredAt).getTime();
  const elapsedSeconds = Number.isFinite(answeredMs)
    ? Math.max(0, Math.floor((nowMs - answeredMs) / 1000))
    : 0;
  return {
    elapsedSeconds,
    remainingSeconds: Math.max(0, MEMORY_DELAY_SECONDS - elapsedSeconds),
    status:
      elapsedSeconds < MEMORY_DELAY_SECONDS
        ? "waiting"
        : elapsedSeconds > MEMORY_TIMEOUT_SECONDS
          ? "timeout"
          : "ready",
  };
}

function validDateString(value: unknown): string | null {
  return typeof value === "string" && Number.isFinite(new Date(value).getTime()) ? value : null;
}

/** 將數據庫/刷新後的不可信 JSON 正規化，並按服務器當前時間恢復記憶階段。 */
export function restoreFlowState(value: unknown, nowMs = Date.now()): InterviewFlowState {
  const initial = createInitialFlowState();
  if (!value || typeof value !== "object" || Array.isArray(value)) return initial;
  const raw = value as Record<string, unknown>;
  const languages: FlowLanguage[] = ["en", "id", "tl", "zh", "yue"];
  const steps: FlowStep[] = ["perq", "employerCount", "memoryWait", "supplement", "photos", "attestation"];
  const memoryRaw = raw.memory && typeof raw.memory === "object" && !Array.isArray(raw.memory)
    ? raw.memory as Record<string, unknown>
    : {};
  const answeredAt = validDateString(memoryRaw.answeredAt);
  // completedAt 是 v4 新增字段；兼容僅保存 status/answeredAt/delaySeconds 的早期恢復資料。
  const wasCompleted = memoryRaw.status === "completed" && Boolean(answeredAt);
  const memory: MemoryFlowState = {
    instructionRuntimeKey: typeof memoryRaw.instructionRuntimeKey === "string" ? memoryRaw.instructionRuntimeKey : null,
    recallRuntimeKey: typeof memoryRaw.recallRuntimeKey === "string" ? memoryRaw.recallRuntimeKey : null,
    answeredAt,
    completedAt: validDateString(memoryRaw.completedAt),
    delaySeconds: typeof memoryRaw.delaySeconds === "number" && Number.isFinite(memoryRaw.delaySeconds)
      ? Math.max(0, Math.floor(memoryRaw.delaySeconds))
      : null,
    timedOut: memoryRaw.timedOut === true,
    status: wasCompleted
      ? "completed"
      : answeredAt
        ? getMemoryTiming(answeredAt, nowMs).status
        : "idle",
  };
  const supplementRaw = raw.supplement && typeof raw.supplement === "object" && !Array.isArray(raw.supplement)
    ? raw.supplement as Record<string, unknown>
    : {};
  const supplementStatus = ["pending", "in_progress", "completed"].includes(String(supplementRaw.status))
    ? supplementRaw.status as SupplementFlowState["status"]
    : "pending";
  return {
    version: 1,
    currentIndex: typeof raw.currentIndex === "number" && Number.isInteger(raw.currentIndex)
      ? Math.min(10_000, Math.max(0, raw.currentIndex))
      : 0,
    employerCount: typeof raw.employerCount === "number" && Number.isInteger(raw.employerCount)
      ? Math.min(BASIC_MAX_EMPLOYERS, Math.max(0, raw.employerCount))
      : null,
    lang: languages.includes(raw.lang as FlowLanguage) ? raw.lang as FlowLanguage : "yue",
    step: steps.includes(raw.step as FlowStep) ? raw.step as FlowStep : "perq",
    memory,
    supplement: {
      status: supplementStatus,
      data: supplementRaw.data && typeof supplementRaw.data === "object" && !Array.isArray(supplementRaw.data)
        ? supplementRaw.data as Record<string, unknown>
        : null,
    },
  };
}

export interface FlowAnswerRecord {
  question_id?: string | null;
  runtime_key?: string | null;
  attempt?: number | null;
}

/**
 * 舊面試續答推導：flow_state 為空但已有落庫作答時，按作答記錄推算續答位置。
 * 兼容 v3 數據：雇主迴圈舊答案以 question_id + attempt（第幾位雇主）存儲，映射為 qid-eK。
 * 無作答時返回 null；有保存進度時調用方應直接使用保存進度，不要調用此函數。
 */
export function deriveResumeStateFromAnswers(options: {
  questions: FlowQuestion[];
  plan: FlowPlan;
  answers: FlowAnswerRecord[];
  loopDefinitions?: FlowLoopDefinition[];
  base?: InterviewFlowState;
}): InterviewFlowState | null {
  const { questions, plan, answers } = options;
  if (!answers.length) return null;
  const base = options.base || createInitialFlowState();
  const loops = options.loopDefinitions || [];
  const templateIds = new Set(loops.flatMap((l) => l.templateQuestionIds));
  const maxEmployers = maxEmployersForPlan(plan);

  const answered = new Set<string>();
  let employerCount: number | null = null;
  for (const a of answers) {
    const qid = a.question_id || null;
    const runtimeKey = a.runtime_key || qid;
    if (!runtimeKey) continue;
    if (qid && templateIds.has(qid) && runtimeKey === qid) {
      // 舊 v3 雇主題：attempt = 第幾位雇主（不是重答次數）
      const k = Math.min(maxEmployers, Math.max(1, Math.floor(a.attempt || 1)));
      answered.add(`${qid}-e${k}`);
      employerCount = Math.max(employerCount || 0, k);
      continue;
    }
    answered.add(runtimeKey);
    // v4 雇主實例 key（qid-eK）同樣可恢復雇主數
    const instance = /^(.*)-e(\d+)$/.exec(runtimeKey);
    if (instance && templateIds.has(instance[1])) {
      const k = Math.min(maxEmployers, Number(instance[2]));
      if (k >= 1) employerCount = Math.max(employerCount || 0, k);
    }
  }

  // 數量題已答但無雇主作答：有後續題作答 = 當時選了 0；否則回到數量選擇步驟。
  let step: FlowStep = "perq";
  if (employerCount === null && loops.length > 0) {
    const countLoop = loops.find((l) => answered.has(l.countQuestionId));
    if (countLoop) {
      const itemsNoLoop = buildInterviewFlow({ questions, plan, employerCount: null, loopDefinitions: loops });
      const countIdx = itemsNoLoop.findIndex((it) => it.runtimeKey === countLoop.countQuestionId);
      const laterAnswered = countIdx >= 0 && itemsNoLoop.slice(countIdx + 1).some((it) => answered.has(it.runtimeKey));
      if (!laterAnswered) {
        return {
          ...base,
          currentIndex: Math.max(0, countIdx),
          employerCount: null,
          step: "employerCount",
        };
      }
      employerCount = 0;
    }
  }

  const items = buildInterviewFlow({ questions, plan, employerCount, loopDefinitions: loops });
  const firstUnanswered = items.findIndex((it) => !answered.has(it.runtimeKey));
  if (firstUnanswered >= 0) {
    return { ...base, currentIndex: firstUnanswered, employerCount, step };
  }
  // 常規題全部已答：advanced 進入補充資料；只有包含作品照片分類時才恢復到照片步驟。
  if (plan === "advanced") {
    const hasPortfolio = questions.some((q) => q.category === "adv-portfolio");
    step = base.supplement.status === "completed"
      ? hasPortfolio ? "photos" : "perq"
      : "supplement";
  }
  return { ...base, currentIndex: items.length, employerCount, step };
}

/** 最終提交必答題：常規動態題單 + 成對出現的延遲回憶題。 */
export function getRequiredFlowItems(options: BuildFlowOptions): FlowItem[] {
  const items = buildInterviewFlow(options);
  const memory = getMemoryRuntimeItems(options.questions);
  if (memory.instruction && memory.recall) items.push(memory.recall);
  return items;
}

export function missingRequiredRuntimeKeys(
  required: FlowItem[],
  answeredRuntimeKeys: Iterable<string>
): string[] {
  const answered = new Set(answeredRuntimeKeys);
  return required.filter((item) => !answered.has(item.runtimeKey)).map((item) => item.runtimeKey);
}
