import { describe, expect, it } from "vitest";
import { binaryTierForScore } from "./scoring";

describe("12-point assessment tiers", () => {
  it("uses the exact document boundaries", () => {
    expect(binaryTierForScore(0).tier).toBe("reject");
    expect(binaryTierForScore(6).tier).toBe("reject");
    expect(binaryTierForScore(7).tier).toBe("acceptable");
    expect(binaryTierForScore(9).tier).toBe("acceptable");
    expect(binaryTierForScore(10).tier).toBe("highly-recommend");
    expect(binaryTierForScore(12).tier).toBe("highly-recommend");
  });
});
