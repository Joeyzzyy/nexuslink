import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/booking/db", () => ({ getSupabase: () => null }));

import {
  ADVANCED_SELECTABLE_SECTION_KEYS,
  ADVANCED_SELECTABLE_SECTIONS,
  ADVANCED_SELECTION_VERSION,
  BASIC_RESUME_SECTION_KEY,
  CORE_SECTIONS,
} from "./shared-questions";
import { filterQuestionsForInterview, type Question } from "./store";

function makeQuestion(category: string | null, index: number): Question {
  return {
    id: `${category || "custom"}-${index}`,
    question: `${category || "custom"} question ${index}`,
    focus: null,
    sort_order: index,
    category,
  };
}

const allQuestions: Question[] = [
  makeQuestion("basic-info", 0),
  // 故意倒序賦 sort_order，確保測試真正覆蓋分類排序，而非碰巧按資料庫順序通過。
  ...ADVANCED_SELECTABLE_SECTIONS.map((section, index) =>
    makeQuestion(section.key, ADVANCED_SELECTABLE_SECTIONS.length - index)
  ),
  makeQuestion(null, 100),
];

describe("Advanced optional-category selection", () => {
  it("keeps legacy interviews on the original 70-question core plus basic-info", () => {
    const selected = filterQuestionsForInterview({ plan: "advanced", sections: [] }, allQuestions);
    const categories = new Set(selected.map((q) => q.category));

    expect(categories.has("basic-info")).toBe(true);
    for (const section of CORE_SECTIONS) expect(categories.has(section.key)).toBe(true);
    expect(categories.has("personality")).toBe(false);
    expect(categories.has("language")).toBe(false);
  });

  it("supports an explicit empty selection for new interviews", () => {
    const selected = filterQuestionsForInterview(
      { plan: "advanced", sections: [ADVANCED_SELECTION_VERSION] },
      allQuestions
    );
    expect(selected.map((q) => q.category)).toEqual([null]);
  });

  it("loads only selected categories in the client-document order", () => {
    const selected = filterQuestionsForInterview(
      {
        plan: "advanced",
        sections: [ADVANCED_SELECTION_VERSION, "aptitude", "language", "adv-personal"],
      },
      allQuestions
    );
    expect(selected.map((q) => q.category)).toEqual([
      "adv-personal",
      "language",
      "aptitude",
      null,
    ]);
  });

  it("supports selecting every category without implicitly adding basic-info", () => {
    const selected = filterQuestionsForInterview(
      { plan: "advanced", sections: [ADVANCED_SELECTION_VERSION, ...ADVANCED_SELECTABLE_SECTION_KEYS] },
      allQuestions
    );
    const categories = new Set(selected.map((q) => q.category));

    expect(categories.has("basic-info")).toBe(false);
    for (const key of ADVANCED_SELECTABLE_SECTION_KEYS) expect(categories.has(key)).toBe(true);
    expect(selected.at(-1)?.category).toBeNull();
  });

  it("optionally includes the Basic CV verification questions in Advanced", () => {
    const withBasicQuestions: Question[] = [
      ...allQuestions,
      makeQuestion("basic-personal", 200),
      makeQuestion("basic-screening", 201),
    ];
    const withoutOption = filterQuestionsForInterview(
      { plan: "advanced", sections: [ADVANCED_SELECTION_VERSION, "adv-personal"] },
      withBasicQuestions
    );
    expect(withoutOption.some((q) => q.category?.startsWith("basic-"))).toBe(false);

    const withOption = filterQuestionsForInterview(
      {
        plan: "advanced",
        sections: [ADVANCED_SELECTION_VERSION, "adv-personal", BASIC_RESUME_SECTION_KEY],
      },
      withBasicQuestions
    );
    const categories = new Set(withOption.map((q) => q.category));
    expect(categories.has("adv-personal")).toBe(true);
    expect(categories.has("basic-personal")).toBe(true);
    expect(categories.has("basic-screening")).toBe(true);
    // 舊版 basic-info 不屬於現行 Basic 50 題，不會被一併帶入
    expect(categories.has("basic-info")).toBe(false);
  });
});
