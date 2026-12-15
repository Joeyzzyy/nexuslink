import { describe, expect, it } from "vitest";
import {
  isTestInterview,
  selectTestQuestions,
  TEST_INTERVIEW_MARKER,
} from "./test-mode";

describe("interview test mode", () => {
  it("only recognises the explicit test-mode marker", () => {
    expect(isTestInterview([TEST_INTERVIEW_MARKER])).toBe(true);
    expect(isTestInterview(["modules-v2", TEST_INTERVIEW_MARKER])).toBe(true);
    expect(isTestInterview([])).toBe(false);
    expect(isTestInterview(null)).toBe(false);
    expect(isTestInterview("test-mode")).toBe(false);
  });

  it("selects two regular basic questions and skips choice, memory and employer loops", () => {
    const questions = [
      { id: "choice", category: "personality", rubric: { kind: "choice" } },
      { id: "memory", category: "aptitude", rubric: { kind: "scale", role: "memory-instruction" } },
      { id: "loop-count", category: "basic-employer" },
      { id: "loop-template", category: "basic-employer" },
      { id: "adv", category: "adv-personal" },
      { id: "b1", category: "basic-personal" },
      { id: "b2", category: "basic-personal" },
      { id: "b3", category: "basic-screening" },
    ];
    expect(selectTestQuestions(questions).map((q) => q.id)).toEqual(["b1", "b2"]);
  });

  it("falls back to any eligible questions when fewer than two basic ones exist", () => {
    const questions = [
      { id: "choice", category: "personality", rubric: { kind: "choice" } },
      { id: "adv", category: "adv-personal" },
      { id: "custom", category: null },
    ];
    expect(selectTestQuestions(questions).map((q) => q.id)).toEqual(["adv", "custom"]);
  });
});
