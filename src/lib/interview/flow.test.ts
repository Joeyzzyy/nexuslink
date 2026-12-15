import { describe, expect, it } from "vitest";
import { BASIC50_QUESTIONS, COMPREHENSIVE_ALL, LOOP_SECTIONS } from "./question-banks-v3";
import { CORE70_QUESTIONS } from "./shared-questions";
import {
  buildInterviewFlow,
  createInitialFlowState,
  createLoopDefinitions,
  deriveResumeStateFromAnswers,
  getMemoryTiming,
  getRequiredFlowItems,
  restoreFlowState,
  sanitizeWorkerQuestion,
  type FlowAnswerRecord,
  type FlowQuestion,
} from "./flow";

function ids(items: { runtimeKey: string }[]) {
  return new Set(items.map((item) => item.runtimeKey)).size;
}

function advancedQuestions(): FlowQuestion[] {
  return CORE70_QUESTIONS.map((question, index) => ({
    id: `adv-${index}`,
    question: question.question,
    category: question.section,
    translations: { en: question.question },
    rubric: null,
  }));
}

function basicQuestions(): FlowQuestion[] {
  return BASIC50_QUESTIONS.map((question, index) => ({
    id: `basic-${index}`,
    question: question.question,
    category: question.section,
    translations: { en: question.question },
    rubric: null,
  }));
}

describe("employer-loop flow", () => {
  it.each([
    [0, 64], [1, 70], [2, 76], [4, 88],
  ])("Advanced N=%i produces exactly %i questions", (count, expected) => {
    const questions = advancedQuestions();
    const items = buildInterviewFlow({
      questions,
      plan: "advanced",
      employerCount: count,
      loopDefinitions: createLoopDefinitions(questions, LOOP_SECTIONS),
    });
    expect(items).toHaveLength(expected);
    expect(ids(items)).toBe(expected);
    const generalIndex = items.findIndex((item) => item.category === "adv-general");
    expect(generalIndex).toBe(28 + count * 6);
  });

  it("supports multiple Basic contracts without duplicate template answers", () => {
    const questions = basicQuestions();
    for (const [count, expected] of [[0, 43], [1, 52], [5, 88]] as const) {
      const items = buildInterviewFlow({
        questions,
        plan: "basic",
        employerCount: count,
        loopDefinitions: createLoopDefinitions(questions, LOOP_SECTIONS),
      });
      expect(items).toHaveLength(expected);
      expect(ids(items)).toBe(expected);
      expect(items.filter((item) => item.category === "basic-declaration")).toHaveLength(1);
    }
  });
});

describe("delayed memory timing", () => {
  const answeredAt = "2026-01-01T00:00:00.000Z";
  const start = new Date(answeredAt).getTime();
  it.each([
    [599, "waiting"], [600, "ready"], [900, "ready"], [901, "timeout"],
  ] as const)("at %i seconds returns %s", (seconds, status) => {
    const timing = getMemoryTiming(answeredAt, start + seconds * 1000);
    expect(timing.status).toBe(status);
    expect(timing.elapsedSeconds).toBe(seconds);
  });

  it("requires the delayed recall in addition to the normal flow", () => {
    const questions: FlowQuestion[] = COMPREHENSIVE_ALL.map((question, index) => ({
      id: `apt-${index}`,
      question: question.question,
      category: question.section,
      rubric: question.rubric as unknown as Record<string, unknown>,
    }));
    const required = getRequiredFlowItems({ questions, plan: "advanced", employerCount: null });
    expect(required.filter((item) => item.role === "memory-instruction")).toHaveLength(1);
    expect(required.filter((item) => item.role === "memory-delayed")).toHaveLength(1);
    expect(required.filter((item) => item.rubric?.kind === "instruction" && item.role !== "memory-instruction")).toHaveLength(0);
  });
});

describe("worker privacy and state restoration", () => {
  it("never exposes scoring answers or DISC mappings", () => {
    const safe = sanitizeWorkerQuestion({
      id: "q1",
      question: "Secret?",
      category: "aptitude",
      rubric: {
        kind: "choice",
        passCriteria: "secret pass",
        failCriteria: "secret fail",
        bands: { 5: "secret band" },
        options: [{ key: "A", disc: "D", text: { en: "Option A" } }],
      },
    });
    expect(JSON.stringify(safe)).not.toMatch(/passCriteria|failCriteria|bands|secret|"disc"/);
    expect(safe.rubric?.options?.[0]).toEqual({ key: "A", text: { en: "Option A" } });
  });

  it("restores progress and supplement data without trusting invalid language", () => {
    const state = restoreFlowState({
      currentIndex: 4,
      employerCount: 2,
      lang: "invalid",
      step: "supplement",
      supplement: { status: "in_progress", data: { DOB: "2000-01-01" } },
      memory: { answeredAt: "2026-01-01T00:00:00.000Z", status: "waiting" },
    }, new Date("2026-01-01T00:09:00.000Z").getTime());
    expect(state.currentIndex).toBe(4);
    expect(state.employerCount).toBe(2);
    expect(state.lang).toBe("yue");
    expect(state.supplement.data?.DOB).toBe("2000-01-01");
    expect(state.memory.status).toBe("waiting");
  });
});

describe("resume derivation for legacy interviews (empty flow_state)", () => {
  function advancedSetup(employerCount: number | null) {
    const questions = advancedQuestions();
    const loopDefinitions = createLoopDefinitions(questions, LOOP_SECTIONS);
    const items = buildInterviewFlow({ questions, plan: "advanced", employerCount, loopDefinitions });
    return { questions, loopDefinitions, items };
  }

  /** 以 v3 格式作答前 count 條：普通題 question_id；雇主題 question_id + attempt=雇主序號 */
  function legacyAnswers(items: ReturnType<typeof advancedSetup>["items"], count: number): FlowAnswerRecord[] {
    return items.slice(0, count).map((item) =>
      item.employerIndex
        ? { question_id: item.qid, attempt: item.employerIndex }
        : { question_id: item.qid, runtime_key: item.qid }
    );
  }

  it("returns null when there are no answers", () => {
    const { questions, loopDefinitions } = advancedSetup(null);
    expect(deriveResumeStateFromAnswers({ questions, plan: "advanced", answers: [], loopDefinitions })).toBeNull();
  });

  it("resumes a mica-like interview after 70 answers with 4 employers", () => {
    const { questions, loopDefinitions, items } = advancedSetup(4);
    expect(items).toHaveLength(88);
    const answers = legacyAnswers(items, 70);
    const derived = deriveResumeStateFromAnswers({ questions, plan: "advanced", answers, loopDefinitions });
    expect(derived?.employerCount).toBe(4);
    expect(derived?.step).toBe("perq");
    expect(derived?.currentIndex).toBe(70);
    // 雇主答案已由 attempt 映射為 qid-eK，唔會被當成未答
    const answeredAgain = deriveResumeStateFromAnswers({
      questions, plan: "advanced", answers: legacyAnswers(items, 88), loopDefinitions,
    });
    expect(answeredAgain?.currentIndex).toBe(88);
    expect(answeredAgain?.step).toBe("supplement");
  });

  it("supports v4 runtime keys for employer instances", () => {
    const { questions, loopDefinitions, items } = advancedSetup(2);
    const answers: FlowAnswerRecord[] = items.map((item) => ({
      question_id: item.qid,
      runtime_key: item.runtimeKey,
    }));
    const derived = deriveResumeStateFromAnswers({ questions, plan: "advanced", answers, loopDefinitions });
    expect(derived?.employerCount).toBe(2); // 由 qid-eK 實例 key 恢復雇主數
    expect(derived?.currentIndex).toBe(items.length);
    expect(derived?.step).toBe("supplement");
  });

  it("returns to employerCount step when only the count question is answered", () => {
    const { questions, loopDefinitions, items } = advancedSetup(null);
    const countIdx = items.findIndex((item) => item.category === "adv-employer");
    const derived = deriveResumeStateFromAnswers({
      questions, plan: "advanced", answers: legacyAnswers(items, countIdx + 1), loopDefinitions,
    });
    expect(derived?.step).toBe("employerCount");
    expect(derived?.employerCount).toBeNull();
    expect(derived?.currentIndex).toBe(countIdx);
  });

  it("infers zero employers when later questions are answered without loop answers", () => {
    const { questions, loopDefinitions, items } = advancedSetup(0);
    const derived = deriveResumeStateFromAnswers({
      questions, plan: "advanced", answers: legacyAnswers(items, 40), loopDefinitions,
    });
    expect(derived?.employerCount).toBe(0);
    expect(derived?.step).toBe("perq");
    expect(derived?.currentIndex).toBe(40);
  });

  it("does not restore the photo step when the portfolio category is absent", () => {
    const questions = advancedQuestions().filter((q) => q.category !== "adv-portfolio");
    const loopDefinitions = createLoopDefinitions(questions, LOOP_SECTIONS);
    const items = buildInterviewFlow({
      questions, plan: "advanced", employerCount: 0, loopDefinitions,
    });
    const answers = items.map((item) => ({
      question_id: item.qid,
      runtime_key: item.runtimeKey,
    }));
    const base = createInitialFlowState();
    base.supplement = { status: "completed", data: null };
    const derived = deriveResumeStateFromAnswers({
      questions, plan: "advanced", answers, loopDefinitions, base,
    });
    expect(derived?.currentIndex).toBe(items.length);
    expect(derived?.step).toBe("perq");
  });
});
