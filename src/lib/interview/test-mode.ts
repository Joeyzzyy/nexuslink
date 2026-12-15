/**
 * 面試快速測試模式（test-mode）：
 * 只影響帶有 `sections: ["test-mode"]` 標記的測試面試，正常面試完全不受影響。
 * 測試面試只出 2 條常規題目，但仍走完整流程：作答 → 簽名 → 即時自拍 → 自願聲明 → 提交。
 */

export const TEST_INTERVIEW_MARKER = "test-mode";
export const TEST_INTERVIEW_QUESTION_COUNT = 2;

export interface TestSelectableQuestion {
  id: string;
  category?: string | null;
  rubric?: Record<string, unknown> | null;
}

export function isTestInterview(sections: unknown): boolean {
  return Array.isArray(sections) && sections.includes(TEST_INTERVIEW_MARKER);
}

/** 從可用題庫抽出 2 條常規題：排除選擇題、記憶題及前僱主迴圈題，並優先取 Basic 題目。 */
export function selectTestQuestions<T extends TestSelectableQuestion>(all: T[]): T[] {
  const candidates = all.filter((q) => {
    const rubric = (q.rubric || {}) as Record<string, unknown>;
    const kind = typeof rubric.kind === "string" ? rubric.kind : "";
    const role = typeof rubric.role === "string" ? rubric.role : "";
    if (kind === "choice") return false;
    if (role) return false;
    if (q.category === "basic-employer" || q.category === "adv-employer") return false;
    return true;
  });
  const preferred = candidates.filter((q) => String(q.category || "").startsWith("basic-"));
  const pool = preferred.length >= TEST_INTERVIEW_QUESTION_COUNT
    ? preferred
    : [...preferred, ...candidates.filter((q) => !preferred.includes(q))];
  return pool.slice(0, TEST_INTERVIEW_QUESTION_COUNT);
}
