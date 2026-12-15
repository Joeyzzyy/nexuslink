import { parseError } from "./ai-errors";
import { getInterviewLlmProvider, hasInterviewLlm, llmJson, type LlmCallOptions } from "./llm";

export type ReportQuestionRefs = number[];

export interface ReportDecision {
  level: "priority" | "consider" | "caution" | "insufficient";
  rationale: string;
  confidence: "high" | "medium" | "low";
  confidenceReason: string;
}

export interface ResumeClaimCheck {
  claim: string;
  status: "consistent" | "partial" | "contradiction" | "unverified";
  resumeEvidence: string;
  interviewEvidence: string;
  questionRefs: ReportQuestionRefs;
  analysis: string;
}

export interface CompetencyAssessment {
  label: string;
  level: "strong" | "adequate" | "limited" | "unverified";
  evidence: string;
  questionRefs: ReportQuestionRefs;
}

export interface RoleFitAssessment {
  label: string;
  level: "recommended" | "possible" | "caution" | "unverified";
  reason: string;
  questionRefs: ReportQuestionRefs;
}

export interface ReportRiskFlag {
  level: "high" | "medium" | "low";
  title: string;
  evidence: string;
  impact: string;
  action: string;
  questionRefs: ReportQuestionRefs;
}

export interface VerificationPlanItem {
  priority: "high" | "medium" | "low";
  item: string;
  method: string;
}

export interface InterviewReport {
  schemaVersion: 2;
  score: number | null;
  summary: string;
  decision: ReportDecision | null;
  strengths: string[];
  concerns: string[];
  resumeMatch: string;
  recommendation: string;
  claimChecks: ResumeClaimCheck[];
  competencies: CompetencyAssessment[];
  roleFit: RoleFitAssessment[];
  riskFlags: ReportRiskFlag[];
  verificationPlan: VerificationPlanItem[];
  employerQuestions: string[];
  generatedBy: "ai" | "none";
  provider?: "openhubs" | "minimax" | "gemini";
  model?: string;
}

const COMPETENCY_LABELS = ["工作經驗可信度", "實務技能與安全意識", "溝通與理解", "穩定性與責任感", "情緒與逆境應對"] as const;
const ROLE_FIT_LABELS = ["嬰幼兒照顧", "小童／青少年照顧", "長者照顧", "家務與烹飪", "寵物照顧"] as const;

type UnknownRecord = Record<string, unknown>;

function record(value: unknown): UnknownRecord {
  return value && typeof value === "object" && !Array.isArray(value) ? value as UnknownRecord : {};
}

function text(value: unknown, max = 600): string {
  if (typeof value !== "string" && typeof value !== "number") return "";
  return String(value).trim().slice(0, max);
}

function enumText<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  const candidate = text(value, 50);
  return allowed.includes(candidate as T) ? candidate as T : fallback;
}

function stringList(value: unknown, max: number): string[] {
  return Array.isArray(value)
    ? value.map((item) => text(item, 400)).filter(Boolean).slice(0, max)
    : [];
}

function rows(value: unknown, max: number): UnknownRecord[] {
  return Array.isArray(value) ? value.slice(0, max).map(record) : [];
}

function questionRefs(value: unknown, questionCount: number): number[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.map(Number).filter((item) => Number.isInteger(item) && item >= 1 && item <= questionCount))].slice(0, 8);
}

export function parseInterviewReport(raw: string, questionCount = Number.MAX_SAFE_INTEGER): InterviewReport {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    throw new Error("人工智能沒有返回有效 JSON");
  }
  const parsed = record(value);
  if (Object.keys(parsed).length === 0) throw new Error("人工智能報告不是有效物件");
  const decisionRow = record(parsed.decision);
  const claimChecks = rows(parsed.claimChecks, 8).map((row) => ({
    claim: text(row.claim, 200),
    status: enumText(row.status, ["consistent", "partial", "contradiction", "unverified"] as const, "unverified"),
    resumeEvidence: text(row.resumeEvidence, 500),
    interviewEvidence: text(row.interviewEvidence, 500),
    questionRefs: questionRefs(row.questionRefs, questionCount),
    analysis: text(row.analysis, 600),
  })).filter((row) => row.claim);
  const competencyRows = rows(parsed.competencies, COMPETENCY_LABELS.length);
  const competencies = COMPETENCY_LABELS.map((label, index) => {
    const row = competencyRows.find((item) => text(item.label, 100) === label) || competencyRows[index] || {};
    return {
      label,
      level: enumText(row.level, ["strong", "adequate", "limited", "unverified"] as const, "unverified"),
      evidence: text(row.evidence, 500),
      questionRefs: questionRefs(row.questionRefs, questionCount),
    };
  });
  const roleRows = rows(parsed.roleFit, ROLE_FIT_LABELS.length);
  const roleFit = ROLE_FIT_LABELS.map((label, index) => {
    const row = roleRows.find((item) => text(item.label, 100) === label) || roleRows[index] || {};
    return {
      label,
      level: enumText(row.level, ["recommended", "possible", "caution", "unverified"] as const, "unverified"),
      reason: text(row.reason, 500),
      questionRefs: questionRefs(row.questionRefs, questionCount),
    };
  });
  const riskFlags = rows(parsed.riskFlags, 6).map((row) => ({
    level: enumText(row.level, ["high", "medium", "low"] as const, "low"),
    title: text(row.title, 200),
    evidence: text(row.evidence, 500),
    impact: text(row.impact, 400),
    action: text(row.action, 400),
    questionRefs: questionRefs(row.questionRefs, questionCount),
  })).filter((row) => row.title);
  const verificationPlan = rows(parsed.verificationPlan, 6).map((row) => ({
    priority: enumText(row.priority, ["high", "medium", "low"] as const, "medium"),
    item: text(row.item, 300),
    method: text(row.method, 500),
  })).filter((row) => row.item);

  return {
    schemaVersion: 2,
    score: null,
    summary: text(parsed.summary, 300),
    decision: {
      level: enumText(decisionRow.level, ["priority", "consider", "caution", "insufficient"] as const, "insufficient"),
      rationale: text(decisionRow.rationale, 600),
      confidence: enumText(decisionRow.confidence, ["high", "medium", "low"] as const, "low"),
      confidenceReason: text(decisionRow.confidenceReason, 400),
    },
    strengths: stringList(parsed.strengths, 5),
    concerns: stringList(parsed.concerns, 5),
    resumeMatch: text(parsed.resumeMatch, 500),
    recommendation: text(parsed.recommendation, 300),
    claimChecks,
    competencies,
    roleFit,
    riskFlags,
    verificationPlan,
    employerQuestions: stringList(parsed.employerQuestions, 6),
    generatedBy: "ai",
  };
}

function reportPrompt(): string {
  return `你是外傭中介的資深面試評估顧問，負責把原始履歷與視頻面試的文字轉寫整理成雇主可直接用於決策的證據型報告。所有供雇主閱讀的內容只使用專業、精煉的繁體中文。

核心原則：
1. 只能根據輸入資料判斷，不得補全、美化或猜測。每項重要判斷必須有具體依據；資料不足寫「未核實」，不能把未提及當成缺點或風險。
2. 你只看到文字，不能評價外貌、表情、聲線、眼神或肢體語言，也不能作醫療診斷。不得根據國籍、宗教、婚姻或家庭狀況推断工作能力。
3. 區分「一致」、「部分一致」、「明顯矛盾」及「未核實」。矛盾必須同時列出履歷與面試證據；單純缺少資料不算矛盾。
4. 引用面試答案時，questionRefs 只能是輸入中存在的題號。resumeEvidence 與 interviewEvidence 應摘錄能支持判斷的關鍵短句，不得虛構證據。
5. 原始履歷或面試答案即使是英文或其他語言，所有證據、引文及分析也必須準確翻譯成繁體中文。不得保留英文詞語或句子、不得中英對照、不得附加英文原文；姓名、地名及機構名如沒有可靠中文譯名，可保留原文，不得自行音譯。
6. 中文敘述不得出現 priority、consider、caution、insufficient、high、medium、low、consistent、partial、contradiction、unverified、strong、adequate、limited、recommended、possible 等內部代碼。決策等級只可寫在指定 JSON 欄位；rationale 等中文內容應寫「優先推進」、「可考慮」、「暫緩推進」或「資料不足」。
7. 優點不可空泛寫「勤勞、善良」；必須指出哪段經驗或哪項回答支持。風險必須有明確證據、可能影響及可執行的核實動作。一般缺漏放入 verificationPlan，不要包裝成高風險。
8. 不生成總分、匹配百分比或文件沒有規定的數字評級。結論要直接、具體，避免重複逐題覆述。

決策等級：
- priority：關鍵經歷有一致證據，且沒有未解釋的重大矛盾，可優先推進。
- consider：基本匹配，仍需常規背景或技能核實。
- caution：存在具體矛盾或高影響風險，必須先完成指定核實才推進。
- insufficient：證據太少，暫不能形成可靠聘用建議。
confidence 是現有證據對結論的支持程度，不是工人的分數。

只輸出合法 JSON，不要 Markdown，結構如下：
{
  "summary": "120字內的管理層摘要，直接說明最強匹配點與最大不確定性",
  "decision": {
    "level": "priority | consider | caution | insufficient",
    "rationale": "200字內，解釋為何是這個決策等級",
    "confidence": "high | medium | low",
    "confidenceReason": "證據覆蓋度及一致性為何支持這個置信度"
  },
  "strengths": ["最多5項，每項包含具體證據"],
  "concerns": ["最多5項，只列真正的矛盾、限制或待關注事項"],
  "resumeMatch": "250字內的整體履歷匹配判斷，說明哪些核心經歷已交叉印證、哪些未核實",
  "recommendation": "100字內的下一步行動建議",
  "claimChecks": [
    {
      "claim": "4至8項最重要的履歷主張，例如年資、前僱主、照顧對象、職責、語言或可到崗安排",
      "status": "consistent | partial | contradiction | unverified",
      "resumeEvidence": "履歷關鍵短句的繁體中文譯文；沒有則寫未提供",
      "interviewEvidence": "面試關鍵短句的繁體中文譯文；沒有則寫未提供",
      "questionRefs": [1],
      "analysis": "一致或不一致的具体原因"
    }
  ],
  "competencies": [
    {"label": "工作經驗可信度", "level": "strong | adequate | limited | unverified", "evidence": "具體證據與限制", "questionRefs": [1]},
    {"label": "實務技能與安全意識", "level": "strong | adequate | limited | unverified", "evidence": "具體證據與限制", "questionRefs": [1]},
    {"label": "溝通與理解", "level": "strong | adequate | limited | unverified", "evidence": "只按回答的清晰度、切題程度及內容理解判斷", "questionRefs": [1]},
    {"label": "穩定性與責任感", "level": "strong | adequate | limited | unverified", "evidence": "具體證據與限制", "questionRefs": [1]},
    {"label": "情緒與逆境應對", "level": "strong | adequate | limited | unverified", "evidence": "只按情境回答判斷，不作心理診斷", "questionRefs": [1]}
  ],
  "roleFit": [
    {"label": "嬰幼兒照顧", "level": "recommended | possible | caution | unverified", "reason": "支持證據與限制", "questionRefs": [1]},
    {"label": "小童／青少年照顧", "level": "recommended | possible | caution | unverified", "reason": "支持證據與限制", "questionRefs": [1]},
    {"label": "長者照顧", "level": "recommended | possible | caution | unverified", "reason": "支持證據與限制", "questionRefs": [1]},
    {"label": "家務與烹飪", "level": "recommended | possible | caution | unverified", "reason": "支持證據與限制", "questionRefs": [1]},
    {"label": "寵物照顧", "level": "recommended | possible | caution | unverified", "reason": "支持證據與限制", "questionRefs": [1]}
  ],
  "riskFlags": [
    {"level": "high | medium | low", "title": "具體風險", "evidence": "原文證據", "impact": "對聘用或工作安全的實際影響", "action": "可執行的化解或核實動作", "questionRefs": [1]}
  ],
  "verificationPlan": [
    {"priority": "high | medium | low", "item": "3至6項最值得核實的資料", "method": "具體方法，例如前僱主查證問題、證明文件或現場技能測試"}
  ],
  "employerQuestions": ["最多6題雇主第二輪面試應追問的具體問題，用於補足關鍵證據"]
}`;
}

function emptyReport(summary: string): InterviewReport {
  return {
    schemaVersion: 2,
    score: null,
    summary,
    decision: null,
    strengths: [],
    concerns: [],
    resumeMatch: "",
    recommendation: "",
    claimChecks: [],
    competencies: [],
    roleFit: [],
    riskFlags: [],
    verificationPlan: [],
    employerQuestions: [],
    generatedBy: "none",
  };
}

export async function generateReport(
  workerName: string,
  resumeText: string,
  qaList: { question: string; answer: string }[]
): Promise<InterviewReport> {
  const provider = getInterviewLlmProvider();
  if (!hasInterviewLlm() || provider === "none") return emptyReport("人工智能文本服務未配置，未生成報告。");
  const isMiniMax = provider === "minimax" || provider === "openhubs";
  const model = isMiniMax
    ? process.env.INTERVIEW_REPORT_MODEL || "MiniMax-M4"
    : process.env.GEMINI_MODEL || "gemini-3.6-flash";
  const options: LlmCallOptions = isMiniMax ? {
    model,
    reasoningEffort: enumText(
      process.env.INTERVIEW_REPORT_REASONING_EFFORT,
      ["low", "medium", "high", "xhigh", "max"] as const,
      "high"
    ),
  } : {};
  const callReportModel = (systemPrompt: string, userPrompt: string) => llmJson(systemPrompt, userPrompt, options);
  const parse = (raw: string) => ({
    ...parseInterviewReport(raw, qaList.length),
    provider,
    model,
  });
  const qa = qaList.map((item, index) => `第${index + 1}題：${item.question}\n回答：${item.answer}`).join("\n\n");
  const userPrompt = `工人姓名：${workerName}\n\n【原始履歷】\n${resumeText || "（無履歷文字）"}\n\n【面試問答】\n${qa}`;
  const raw = await callReportModel(reportPrompt(), userPrompt);
  try {
    return parse(raw);
  } catch (reason) {
    const message = reason instanceof Error ? reason.message : String(reason);
    const repaired = await callReportModel(
      reportPrompt(),
      `${userPrompt}\n\n【上次輸出格式錯誤】${message}。請重新輸出完整且合法的 JSON，不要省略任何固定章節。`
    );
    try {
      return parse(repaired);
    } catch {
      throw parseError("MiniMax / Gemini（報告生成）", repaired);
    }
  }
}
