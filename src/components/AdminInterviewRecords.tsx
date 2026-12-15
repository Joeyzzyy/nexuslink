"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { App, Button, Card, List, Space, Table, Tag, Typography } from "antd";
import { CopyOutlined, DeleteOutlined, ReloadOutlined } from "@ant-design/icons";
import type { ColumnsType } from "antd/es/table";
import VideoWithCover from "@/components/common/VideoWithCover";
import { useLanguage } from "@/lib/i18n";
import type { WorkerCvV2, YesNoUnknown } from "@/lib/interview/cv-v2";
import type { InterviewReport as Report } from "@/lib/interview/report";
import { isTestInterview } from "@/lib/interview/test-mode";

interface InterviewItem {
  id: string;
  token: string;
  worker_name: string;
  status: "pending" | "in_progress" | "processing" | "completed";
  report: { score?: number | null; summary?: string } | null;
  created_at: string;
  /** 已落庫作答題數（pending/in_progress 由列表 API 提供） */
  answeredCount?: number;
  /** 章節 key；包含 test-mode 代表快速測試面試 */
  sections?: string[] | null;
}

interface Answer {
  id: string;
  question_text: string;
  question_display?: string;
  attempt: number;
  video_path?: string | null;
  video_url: string | null;
  audio_url?: string | null;
  video_start?: number | null;
  video_end?: number | null;
  transcript: string | null;
  passed: boolean | null;
  feedback: string | null;
}

/** Advanced（自製 CV）生成的結構化 CV */
interface WorkerCv {
  fullName: string;
  summary: string;
  basicInfo: { label: string; value: string }[];
  languages: string[];
  workExperience: string[];
  skills: string[];
  careExperience: { label: string; value: string }[];
  education: string;
  availability: string;
  additionalNotes: string;
}

/** 舊版 Advanced v2；新 schema 由 cv-v2.ts 提供。 */
interface LegacyWorkerCvV2 {
  generatedBy: "ai" | "none";
  fullName: string;
  personalData: { label: string; value: string }[];
  familyRisk: { item: string; detail: string; risk?: string }[];
  financial: {
    yearsInHK: string;
    remitPercent: string;
    keepPercent: string;
    purpose: string;
    burden: string;
  };
  workDuties: { label: string; experienced: string; willing: string }[];
  employers: {
    location: string;
    period: string;
    houseSize: string;
    served: string;
    dayOff?: string;
    helpers: string;
    salary?: string;
    duties: string;
    reasonLeft: string;
  }[];
  general12: { question: string; answer: string }[];
  health: { dimension: string; status: string; detail: string }[];
  social: { item: string; answer: string }[];
  security: { dimension: string; status: string; detail: string }[];
  hobbies: string;
  photoNote: string;
}

type WorkerCvAny = WorkerCv | LegacyWorkerCvV2 | WorkerCvV2;

/** 人工智能評分結果（interviews.assessments） */
interface AssessmentEntry {
  section: string;
  title?: string;
  total?: number;
  max?: number;
  tier?: string;
  tierLabel?: string;
  modules?: { key: string; total: number; max: number; note?: string }[];
  items?: {
    question: string;
    answer: string;
    score: number;
    max: number;
    note: string;
    meta?: Record<string, unknown>;
    metadata?: Record<string, unknown>;
  }[];
  counts?: { D: number; I: number; S: number; C: number };
  dominant?: string;
  secondary?: string;
  label?: string;
  description?: string;
  note?: string;
  /** 兼容不同評分器保存的備註及生成元數據。 */
  meta?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
  generatedBy?: string;
  provider?: string;
  model?: string;
  createdAt?: string;
  updatedAt?: string;
}

const isLegacyCvV2 = (cv: WorkerCvAny): cv is LegacyWorkerCvV2 =>
  Array.isArray((cv as LegacyWorkerCvV2).personalData);

const isNewCvV2 = (cv: WorkerCvAny): cv is WorkerCvV2 =>
  !isLegacyCvV2(cv) &&
  ((cv as WorkerCvV2).schemaVersion === 2 ||
    Boolean((cv as WorkerCvV2).personalData && typeof (cv as WorkerCvV2).personalData === "object"));

const MODULE_LABELS: Record<string, string> = {
  M1: "模組一・記憶力",
  M2: "模組二・實用智能",
  M3: "模組三・情緒智能",
  M4: "模組四・逆境應對",
};

const DISC_LABELS: Record<string, string> = {
  D: "支配型",
  I: "影響型",
  S: "穩健型",
  C: "謹慎型",
};

const TIER_COLOR: Record<string, string> = {
  "highly-recommend": "green",
  acceptable: "gold",
  reject: "red",
  failed: "default",
};

type AssessmentMetadataSource = {
  meta?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
  generatedBy?: string;
  provider?: string;
  model?: string;
  createdAt?: string;
  updatedAt?: string;
};

const ASSESSMENT_METADATA_LABELS: Record<string, string> = {
  candidate: "應徵者",
  nationality: "國籍",
  language: "面試語言",
  interviewDate: "面試日期",
  interviewer: "面試評估員",
  petType: "寵物種類",
  generatedBy: "生成方式",
  createdAt: "生成時間",
  updatedAt: "更新時間",
};
const LANGUAGE_LABELS: Record<string, string> = { yue: "粵語", zh: "普通話", id: "印尼語", tl: "菲律賓語", en: "英語" };
const METADATA_VALUE_LABELS: Record<string, string> = {
  ai: "人工智能",
  none: "未生成",
  Filipino: "菲律賓",
  Indonesian: "印尼",
  dog: "狗",
  cat: "貓",
  both: "皆有",
};

function metadataText(key: string, value: unknown): string {
  if (value == null || value === "") return "未提供";
  if (key === "language") return LANGUAGE_LABELS[String(value)] || "其他語言";
  if ((key === "interviewDate" || key === "createdAt" || key === "updatedAt") && !Number.isNaN(Date.parse(String(value)))) {
    return new Date(String(value)).toLocaleString("zh-HK");
  }
  if (["string", "number", "boolean"].includes(typeof value)) {
    const text = String(value);
    return METADATA_VALUE_LABELS[text] || text;
  }
  return "已記錄";
}

function AssessmentMetadataView({ source }: { source: AssessmentMetadataSource }) {
  const values = new Map<string, unknown>();
  for (const nested of [source.meta, source.metadata]) {
    if (nested && typeof nested === "object" && !Array.isArray(nested)) {
      Object.entries(nested).forEach(([key, value]) => values.set(key, value));
    }
  }
  for (const key of ["generatedBy", "createdAt", "updatedAt"] as const) {
    if (source[key] != null && source[key] !== "") values.set(key, source[key]);
  }
  const entries = [...values.entries()].filter(([key]) => ASSESSMENT_METADATA_LABELS[key]);
  if (entries.length === 0) return null;
  return (
    <div className="interview-assessment-metadata">
      <strong>評分資料</strong>
      {entries.map(([key, value]) => (
        <div key={key}><span>{ASSESSMENT_METADATA_LABELS[key]}</span>：{metadataText(key, value)}</div>
      ))}
    </div>
  );
}

const DECISION_META: Record<NonNullable<Report["decision"]>["level"], { label: string; color: string }> = {
  priority: { label: "優先推進", color: "green" },
  consider: { label: "可考慮・常規核實", color: "blue" },
  caution: { label: "暫緩推進・先核實風險", color: "red" },
  insufficient: { label: "資料不足・暫不判斷", color: "default" },
};
const CONFIDENCE_LABELS = { high: "高", medium: "中", low: "低" } as const;
const CLAIM_STATUS_META = {
  consistent: { label: "一致", color: "green" },
  partial: { label: "部分一致", color: "gold" },
  contradiction: { label: "明顯矛盾", color: "red" },
  unverified: { label: "未核實", color: "default" },
} as const;
const COMPETENCY_META = {
  strong: { label: "證據充分", color: "green" },
  adequate: { label: "基本具備", color: "blue" },
  limited: { label: "證據偏弱", color: "orange" },
  unverified: { label: "未核實", color: "default" },
} as const;
const ROLE_FIT_META = {
  recommended: { label: "適配", color: "green" },
  possible: { label: "可考慮", color: "blue" },
  caution: { label: "謹慎", color: "red" },
  unverified: { label: "未核實", color: "default" },
} as const;
const RISK_META = {
  high: { label: "高風險", color: "red" },
  medium: { label: "中風險", color: "orange" },
  low: { label: "提示", color: "default" },
} as const;
const PRIORITY_META = {
  high: { label: "高優先", color: "red" },
  medium: { label: "中優先", color: "gold" },
  low: { label: "常規", color: "default" },
} as const;

function QuestionRefs({ refs }: { refs: number[] }) {
  if (refs.length === 0) return null;
  return <div className="interview-report-refs">面試依據：{refs.map((ref) => `第${ref}題`).join("、")}</div>;
}

function ReportSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="interview-report-section">
      <Typography.Title level={5}>{title}</Typography.Title>
      {children}
    </section>
  );
}

function InterviewReportContent({
  report: r,
  labels,
}: {
  report: Report;
  labels: { strengths: string; concerns: string; resumeMatch: string; recommendation: string };
}) {
  return (
    <>
      {r.decision && (
        <div className="interview-report-decision">
          <Space wrap size={8}>
            <Tag color={DECISION_META[r.decision.level].color}>{DECISION_META[r.decision.level].label}</Tag>
            <Tag>結論置信度：{CONFIDENCE_LABELS[r.decision.confidence]}</Tag>
          </Space>
          <Typography.Paragraph>{r.decision.rationale}</Typography.Paragraph>
          <Typography.Text type="secondary">置信度依據：{r.decision.confidenceReason}</Typography.Text>
        </div>
      )}
      <Typography.Paragraph className="interview-cv-preline">{r.summary}</Typography.Paragraph>

      {r.claimChecks?.length > 0 && (
        <ReportSection title="履歷核實矩陣">
          <div className="interview-cv-table-wrap">
            <table className="interview-cv-table interview-report-claim-table">
              <thead><tr><th>關鍵主張</th><th>結論</th><th>履歷證據</th><th>面試證據</th><th>分析</th></tr></thead>
              <tbody>{r.claimChecks.map((claim, index) => (
                <tr key={index}>
                  <td>{claim.claim}</td>
                  <td><Tag color={CLAIM_STATUS_META[claim.status].color}>{CLAIM_STATUS_META[claim.status].label}</Tag></td>
                  <td>{claim.resumeEvidence || "未提供"}</td>
                  <td>{claim.interviewEvidence || "未提供"}<QuestionRefs refs={claim.questionRefs} /></td>
                  <td>{claim.analysis}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        </ReportSection>
      )}

      {r.competencies?.length > 0 && (
        <ReportSection title="五維能力證據">
          <div className="interview-report-competency-grid">
            {r.competencies.map((item) => (
              <div className="interview-report-competency" key={item.label}>
                <Space wrap size={6}>
                  <strong>{item.label}</strong>
                  <Tag color={COMPETENCY_META[item.level].color}>{COMPETENCY_META[item.level].label}</Tag>
                </Space>
                <p>{item.evidence || "未提供足夠證據"}</p>
                <QuestionRefs refs={item.questionRefs} />
              </div>
            ))}
          </div>
        </ReportSection>
      )}

      {r.roleFit?.length > 0 && (
        <ReportSection title="崗位適配建議">
          <div className="interview-report-role-list">
            {r.roleFit.map((role) => (
              <div className="interview-report-role" key={role.label}>
                <Space wrap size={6}>
                  <strong>{role.label}</strong>
                  <Tag color={ROLE_FIT_META[role.level].color}>{ROLE_FIT_META[role.level].label}</Tag>
                </Space>
                <span>{role.reason || "未提供足夠證據"}</span>
                <QuestionRefs refs={role.questionRefs} />
              </div>
            ))}
          </div>
        </ReportSection>
      )}

      {r.strengths?.length > 0 && (
        <ReportSection title={labels.strengths}>
          <ul>{r.strengths.map((item, index) => <li key={index}>{item}</li>)}</ul>
        </ReportSection>
      )}
      {r.concerns?.length > 0 && (
        <ReportSection title={labels.concerns}>
          <ul>{r.concerns.map((item, index) => <li key={index}>{item}</li>)}</ul>
        </ReportSection>
      )}

      {r.riskFlags?.length > 0 && (
        <ReportSection title="風險與應對">
          <div className="interview-report-risks">
            {r.riskFlags.map((risk, index) => (
              <div className={`interview-report-risk ${risk.level}`} key={index}>
                <Space wrap size={6}>
                  <Tag color={RISK_META[risk.level].color}>{RISK_META[risk.level].label}</Tag>
                  <strong>{risk.title}</strong>
                </Space>
                <p><strong>證據：</strong>{risk.evidence}</p>
                <QuestionRefs refs={risk.questionRefs} />
                <p><strong>實際影響：</strong>{risk.impact}</p>
                <p><strong>建議動作：</strong>{risk.action}</p>
              </div>
            ))}
          </div>
        </ReportSection>
      )}

      {r.resumeMatch && <ReportSection title={labels.resumeMatch}><p>{r.resumeMatch}</p></ReportSection>}
      {r.recommendation && <ReportSection title={labels.recommendation}><p>{r.recommendation}</p></ReportSection>}

      {r.verificationPlan?.length > 0 && (
        <ReportSection title="聘用前核實計劃">
          <ol className="interview-report-verification">
            {r.verificationPlan.map((item, index) => (
              <li key={index}>
                <Tag color={PRIORITY_META[item.priority].color}>{PRIORITY_META[item.priority].label}</Tag>
                <strong>{item.item}</strong>
                <div>{item.method}</div>
              </li>
            ))}
          </ol>
        </ReportSection>
      )}
      {r.employerQuestions?.length > 0 && (
        <ReportSection title="第二輪面試必問題">
          <ol>{r.employerQuestions.map((question, index) => <li key={index}>{question}</li>)}</ol>
        </ReportSection>
      )}
    </>
  );
}

/** CV → 純文本（下載用） */
function cvToText(cv: WorkerCv, sectionTitles: Record<string, string>): string {
  const lines: string[] = [cv.fullName, "=".repeat(cv.fullName.length), ""];
  if (cv.summary) lines.push(cv.summary, "");
  if (cv.basicInfo.length > 0) {
    lines.push(sectionTitles.basicInfo, "-".repeat(20));
    for (const p of cv.basicInfo) lines.push(`${p.label}：${p.value}`);
    lines.push("");
  }
  if (cv.languages.length > 0) lines.push(sectionTitles.languages, cv.languages.join("、"), "");
  if (cv.workExperience.length > 0) {
    lines.push(sectionTitles.workExperience, "-".repeat(20));
    for (const w of cv.workExperience) lines.push(`・${w}`);
    lines.push("");
  }
  if (cv.skills.length > 0) lines.push(sectionTitles.skills, cv.skills.join("、"), "");
  if (cv.careExperience.length > 0) {
    lines.push(sectionTitles.careExperience, "-".repeat(20));
    for (const p of cv.careExperience) lines.push(`${p.label}：${p.value}`);
    lines.push("");
  }
  if (cv.education) lines.push(sectionTitles.education, cv.education, "");
  if (cv.availability) lines.push(sectionTitles.availability, cv.availability, "");
  if (cv.additionalNotes) lines.push(sectionTitles.additionalNotes, cv.additionalNotes, "");
  return lines.join("\n");
}

/** 舊版 CV v2 → 純文本（下載用） */
function legacyCvV2ToText(cv: LegacyWorkerCvV2, s: Record<string, string>): string {
  const lines: string[] = [cv.fullName, "=".repeat(cv.fullName.length), ""];
  if (cv.personalData.length > 0) {
    lines.push(s.personalData, "-".repeat(20));
    for (const p of cv.personalData) lines.push(`${p.label}：${p.value}`);
    lines.push("");
  }
  if (cv.familyRisk.length > 0) {
    lines.push(s.familyRisk, "-".repeat(20));
    for (const p of cv.familyRisk) lines.push(`・${p.item}：${p.detail}${p.risk ? `；風險：${p.risk}` : ""}`);
    lines.push("");
  }
  const f = cv.financial;
  if (f.yearsInHK || f.remitPercent || f.keepPercent || f.purpose || f.burden) {
    lines.push(s.financial, "-".repeat(20));
    if (f.yearsInHK) lines.push(`計劃在港工作年期：${f.yearsInHK}`);
    if (f.remitPercent) lines.push(`寄回家鄉：${f.remitPercent}`);
    if (f.keepPercent) lines.push(`自己留用：${f.keepPercent}`);
    if (f.purpose) lines.push(`用途：${f.purpose}`);
    if (f.burden) lines.push(`養家負擔評估：${f.burden}`);
    lines.push("");
  }
  if (cv.workDuties.length > 0) {
    lines.push(s.workDuties, "-".repeat(20));
    for (const p of cv.workDuties)
      lines.push(`・${p.label}：${[p.experienced, p.willing].filter(Boolean).join("；")}`);
    lines.push("");
  }
  if (cv.employers.length > 0) {
    lines.push(s.employers, "-".repeat(20));
    cv.employers.forEach((e, i) => {
      lines.push(`【僱主 #${i + 1}】`);
      if (e.location) lines.push(`地點：${e.location}`);
      if (e.period) lines.push(`工作日期：${e.period}`);
      if (e.houseSize) lines.push(`單位面積：${e.houseSize}`);
      if (e.served) lines.push(`照顧人數：${e.served}`);
      if (e.dayOff) lines.push(`放假安排：${e.dayOff}`);
      if (e.helpers) lines.push(`傭工數目：${e.helpers}`);
      if (e.salary) lines.push(`上份工資：${e.salary}`);
      if (e.duties) lines.push(`具體職責：${e.duties}`);
      if (e.reasonLeft) lines.push(`離職原因：${e.reasonLeft}`);
      lines.push("");
    });
  }
  if (cv.general12.length > 0) {
    lines.push(s.general12, "-".repeat(20));
    for (const p of cv.general12) lines.push(`・${p.question}：${p.answer}`);
    lines.push("");
  }
  if (cv.health.length > 0) {
    lines.push(s.health, "-".repeat(20));
    for (const p of cv.health)
      lines.push(`・${p.dimension}：${[p.status, p.detail].filter(Boolean).join("；")}`);
    lines.push("");
  }
  if (cv.social.length > 0) {
    lines.push(s.social, "-".repeat(20));
    for (const p of cv.social) lines.push(`・${p.item}：${p.answer}`);
    lines.push("");
  }
  if (cv.security.length > 0) {
    lines.push(s.security, "-".repeat(20));
    for (const p of cv.security)
      lines.push(`・${p.dimension}：${[p.status, p.detail].filter(Boolean).join("；")}`);
    lines.push("");
  }
  if (cv.hobbies) lines.push(s.hobbies, cv.hobbies, "");
  if (cv.photoNote) lines.push(s.photoNote, cv.photoNote, "");
  return lines.join("\n");
}

const textOrMissing = (value: string | null | undefined) => value?.trim() || "未提供";
const yesNoText = (value: YesNoUnknown) => value === "yes" ? "是" : value === "no" ? "否" : "未知";
const riskText = (value: "low" | "high" | "unknown") =>
  value === "high" ? "高風險" : value === "low" ? "低風險" : "未知";
const burdenText = (value: "Reasonable" | "High Debt" | "unknown") =>
  value === "Reasonable" ? "負擔合理" : value === "High Debt" ? "負擔重／需還債" : "未知";
const parentHealthText = (value: "healthy" | "deceased" | "unknown") =>
  value === "healthy" ? "健全" : value === "deceased" ? "已故" : "未知";
const childGenderText = (value: "male" | "female" | "other" | "unknown") =>
  value === "male" ? "男" : value === "female" ? "女" : value === "other" ? "其他" : "未知";

const EMPLOYER_DUTY_LABELS: [keyof WorkerCvV2["employers"][number]["duties"], string][] = [
  ["baby", "照顧嬰兒"], ["child", "照顧小孩"], ["elderly", "照顧老人"],
  ["disabled", "照顧傷殘"], ["housework", "一般家務"], ["handWash", "手洗衣服"],
  ["shareRoom", "共用房間"], ["pets", "照顧寵物"], ["marketing", "街市買餸"],
  ["carWash", "洗車"], ["cooking", "烹飪"], ["driving", "駕駛"],
  ["other", "其他"], ["detail", "職責補充"],
];

/** 新版 CV v2 → 完整純文本；所有空白與 unknown 均明確保留。 */
function newCvV2ToText(cv: WorkerCvV2, s: Record<string, string>): string {
  const name = cv.fullName || "未提供";
  const lines: string[] = [name, "=".repeat(Math.max(name.length, 8)), ""];
  lines.push(`傭工編號：${textOrMissing(cv.maidNo)}`);
  lines.push(`面試日期：${textOrMissing(cv.interviewDate)}`, "");
  const field = (label: string, value: string) => lines.push(`${label}：${textOrMissing(value)}`);

  lines.push(s.personalData, "-".repeat(20));
  field("姓名", cv.fullName);
  field("國籍", cv.personalData.nationality);
  field("生日", cv.DOB);
  field("年齡", cv.personalData.age);
  field("傭工類型", cv.personalData.helperType);
  field("宗教", cv.personalData.religion);
  field("婚姻狀況", cv.personalData.maritalStatus);
  field("身高", cv.personalData.height);
  field("體重", cv.personalData.weight);
  field("學歷", cv.personalData.education);
  field("廣東話", cv.personalData.languages.cantonese);
  field("英語", cv.personalData.languages.english);
  field("普通話", cv.personalData.languages.mandarin);
  field("其他語言", cv.personalData.languages.other);
  lines.push("");

  const f = cv.family;
  lines.push(s.familyRisk, "-".repeat(20));
  field("父親年齡", f.father.age);
  lines.push(`父親健康：${parentHealthText(f.father.health)}；補充：${textOrMissing(f.father.detail)}`);
  field("母親年齡", f.mother.age);
  lines.push(`母親健康：${parentHealthText(f.mother.health)}；補充：${textOrMissing(f.mother.detail)}`);
  field("丈夫職業", f.husbandOccupation);
  field("丈夫月薪", f.husbandMonthlySalary);
  field("排行", f.siblingPosition);
  field("兄弟姐妹人數", f.siblingCount);
  field("子女總數", f.children.count);
  field("子女人數（男）", f.children.maleCount);
  field("子女人數（女）", f.children.femaleCount);
  field("子女年齡", f.children.ages);
  if (f.children.members.length === 0) lines.push("子女個別性別／年齡：未提供");
  f.children.members.forEach((child, index) =>
    lines.push(`子女 #${index + 1}：性別 ${childGenderText(child.gender)}；年齡 ${textOrMissing(child.age)}`)
  );
  field("在港期間子女照顧人", f.children.caregiver);
  cv.familyRisk.forEach((row) =>
    lines.push(`${row.item}：${textOrMissing(row.detail)}；風險：${riskText(row.risk)}`)
  );
  lines.push("");

  const money = cv.financial;
  lines.push(s.financial, "-".repeat(20));
  field("計劃在港工作年期", money.yearsInHK);
  field("工作目標", money.goal);
  field("寄回家鄉百分比", money.remitPercent);
  field("寄回家鄉金額", money.remitAmount);
  field("自己留用百分比", money.keepPercent);
  field("自己留用金額", money.keepAmount);
  field("用途", money.purpose);
  lines.push(`養家負擔評估：${burdenText(money.burden)}`);
  field("債務詳情", money.debtDetail);
  lines.push("");

  lines.push(s.workDuties, "-".repeat(20));
  cv.workDuties.forEach((row) => {
    lines.push(`・${row.label}`);
    lines.push(`  有經驗：${yesNoText(row.experienced)}；經驗補充：${textOrMissing(row.experienceDetail)}`);
    lines.push(`  願意：${yesNoText(row.willing)}；意向補充：${textOrMissing(row.willingnessDetail)}`);
  });
  lines.push("");

  lines.push(s.employers, "-".repeat(20));
  if (cv.employers.length === 0) lines.push("未提供");
  cv.employers.forEach((employer, index) => {
    lines.push(`【僱主 #${index + 1}】`);
    field("工作地點", employer.location);
    field("工作日期", employer.period);
    field("單位面積", employer.houseSize);
    field("照顧人數", employer.served);
    field("放假安排", employer.dayOff);
    field("傭工數目", employer.helpers);
    field("上份工資", employer.salary);
    EMPLOYER_DUTY_LABELS.forEach(([key, label]) => field(label, employer.duties[key]));
    field("離職原因", employer.reasonLeft);
    lines.push("");
  });

  lines.push(s.general12, "-".repeat(20));
  cv.general12.forEach((row, index) =>
    lines.push(`${index + 1}. ${row.question}：${yesNoText(row.status)}；補充答案：${textOrMissing(row.answer)}`)
  );
  lines.push("", s.health, "-".repeat(20));
  cv.health.forEach((row) =>
    lines.push(`・${row.dimension}：${yesNoText(row.status)}；詳細說明：${textOrMissing(row.detail)}`)
  );
  lines.push("", s.social, "-".repeat(20));
  cv.social.forEach((row) =>
    lines.push(`・${row.item}：${yesNoText(row.status)}；答案：${textOrMissing(row.answer)}`)
  );
  lines.push("", s.security, "-".repeat(20));
  cv.security.forEach((row) =>
    lines.push(`・${row.dimension}：${yesNoText(row.status)}；核實／詳情：${textOrMissing(row.detail)}`)
  );
  lines.push("", s.hobbies, "-".repeat(20));
  field("個人興趣", cv.hobbies.interests);
  field("放假活動", cv.hobbies.dayOffActivities);
  lines.push("", s.photoNote, "-".repeat(20), textOrMissing(cv.photoNote));
  return lines.join("\n");
}

function CvSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="interview-cv-section">
      <Typography.Title level={5}>{title}</Typography.Title>
      {children}
    </section>
  );
}

function CvField({ label, value }: { label: string; value: string }) {
  const missing = !value?.trim();
  return (
    <div className="interview-cv-field">
      <strong>{label}：</strong>
      <span className={missing ? "interview-cv-unknown" : undefined}>{textOrMissing(value)}</span>
    </div>
  );
}

function CvStatus({ value }: { value: YesNoUnknown }) {
  return <Tag color={value === "yes" ? "blue" : "default"}>{yesNoText(value)}</Tag>;
}

function CvV2Content({ cv, s }: { cv: WorkerCvV2; s: Record<string, string> }) {
  const family = cv.family;
  const money = cv.financial;
  return (
    <div className="interview-cv-v2">
      <div className="interview-cv-grid interview-cv-meta">
        <CvField label="傭工編號" value={cv.maidNo} />
        <CvField label="面試日期" value={cv.interviewDate} />
      </div>

      <CvSection title={s.personalData}>
        <div className="interview-cv-grid">
          <CvField label="姓名" value={cv.fullName} />
          <CvField label="國籍" value={cv.personalData.nationality} />
          <CvField label="生日" value={cv.DOB} />
          <CvField label="年齡" value={cv.personalData.age} />
          <CvField label="傭工類型" value={cv.personalData.helperType} />
          <CvField label="宗教" value={cv.personalData.religion} />
          <CvField label="婚姻狀況" value={cv.personalData.maritalStatus} />
          <CvField label="身高" value={cv.personalData.height} />
          <CvField label="體重" value={cv.personalData.weight} />
          <CvField label="學歷" value={cv.personalData.education} />
          <CvField label="廣東話" value={cv.personalData.languages.cantonese} />
          <CvField label="英語" value={cv.personalData.languages.english} />
          <CvField label="普通話" value={cv.personalData.languages.mandarin} />
          <CvField label="其他語言" value={cv.personalData.languages.other} />
        </div>
      </CvSection>

      <CvSection title={s.familyRisk}>
        <div className="interview-cv-grid">
          <CvField label="父親年齡" value={family.father.age} />
          <CvField label="父親健康" value={`${parentHealthText(family.father.health)}；${textOrMissing(family.father.detail)}`} />
          <CvField label="母親年齡" value={family.mother.age} />
          <CvField label="母親健康" value={`${parentHealthText(family.mother.health)}；${textOrMissing(family.mother.detail)}`} />
          <CvField label="丈夫職業" value={family.husbandOccupation} />
          <CvField label="丈夫月薪" value={family.husbandMonthlySalary} />
          <CvField label="排行" value={family.siblingPosition} />
          <CvField label="兄弟姐妹人數" value={family.siblingCount} />
          <CvField label="子女總數" value={family.children.count} />
          <CvField label="子女人數（男／女）" value={`${textOrMissing(family.children.maleCount)}／${textOrMissing(family.children.femaleCount)}`} />
          <CvField label="子女年齡" value={family.children.ages} />
          <CvField label="在港期間子女照顧人" value={family.children.caregiver} />
        </div>
        <div className="interview-cv-subblock">
          <strong>子女個別性別／年齡</strong>
          {family.children.members.length === 0 ? (
            <div className="interview-cv-unknown">未提供</div>
          ) : family.children.members.map((child, index) => (
            <div key={index}>子女 #{index + 1}：{childGenderText(child.gender)}・{textOrMissing(child.age)}</div>
          ))}
        </div>
        {cv.familyRisk.map((row) => (
          <div className="interview-cv-risk" key={row.key}>
            <strong>{row.item}：</strong>{textOrMissing(row.detail)}{" "}
            <Tag color={row.risk === "high" ? "red" : row.risk === "low" ? "green" : "default"}>
              {riskText(row.risk)}
            </Tag>
          </div>
        ))}
      </CvSection>

      <CvSection title={s.financial}>
        <div className="interview-cv-grid">
          <CvField label="計劃在港工作年期" value={money.yearsInHK} />
          <CvField label="工作目標" value={money.goal} />
          <CvField label="寄回家鄉百分比" value={money.remitPercent} />
          <CvField label="寄回家鄉金額" value={money.remitAmount} />
          <CvField label="自己留用百分比" value={money.keepPercent} />
          <CvField label="自己留用金額" value={money.keepAmount} />
          <CvField label="用途" value={money.purpose} />
          <CvField label="債務詳情" value={money.debtDetail} />
        </div>
        <div><strong>養家負擔評估：</strong><Tag color={money.burden === "High Debt" ? "red" : money.burden === "Reasonable" ? "green" : "default"}>{burdenText(money.burden)}</Tag></div>
      </CvSection>

      <CvSection title={s.workDuties}>
        <div className="interview-cv-table-wrap">
          <table className="interview-cv-table">
            <thead><tr><th>工作項目</th><th>有經驗</th><th>經驗補充</th><th>工作意向</th><th>意向補充</th></tr></thead>
            <tbody>{cv.workDuties.map((row) => (
              <tr key={row.key}>
                <td>{row.label}</td><td><CvStatus value={row.experienced} /></td>
                <td>{textOrMissing(row.experienceDetail)}</td><td><CvStatus value={row.willing} /></td>
                <td>{textOrMissing(row.willingnessDetail)}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      </CvSection>

      <CvSection title={s.employers}>
        {cv.employers.length === 0 && <div className="interview-cv-unknown">未提供</div>}
        {cv.employers.map((employer, index) => (
          <div className="interview-cv-employer" key={index}>
            <strong>【僱主 #{index + 1}】</strong>
            <div className="interview-cv-grid">
              <CvField label="工作地點" value={employer.location} />
              <CvField label="工作日期" value={employer.period} />
              <CvField label="單位面積" value={employer.houseSize} />
              <CvField label="照顧人數" value={employer.served} />
              <CvField label="放假安排" value={employer.dayOff} />
              <CvField label="傭工數目" value={employer.helpers} />
              <CvField label="上份工資" value={employer.salary} />
              <CvField label="離職原因" value={employer.reasonLeft} />
            </div>
            <div className="interview-cv-subblock">
              <strong>具體職責</strong>
              <div className="interview-cv-grid">
                {EMPLOYER_DUTY_LABELS.map(([key, label]) => <CvField key={key} label={label} value={employer.duties[key]} />)}
              </div>
            </div>
          </div>
        ))}
      </CvSection>

      <CvSection title={s.general12}>
        <div className="interview-cv-table-wrap">
          <table className="interview-cv-table">
            <thead><tr><th>#</th><th>諮詢項目</th><th>是／否</th><th>補充答案</th></tr></thead>
            <tbody>{cv.general12.map((row, index) => (
              <tr key={row.key}><td>{index + 1}</td><td>{row.question}</td><td><CvStatus value={row.status} /></td><td>{textOrMissing(row.answer)}</td></tr>
            ))}</tbody>
          </table>
        </div>
      </CvSection>

      <CvSection title={s.health}>
        <div className="interview-cv-table-wrap">
          <table className="interview-cv-table">
            <thead><tr><th>健康查核維度</th><th>是／否</th><th>提問、詳細說明與紀錄</th></tr></thead>
            <tbody>{cv.health.map((row) => (
              <tr key={row.key}><td>{row.dimension}</td><td><CvStatus value={row.status} /></td><td>{textOrMissing(row.detail)}</td></tr>
            ))}</tbody>
          </table>
        </div>
      </CvSection>

      <CvSection title={s.social}>
        {cv.social.map((row) => (
          <div className="interview-cv-status-row" key={row.key}>
            <strong>{row.item}</strong><CvStatus value={row.status} /><span>{textOrMissing(row.answer)}</span>
          </div>
        ))}
      </CvSection>

      <CvSection title={s.security}>
        <div className="interview-cv-table-wrap">
          <table className="interview-cv-table">
            <thead><tr><th>審查維度</th><th>是／否</th><th>核實／詳情</th></tr></thead>
            <tbody>{cv.security.map((row) => (
              <tr key={row.key}><td>{row.dimension}</td><td><CvStatus value={row.status} /></td><td>{textOrMissing(row.detail)}</td></tr>
            ))}</tbody>
          </table>
        </div>
      </CvSection>

      <CvSection title={s.hobbies}>
        <div className="interview-cv-grid">
          <CvField label="個人興趣" value={cv.hobbies.interests} />
          <CvField label="放假活動" value={cv.hobbies.dayOffActivities} />
        </div>
      </CvSection>

      <CvSection title={s.photoNote}>
        <div className={!cv.photoNote ? "interview-cv-unknown" : "interview-cv-preline"}>{textOrMissing(cv.photoNote)}</div>
      </CvSection>
    </div>
  );
}

function printInterviewReport(targetId: string) {
  const target = document.getElementById(targetId);
  if (!target) return;
  const printTarget = target.cloneNode(true) as HTMLElement;
  printTarget.removeAttribute("id");
  printTarget.dataset.printTarget = targetId;
  printTarget.classList.add("cv-print-active");
  document.body.appendChild(printTarget);
  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    printTarget.remove();
    window.removeEventListener("afterprint", cleanup);
  };
  window.addEventListener("afterprint", cleanup, { once: true });
  window.print();
  // 某些瀏覽器不派發 afterprint；打印快照此時已建立。
  window.setTimeout(cleanup, 60_000);
}

function interviewPhotoLabel(kind: string, path = ""): string {
  const token = `${kind} ${path}`.toLowerCase();
  if (/personal|portrait|applicant|profile|headshot/.test(token)) return "個人近照";
  if (/dish|food|cook/.test(token)) return "菜式照片";
  return "工作照片";
}

const STATUS_COLOR: Record<string, string> = {
  pending: "default",
  in_progress: "gold",
  processing: "processing",
  completed: "green",
};
const GENERATION_STAGE_LABELS: Record<string, string> = {
  assessments: "能力與性格評分",
  report: "履歷匹配報告",
  cv: "履歷",
  finalization: "完成面試",
};

/** 面試記錄（獨立 tab）：列表 + 展開詳情（報告/作答/視頻）+ 整場刪除 */
export default function AdminInterviewRecords({ apiBase = "/api/admin" }: { apiBase?: string }) {
  const { message, modal } = App.useApp();
  const { t } = useLanguage();
  const tr = t.workspace.interviewMgmt.records;
  const tm = t.workspace.interviewMgmt;
  const [interviews, setInterviews] = useState<InterviewItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [regeneratingId, setRegeneratingId] = useState<string | null>(null);
  const [details, setDetails] = useState<
    Record<
      string,
      {
        interview: {
          resume_text: string | null;
          resume_url: string | null;
          report: Report | null;
          plan?: string | null;
          mode?: string | null;
          cv?: WorkerCvAny | null;
          photos?: { kind: string; label: string; path: string; url: string | null }[];
          attestation?: {
            signaturePath: string;
            selfiePath: string;
            signatureUrl: string | null;
            selfieUrl: string | null;
            declarationAccepted: boolean;
            declarationVersion: string | null;
            acceptedAt: string | null;
            lang: string | null;
          } | null;
          assessments?: AssessmentEntry[];
          generation_errors?: { stage?: string; message?: string }[];
        };
        answers: Answer[];
      } | null
    >
  >({});
  // 詳情默認展開：載入後自動展開全部行
  const [expandedKeys, setExpandedKeys] = useState<string[]>([]);
  /** 頂部整場視頻播放器 ref：逐題秒數點擊跳轉用 */
  const sessionVideoRef = useRef<HTMLVideoElement | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`${apiBase}/interviews`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || tm.loadFailed);
      setInterviews(data.interviews || []);
    } catch {
      message.error(tm.loadFailed);
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    void load();
  }, [load]);
  /* eslint-enable react-hooks/set-state-in-effect */

  const copyLink = (token: string) => {
    navigator.clipboard.writeText(`${window.location.origin}/interview/${token}`).catch(() => {});
    message.success(tr.copied);
  };

  const deleteInterview = (iv: InterviewItem) => {
    modal.confirm({
      title: tr.deleteTitle,
      content: tr.deleteBody(iv.worker_name),
      okText: tr.deleteOk,
      okButtonProps: { danger: true, loading: deletingId === iv.id },
      cancelText: tm.cancel,
      onOk: async () => {
        setDeletingId(iv.id);
        try {
          const res = await fetch(`${apiBase}/interviews/${iv.id}`, { method: "DELETE" });
          if (res.ok) {
            message.success(tr.deleted);
            await load();
          } else {
            message.error((await res.json()).error || tr.deleteFailed);
          }
        } finally {
          setDeletingId(null);
        }
      },
    });
  };

  const loadDetail = async (id: string, expanded: boolean, force = false) => {
    if (!expanded || (!force && details[id])) return;
    try {
      const res = await fetch(`${apiBase}/interviews/${id}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `${tm.loadFailed}（${res.status}）`);
      setDetails((prev) => ({ ...prev, [id]: data }));
    } catch {
      // 記錄失敗狀態，避免展開行永遠停留喺「載入中…」
      setDetails((prev) => ({ ...prev, [id]: null }));
      message.error(tr.detailLoadFailed);
    }
  };

  const regenerate = async (id: string) => {
    setRegeneratingId(id);
    try {
      const res = await fetch(`${apiBase}/interviews/${id}/regenerate`, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || tr.regenerateFailed);
      await loadDetail(id, true, true);
      if (data.generationErrors?.length) {
        message.warning(`${tr.regenerated}: ${data.generationErrors.length}`);
      } else {
        message.success(tr.regenerated);
      }
    } catch (e) {
      message.error(e instanceof Error ? e.message : tr.regenerateFailed);
    } finally {
      setRegeneratingId(null);
    }
  };

  // 默認展開所有詳情：列表載入後自動展開並逐條載入詳情
  /* eslint-disable react-hooks/exhaustive-deps, react-hooks/set-state-in-effect */
  useEffect(() => {
    setExpandedKeys(interviews.map((i) => i.id));
    interviews.forEach((i) => void loadDetail(i.id, true));
  }, [interviews]);
  /* eslint-enable react-hooks/exhaustive-deps, react-hooks/set-state-in-effect */

  const columns: ColumnsType<InterviewItem> = [
    {
      title: tr.colWorker,
      dataIndex: "worker_name",
      width: 170,
      render: (v, iv) => (
        <Space size={6}>
          <strong>{v}</strong>
          {isTestInterview(iv.sections) && <Tag color="orange">{tr.testTag}</Tag>}
        </Space>
      ),
    },
    {
      title: tr.colStatus,
      dataIndex: "status",
      width: 130,
      render: (s, iv) => (
        <Space direction="vertical" size={2}>
          <Tag color={STATUS_COLOR[s]}>
            {(tr.status as Record<string, string>)[s] || s}
          </Tag>
          {(s === "pending" || s === "in_progress") && (iv.answeredCount || 0) > 0 && (
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              {tr.answeredProgress(iv.answeredCount || 0)}
            </Typography.Text>
          )}
          {s === "in_progress" && (
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              {tr.resumeAvailable}
            </Typography.Text>
          )}
        </Space>
      ),
    },
    {
      title: tr.colScore,
      width: 90,
      render: (_, iv) => (iv.report?.score != null ? <Tag color="blue">{iv.report.score}/10</Tag> : "—"),
    },
    {
      title: tr.colCreatedAt,
      dataIndex: "created_at",
      width: 170,
      render: (v) => new Date(v).toLocaleString("zh-HK"),
    },
    {
      title: tr.colActions,
      width: 200,
      render: (_, iv) => (
        <Space>
          <Button size="small" icon={<CopyOutlined />} onClick={() => copyLink(iv.token)}>
            {tr.copyLink}
          </Button>
          <Button
            size="small"
            danger
            icon={<DeleteOutlined />}
            loading={deletingId === iv.id}
            onClick={() => deleteInterview(iv)}
          >
            {tr.delete}
          </Button>
        </Space>
      ),
    },
  ];

  return (
    <Card
      extra={<Button icon={<ReloadOutlined />} loading={loading} onClick={() => load()}>{tm.refresh}</Button>}
    >
      <Table<InterviewItem>
        rowKey="id"
        loading={loading}
        columns={columns}
        dataSource={interviews}
        scroll={{ x: true }}
        pagination={{ pageSize: 20, hideOnSinglePage: true }}
        locale={{ emptyText: tr.empty }}
        expandable={{
          expandedRowKeys: expandedKeys,
          onExpandedRowsChange: (keys) => setExpandedKeys([...keys] as string[]),
          onExpand: (expanded, record) => loadDetail(record.id, expanded),
          expandedRowRender: (iv) => {
            const d = details[iv.id];
            if (iv.id in details && !d)
              return <Typography.Text type="danger">{tr.detailFailed}</Typography.Text>;
            if (!d) return <Typography.Text type="secondary">{tr.loading}</Typography.Text>;
            const r = d.interview.report;
            // 整場連續錄製：全部作答共用同一個視頻文件 → 只在頂部展示一次，逐題僅顯示轉錄
            //（舊流程逐題錄製的歷史數據 video_path 各不相同 → 保持逐題掛視頻原樣）
            const videoPaths = [...new Set((d.answers || []).map((a) => a.video_path).filter(Boolean))];
            const isSessionRecording = videoPaths.length === 1;
            const sessionVideoUrl = isSessionRecording ? d.answers.find((a) => a.video_url)?.video_url ?? null : null;
            return (
              <Space direction="vertical" style={{ width: "100%" }} size={12}>
                <Space wrap>
                  {d.interview.resume_url && (
                    <Button size="small" href={d.interview.resume_url} target="_blank">
                      {tr.downloadResume}
                    </Button>
                  )}
                  <Button size="small" loading={regeneratingId === iv.id} onClick={() => void regenerate(iv.id)}>
                    {tr.regenerate}
                  </Button>
                </Space>
                {d.interview.generation_errors && d.interview.generation_errors.length > 0 && (
                  <Card size="small" title={tr.generationWarning} style={{ background: "#fff1f0" }}>
                    <ul style={{ margin: 0, paddingInlineStart: 18 }}>
                      {d.interview.generation_errors.map((error, index) => (
                        <li key={index}>{GENERATION_STAGE_LABELS[error.stage || ""] || "報告生成"}：{error.message}</li>
                      ))}
                    </ul>
                  </Card>
                )}
                {isSessionRecording && sessionVideoUrl && (
                  <div>
                    <Typography.Title level={5} style={{ marginBottom: 8 }}>{tr.sessionVideo}</Typography.Title>
                    <VideoWithCover
                      src={sessionVideoUrl}
                      controls
                      preload="metadata"
                      style={{ width: "100%", maxWidth: 480, borderRadius: 8, background: "#000" }}
                      onLoadedData={(e) => { sessionVideoRef.current = e.currentTarget; }}
                    />
                  </div>
                )}
                {r && (
                  <Card
                    id={`report-result-${iv.id}`}
                    size="small"
                    title={r.score == null ? tr.reportTitlePlain : tr.reportTitle(r.score)}
                    style={{ background: "#fffbe6" }}
                    className="interview-cv-result"
                    extra={
                      <Button size="small" onClick={() => printInterviewReport(`report-result-${iv.id}`)}>
                        列印／儲存文件
                      </Button>
                    }
                  >
                    <InterviewReportContent
                      report={r}
                      labels={{
                        strengths: tr.strengths,
                        concerns: tr.concerns,
                        resumeMatch: tr.resumeMatch,
                        recommendation: tr.recommendation,
                      }}
                    />
                  </Card>
                )}
                <div id={`cv-result-${iv.id}`} className="interview-cv-result">
                {/* Advanced（自製 CV）：人工智能按作答生成的結構化 CV（v1 舊結構 / v2 十一 章審查表） */}
                {d.interview.plan === "advanced" && (
                  d.interview.cv ? (
                    <Card
                      size="small"
                      title={tr.cvTitle}
                      style={{ background: "#f0f5ff" }}
                      className="interview-cv-card"
                      extra={
                        <Space size={8} wrap className="interview-cv-actions">
                        <Button
                          size="small"
                          onClick={() => {
                            const cv = d.interview.cv!;
                            const text = isNewCvV2(cv)
                              ? newCvV2ToText(cv, tr.cvSectionsV2)
                              : isLegacyCvV2(cv)
                                ? legacyCvV2ToText(cv, tr.cvSectionsV2)
                                : cvToText(cv, tr.cvSections);
                            const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
                            const a = document.createElement("a");
                            a.href = URL.createObjectURL(blob);
                            a.download = `${cv.fullName || iv.worker_name}-履歷.txt`;
                            document.body.appendChild(a);
                            a.click();
                            a.remove();
                            window.setTimeout(() => URL.revokeObjectURL(a.href), 1000);
                          }}
                        >
                          {tr.cvDownload}
                        </Button>
                        <Button size="small" onClick={() => printInterviewReport(`cv-result-${iv.id}`)}>
                          列印／儲存文件
                        </Button>
                        </Space>
                      }
                    >
                      {(() => {
                        const cv = d.interview.cv!;
                        const Sec = ({ title, children }: { title: string; children: React.ReactNode }) => (
                          <div style={{ marginBottom: 12 }}>
                            <Typography.Title level={5} style={{ marginBottom: 4 }}>{title}</Typography.Title>
                            {children}
                          </div>
                        );
                        // ── 新版 v2：完整 11 章及所有模板欄位 ──
                        if (isNewCvV2(cv)) {
                          return <CvV2Content cv={cv} s={tr.cvSectionsV2} />;
                        }
                        // ── 舊版 v2：保留歷史資料顯示 ──
                        if (isLegacyCvV2(cv)) {
                          const v2s = tr.cvSectionsV2;
                          const f = cv.financial;
                          return (
                            <>
                              {cv.personalData.length > 0 && (
                                <Sec title={v2s.personalData}>
                                  {cv.personalData.map((p, i) => <div key={i}><strong>{p.label}：</strong>{p.value}</div>)}
                                </Sec>
                              )}
                              {cv.familyRisk.length > 0 && (
                                <Sec title={v2s.familyRisk}>
                                  {cv.familyRisk.map((p, i) => <div key={i}>・{p.item}：{p.detail}{p.risk && `；風險：${p.risk}`}</div>)}
                                </Sec>
                              )}
                              {(f.yearsInHK || f.remitPercent || f.keepPercent || f.purpose || f.burden) && (
                                <Sec title={v2s.financial}>
                                  {f.yearsInHK && <div>計劃在港工作年期：{f.yearsInHK}</div>}
                                  {f.remitPercent && <div>寄回家鄉：{f.remitPercent}</div>}
                                  {f.keepPercent && <div>自己留用：{f.keepPercent}</div>}
                                  {f.purpose && <div>用途：{f.purpose}</div>}
                                  {f.burden && <div>養家負擔評估：{f.burden}</div>}
                                </Sec>
                              )}
                              {cv.workDuties.length > 0 && (
                                <Sec title={v2s.workDuties}>
                                  {cv.workDuties.map((p, i) => (
                                    <div key={i}>・{p.label}：{[p.experienced, p.willing].filter(Boolean).join("；")}</div>
                                  ))}
                                </Sec>
                              )}
                              {cv.employers.length > 0 && (
                                <Sec title={v2s.employers}>
                                  {cv.employers.map((e, i) => (
                                    <div key={i} style={{ marginBottom: 8 }}>
                                      <strong>【僱主 #{i + 1}】</strong>
                                      {e.location && <div>地點：{e.location}</div>}
                                      {e.period && <div>工作日期：{e.period}</div>}
                                      {e.houseSize && <div>單位面積：{e.houseSize}</div>}
                                      {e.served && <div>照顧人數：{e.served}</div>}
                                      {e.dayOff && <div>放假安排：{e.dayOff}</div>}
                                      {e.helpers && <div>傭工數目：{e.helpers}</div>}
                                      {e.salary && <div>上份工資：{e.salary}</div>}
                                      {e.duties && <div>具體職責：{e.duties}</div>}
                                      {e.reasonLeft && <div>離職原因：{e.reasonLeft}</div>}
                                    </div>
                                  ))}
                                </Sec>
                              )}
                              {cv.general12.length > 0 && (
                                <Sec title={v2s.general12}>
                                  {cv.general12.map((p, i) => <div key={i}>・{p.question}：{p.answer}</div>)}
                                </Sec>
                              )}
                              {cv.health.length > 0 && (
                                <Sec title={v2s.health}>
                                  {cv.health.map((p, i) => (
                                    <div key={i}>・{p.dimension}：{[p.status, p.detail].filter(Boolean).join("；")}</div>
                                  ))}
                                </Sec>
                              )}
                              {cv.social.length > 0 && (
                                <Sec title={v2s.social}>
                                  {cv.social.map((p, i) => <div key={i}>・{p.item}：{p.answer}</div>)}
                                </Sec>
                              )}
                              {cv.security.length > 0 && (
                                <Sec title={v2s.security}>
                                  {cv.security.map((p, i) => (
                                    <div key={i}>・{p.dimension}：{[p.status, p.detail].filter(Boolean).join("；")}</div>
                                  ))}
                                </Sec>
                              )}
                              {cv.hobbies && <Sec title={v2s.hobbies}><div>{cv.hobbies}</div></Sec>}
                              {cv.photoNote && <Sec title={v2s.photoNote}><div>{cv.photoNote}</div></Sec>}
                            </>
                          );
                        }
                        // ── v1 舊結構（舊面試兼容） ──
                        return (
                          <>
                            <Typography.Paragraph>{cv.summary}</Typography.Paragraph>
                            {cv.basicInfo.length > 0 && (
                              <Sec title={tr.cvSections.basicInfo}>
                                {cv.basicInfo.map((p, i) => <div key={i}><strong>{p.label}：</strong>{p.value}</div>)}
                              </Sec>
                            )}
                            {cv.languages.length > 0 && (
                              <Sec title={tr.cvSections.languages}>
                                <div>{cv.languages.join("、")}</div>
                              </Sec>
                            )}
                            {cv.workExperience.length > 0 && (
                              <Sec title={tr.cvSections.workExperience}>
                                <ul style={{ margin: 0, paddingInlineStart: 18 }}>{cv.workExperience.map((w, i) => <li key={i}>{w}</li>)}</ul>
                              </Sec>
                            )}
                            {cv.skills.length > 0 && (
                              <Sec title={tr.cvSections.skills}>
                                <div>{cv.skills.join("、")}</div>
                              </Sec>
                            )}
                            {cv.careExperience.length > 0 && (
                              <Sec title={tr.cvSections.careExperience}>
                                {cv.careExperience.map((p, i) => <div key={i}><strong>{p.label}：</strong>{p.value}</div>)}
                              </Sec>
                            )}
                            {cv.education && <Sec title={tr.cvSections.education}><div>{cv.education}</div></Sec>}
                            {cv.availability && <Sec title={tr.cvSections.availability}><div>{cv.availability}</div></Sec>}
                            {cv.additionalNotes && <Sec title={tr.cvSections.additionalNotes}><div>{cv.additionalNotes}</div></Sec>}
                          </>
                        );
                      })()}
                    </Card>
                  ) : iv.status === "completed" ? (
                    <Typography.Text type="secondary">{tr.cvMissing}</Typography.Text>
                  ) : null
                )}
                {/* 人工智能評分（評分表測試章節 + 性格分析） */}
                {d.interview.assessments && d.interview.assessments.length > 0 && (
                  <Card
                    id={`assessments-result-${iv.id}`}
                    size="small"
                    title={tr.assessTitle}
                    style={{ background: "#fffbe6" }}
                    className="interview-cv-result"
                    extra={
                      <Button size="small" onClick={() => printInterviewReport(`assessments-result-${iv.id}`)}>
                        列印／儲存文件
                      </Button>
                    }
                  >
                    {d.interview.assessments.map((a, ai) =>
                      a.section === "disc" ? (
                        <div key={`disc-${ai}`} style={{ marginBottom: 12 }}>
                          <Space wrap>
                            <Tag color="purple">性格分析</Tag>
                            <strong>{a.label}</strong>
                            {a.secondary && (
                              <Typography.Text type="secondary">
                                輔助型：{DISC_LABELS[a.secondary] || a.secondary}
                              </Typography.Text>
                            )}
                          </Space>
                          <div style={{ marginTop: 6 }}>
                            支配型 {a.counts?.D ?? 0}・影響型 {a.counts?.I ?? 0}・穩健型 {a.counts?.S ?? 0}・謹慎型 {a.counts?.C ?? 0}
                          </div>
                          <Typography.Paragraph style={{ marginTop: 6, marginBottom: 0 }}>
                            {a.description}
                            {a.note ? `（${a.note}）` : ""}
                          </Typography.Paragraph>
                          <AssessmentMetadataView source={a} />
                        </div>
                      ) : (
                        <div key={`sec-${ai}`} style={{ marginBottom: 14 }}>
                          <Space wrap>
                            <strong>{a.title}</strong>
                            {(a.max ?? 0) > 0 && <Tag>{tr.assessScore(a.total ?? 0, a.max ?? 0)}</Tag>}
                            {a.tierLabel && <Tag color={TIER_COLOR[a.tier || ""] || "default"}>{a.tierLabel}</Tag>}
                          </Space>
                          {a.modules && a.modules.length > 0 && (
                            <div style={{ marginTop: 4, fontSize: 12, color: "#5d6b85" }}>
                              {tr.assessModule}：
                              {a.modules.map((m) => `${MODULE_LABELS[m.key] || m.key} ${m.total}/${m.max}${m.note ? `（${m.note}）` : ""}`).join("；")}
                            </div>
                          )}
                          {a.items && a.items.length > 0 && (
                            <ul style={{ margin: "6px 0 0", paddingInlineStart: 18 }}>
                              {a.items.map((it, i) => (
                                <li key={i} style={{ marginBottom: 4 }}>
                                  <Tag color={it.score >= it.max ? "green" : it.score > 0 ? "gold" : "red"}>
                                    {it.score}/{it.max}
                                  </Tag>
                                  {it.question}
                                  {it.note && (
                                    <Typography.Text type="secondary"> — {it.note}</Typography.Text>
                                  )}
                                  <AssessmentMetadataView source={it} />
                                </li>
                              ))}
                            </ul>
                          )}
                          {a.note && <Typography.Paragraph type="secondary">備註：{a.note}</Typography.Paragraph>}
                          <AssessmentMetadataView source={a} />
                        </div>
                      )
                    )}
                  </Card>
                )}
                {/* 作品照片（per-question 面試結束後上傳） */}
                {d.interview.photos && d.interview.photos.length > 0 && (
                  <Card size="small" title={tr.cvSectionsV2.photos} style={{ background: "#f6ffed" }}>
                    <div className="interview-photo-gallery" style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
                      {d.interview.photos.map((p, photoIndex) => {
                        const kindLabel = interviewPhotoLabel(p.kind, p.path);
                        return (
                        <figure key={`${p.path || p.url || "photo"}-${photoIndex}`} style={{ margin: 0, width: 160 }}>
                          {p.url ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={p.url}
                              alt={p.label || kindLabel}
                              style={{ width: "100%", height: 160, objectFit: "cover", borderRadius: 8, border: "1px solid #e6e9f2" }}
                            />
                          ) : (
                            <div className="interview-photo-missing" style={{ width: "100%", height: 160, borderRadius: 8, background: "#eee" }}>
                              照片未能載入
                            </div>
                          )}
                          <figcaption style={{ fontSize: 12, color: "#5d6b85", marginTop: 4 }}>
                            {p.label || kindLabel}
                          </figcaption>
                        </figure>
                        );
                      })}
                    </div>
                  </Card>
                )}
                {/* 面試結尾：即時自拍 + 手寫簽名 + 自願參與及回答真實聲明 */}
                {d.interview.attestation?.declarationAccepted && (
                  <Card size="small" title="面試簽名及聲明" style={{ background: "#f6ffed" }}>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 16 }}>
                      <figure style={{ margin: 0, width: 160 }}>
                        {d.interview.attestation.selfieUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={d.interview.attestation.selfieUrl}
                            alt="面試即時自拍"
                            style={{ width: "100%", height: 180, objectFit: "cover", borderRadius: 8, border: "1px solid #e6e9f2" }}
                          />
                        ) : (
                          <div className="interview-photo-missing" style={{ width: "100%", height: 180, borderRadius: 8, background: "#eee" }}>
                            自拍未能載入
                          </div>
                        )}
                        <figcaption style={{ fontSize: 12, color: "#5d6b85", marginTop: 4 }}>即時自拍</figcaption>
                      </figure>
                      <figure style={{ margin: 0, flex: "1 1 240px", minWidth: 200 }}>
                        {d.interview.attestation.signatureUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={d.interview.attestation.signatureUrl}
                            alt="面試手寫簽名"
                            style={{ width: "100%", height: 180, objectFit: "contain", background: "#fff", borderRadius: 8, border: "1px solid #e6e9f2" }}
                          />
                        ) : (
                          <div className="interview-photo-missing" style={{ width: "100%", height: 180, borderRadius: 8, background: "#eee" }}>
                            簽名未能載入
                          </div>
                        )}
                        <figcaption style={{ fontSize: 12, color: "#5d6b85", marginTop: 4 }}>手寫簽名</figcaption>
                      </figure>
                    </div>
                    <div style={{ marginTop: 10, fontSize: 12.5, lineHeight: 1.8, color: "#3d4763" }}>
                      <div>聲明：面試者確認是自願決定錄製回答參與本次面試，所有回答內容均為真實。</div>
                      {d.interview.attestation.acceptedAt && (
                        <div>確認時間：{new Date(d.interview.attestation.acceptedAt).toLocaleString("zh-HK")}</div>
                      )}
                    </div>
                  </Card>
                )}
                </div>
                {d.answers.length > 0 ? (
                  <List
                    dataSource={d.answers}
                    renderItem={(a) => (
                      <List.Item>
                        <Space direction="vertical" style={{ width: "100%" }}>
                          <Space wrap>
                            <strong>{a.question_display || "中文題目未有提供"}</strong>
                            <Tag color={a.passed == null ? "blue" : a.passed ? "green" : "red"}>
                              {tr.attempt(a.attempt)} · {a.passed == null ? tr.answered : a.passed ? tr.passed : tr.failed}
                            </Tag>
                            {/* 整場錄製：該題在視頻中的定位秒數，點擊跳轉頂部視頻播放 */}
                            {isSessionRecording && a.video_start != null && a.video_end != null && (
                              <Typography.Link
                                onClick={() => {
                                  const v = sessionVideoRef.current;
                                  if (!v) return;
                                  try {
                                    v.currentTime = a.video_start!;
                                    void v.play().catch(() => {});
                                    v.scrollIntoView({ behavior: "smooth", block: "center" });
                                  } catch { /* 視頻未緩衝好時忽略 */ }
                                }}
                              >
                                ⏱ {tr.videoAt(a.video_start, a.video_end)}
                              </Typography.Link>
                            )}
                          </Space>
                          {/* 整場錄製：該題切出嘅音頻段（僱主逐題試聽） */}
                          {isSessionRecording && a.audio_url && (
                            <audio controls preload="none" src={a.audio_url} style={{ width: "100%", maxWidth: 420, height: 36 }} />
                          )}
                          {a.transcript && (
                            <Typography.Paragraph type="secondary" style={{ marginBottom: 4 }}>
                              {a.transcript}
                            </Typography.Paragraph>
                          )}
                          {a.feedback && (
                            <Typography.Text type="danger">{tr.aiFeedback(a.feedback)}</Typography.Text>
                          )}
                          {!isSessionRecording && a.video_url && (
                            <VideoWithCover src={a.video_url} controls preload="metadata" style={{ width: "100%", maxWidth: 480, borderRadius: 8, background: "#000" }} />
                          )}
                        </Space>
                      </List.Item>
                    )}
                  />
                ) : (
                  <Typography.Text type="secondary">{tr.noAnswers}</Typography.Text>
                )}
              </Space>
            );
          },
        }}
      />
    </Card>
  );
}
