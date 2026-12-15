import { describe, expect, it } from "vitest";
import { parseInterviewReport } from "./report";

describe("interview decision report", () => {
  it("parses evidence-based sections and keeps only valid question references", () => {
    const report = parseInterviewReport(JSON.stringify({
      summary: "核心經驗一致，仍需核實離職原因。",
      decision: { level: "consider", rationale: "主要經驗一致", confidence: "medium", confidenceReason: "覆蓋兩段經歷" },
      strengths: ["有兩年嬰幼兒照顧經驗"],
      concerns: ["離職日期需核實"],
      resumeMatch: "主要年資與職責一致",
      recommendation: "聯絡前僱主核實",
      claimChecks: [{
        claim: "兩年嬰幼兒經驗",
        status: "consistent",
        resumeEvidence: "2022–2024 照顧嬰兒",
        interviewEvidence: "做了兩年，照顧六個月大嬰兒",
        questionRefs: [1, 3, 2, 1, -1],
        analysis: "年資及照顧對象一致",
      }],
      competencies: [{ label: "工作經驗可信度", level: "adequate", evidence: "年資一致", questionRefs: [1] }],
      roleFit: [{ label: "嬰幼兒照顧", level: "recommended", reason: "有直接經驗", questionRefs: [2] }],
      riskFlags: [{ level: "medium", title: "離職日期待核實", evidence: "前後相差兩個月", impact: "影響年資計算", action: "查核離職證明", questionRefs: [2] }],
      verificationPlan: [{ priority: "high", item: "前僱主工作年期", method: "致電前僱主核對起訖日期" }],
      employerQuestions: ["請說明上一段工作的實際結束日期。"],
    }), 2);

    expect(report.schemaVersion).toBe(2);
    expect(report.generatedBy).toBe("ai");
    expect(report.score).toBeNull();
    expect(report.decision?.level).toBe("consider");
    expect(report.claimChecks[0].questionRefs).toEqual([1, 2]);
    expect(report.competencies).toHaveLength(5);
    expect(report.roleFit).toHaveLength(5);
    expect(report.riskFlags[0].action).toBe("查核離職證明");
    expect(report.verificationPlan[0].priority).toBe("high");
  });

  it("normalizes incomplete output without inventing assessments", () => {
    const report = parseInterviewReport(JSON.stringify({ summary: "資料不足", decision: {} }));
    expect(report.decision).toMatchObject({ level: "insufficient", confidence: "low" });
    expect(report.claimChecks).toEqual([]);
    expect(report.competencies.every((item) => item.level === "unverified")).toBe(true);
    expect(report.roleFit.every((item) => item.level === "unverified")).toBe(true);
    expect(report.riskFlags).toEqual([]);
  });

  it("rejects malformed JSON", () => {
    expect(() => parseInterviewReport("not-json")).toThrow("人工智能沒有返回有效 JSON");
    expect(() => parseInterviewReport("[]")).toThrow("人工智能報告不是有效物件");
  });
});
