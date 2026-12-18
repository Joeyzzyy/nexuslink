import { describe, expect, it } from "vitest";
import {
  BASIC50_QUESTIONS,
  BASIC_SECTION_KEYS,
  ASSESSMENT_QUESTIONS,
  COMPREHENSIVE_ALL,
  DISC_QUESTIONS,
  LOOP_SECTIONS,
} from "./question-banks-v3";
import {
  ADVANCED_SELECTABLE_SECTION_GROUPS,
  ADVANCED_SELECTABLE_SECTION_KEYS,
  ADVANCED_SELECTABLE_SECTIONS,
  BASIC_RESUME_SECTION_KEY,
  CORE70_QUESTIONS,
  REACTIVATED_SHARED_SECTION_KEYS,
  advancedSectionGroupLabel,
  sectionLabel,
} from "./shared-questions";

describe("docs question-bank compliance", () => {
  it("keeps the original Basic and Advanced numbered scripts", () => {
    // Basic: Q1-Q50 + employer-count question + final declaration.
    expect(BASIC50_QUESTIONS).toHaveLength(52);
    expect(LOOP_SECTIONS["basic-employer"].templates).toHaveLength(9);
    expect(CORE70_QUESTIONS).toHaveLength(70);
    expect(LOOP_SECTIONS["adv-employer"].templates).toHaveLength(6);
  });

  it("provides the 23 client-requested categories with no mandatory section", () => {
    expect(ADVANCED_SELECTABLE_SECTIONS).toHaveLength(23);
    expect(new Set(ADVANCED_SELECTABLE_SECTION_KEYS).size).toBe(23);
    expect(ADVANCED_SELECTABLE_SECTIONS.every((section) => !section.required)).toBe(true);
    expect(ADVANCED_SELECTABLE_SECTION_KEYS).toEqual([
      "adv-personal", "adv-family", "skills", "adv-willingness", "language", "country",
      "adv-general", "adv-employer", "preferences", "legal", "adv-health", "adv-financial",
      "personality", "aptitude", "elderly-care", "pet-care", "housework-cooking",
      "child-care", "infant-care", "adv-social", "adv-security", "adv-hobbies", "adv-portfolio",
    ]);
    expect(REACTIVATED_SHARED_SECTION_KEYS).toEqual([
      "skills", "language", "country", "preferences", "legal",
    ]);
  });

  it("groups every selectable advanced category exactly once for the UI", () => {
    const groupedKeys = ADVANCED_SELECTABLE_SECTION_GROUPS.flatMap((group) => group.keys);
    expect(groupedKeys).toHaveLength(ADVANCED_SELECTABLE_SECTIONS.length + 1);
    expect(new Set(groupedKeys).size).toBe(groupedKeys.length);
    expect(new Set(groupedKeys)).toEqual(
      new Set([...ADVANCED_SELECTABLE_SECTION_KEYS, BASIC_RESUME_SECTION_KEY])
    );
    for (const group of ADVANCED_SELECTABLE_SECTION_GROUPS) {
      expect(group.label.yue.trim()).toBeTruthy();
      expect(group.label.zh.trim()).toBeTruthy();
      expect(group.label.en.trim()).toBeTruthy();
      expect(advancedSectionGroupLabel(group, "yue")).toBe(group.label.yue);
      expect(advancedSectionGroupLabel(group, "zh")).toBe(group.label.zh);
      expect(advancedSectionGroupLabel(group, "en")).toBe(group.label.en);
    }
  });

  it("resolves labels for every Basic section instead of falling back to 其他問題", () => {
    expect(BASIC_SECTION_KEYS).toHaveLength(6);
    for (const key of BASIC_SECTION_KEYS) {
      expect(sectionLabel(key, "yue")).not.toBe("其他問題");
      expect(sectionLabel(key, "zh")).not.toBe("其他問題");
    }
  });

  it("contains all 48 binary items with complete criteria", () => {
    expect(ASSESSMENT_QUESTIONS).toHaveLength(48);
    for (const item of ASSESSMENT_QUESTIONS) {
      expect(item.rubric.kind).toBe("binary");
      if (item.rubric.kind !== "binary") continue;
      expect(item.rubric.passCriteria.trim().length).toBeGreaterThan(10);
      expect(item.rubric.failCriteria.trim().length).toBeGreaterThan(5);
    }
  });

  it("has eight scored aptitude answers, one unscored instruction and ten DISC choices", () => {
    const scored = COMPREHENSIVE_ALL.filter((item) => item.rubric.kind === "scale");
    const instructions = COMPREHENSIVE_ALL.filter((item) => item.rubric.kind === "instruction");
    expect(scored).toHaveLength(8);
    expect(instructions).toHaveLength(1);
    expect(instructions[0].rubric.role).toBe("memory-instruction");
    expect(scored.filter((item) => item.rubric.kind === "scale" && item.rubric.role === "memory-delayed")).toHaveLength(1);
    expect(DISC_QUESTIONS).toHaveLength(10);
    expect(new Set(COMPREHENSIVE_ALL.map((item) => item.section))).toEqual(new Set(["aptitude", "personality"]));
    for (const moduleKey of ["M1", "M2", "M3", "M4"]) {
      expect(scored.filter((item) => item.rubric.kind === "scale" && item.rubric.module === moduleKey)).toHaveLength(2);
    }
  });

  it("uses the exact DISC mapping and four choices per question", () => {
    const mapping = { A: "D", B: "I", C: "S", D: "C" } as const;
    for (const item of DISC_QUESTIONS) {
      if (item.rubric.kind !== "choice") throw new Error("DISC item must be a choice");
      expect(item.rubric.options).toHaveLength(4);
      for (const option of item.rubric.options) {
        expect(option.disc).toBe(mapping[option.key]);
        expect(option.text.zh).toBeTruthy();
        expect(option.text.en).toBeTruthy();
      }
    }
  });
});
