import { describe, expect, it } from "vitest";
import { getInterviewLlmProvider } from "./llm";
import { isOpenhubsSelected } from "./openhub";

describe("interview AI provider isolation", () => {
  it("defaults to the original MiniMax provider", () => {
    expect(getInterviewLlmProvider({ MINIMAX_API_KEY: "configured" })).toBe("minimax");
    expect(isOpenhubsSelected({ MINIMAX_API_KEY: "configured" })).toBe(false);
  });

  it("uses OpenHubs only when explicitly selected", () => {
    const env = {
      INTERVIEW_AI_PROVIDER: "openhubs",
      OPENHUBS_API_KEY: "configured",
      MINIMAX_API_KEY: "configured",
    };
    expect(isOpenhubsSelected(env)).toBe(true);
    expect(getInterviewLlmProvider(env)).toBe("openhubs");
  });

  it("does not silently fall back to OpenHubs", () => {
    expect(getInterviewLlmProvider({ OPENHUBS_API_KEY: "configured" })).toBe("none");
    expect(getInterviewLlmProvider({ OPENHUBS_API_KEY: "configured", GEMINI_API_KEY: "configured" })).toBe("gemini");
  });
});
