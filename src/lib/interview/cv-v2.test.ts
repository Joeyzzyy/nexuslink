import { describe, expect, it } from "vitest";
import {
  createEmptyWorkerCvV2,
  mergeCvSupplement,
  parseWorkerCvV2,
  type EmployerRecordV2,
  type WorkerCvV2,
} from "./cv-v2";

function parse(cv: WorkerCvV2): WorkerCvV2 {
  return parseWorkerCvV2(JSON.stringify(cv), cv.fullName);
}

describe("Advanced CV v2 純解析", () => {
  it("直接讀取六項 workDuties.experienced/willing，不再錯用 status/detail", () => {
    const cv = createEmptyWorkerCvV2("Mary", "ai");
    cv.workDuties[0] = {
      ...cv.workDuties[0],
      experienced: "yes",
      experienceDetail: "照顧過 6 個月嬰兒",
      willing: "no",
      willingnessDetail: "現在不願意照顧初生嬰兒",
    };
    cv.workDuties[3] = {
      ...cv.workDuties[3],
      experienced: "unknown",
      willing: "yes",
      willingnessDetail: "願意學港菜",
    };

    const result = parse(cv);
    expect(result.workDuties).toHaveLength(6);
    expect(result.workDuties[0]).toMatchObject({
      key: "babies",
      experienced: "yes",
      experienceDetail: "照顧過 6 個月嬰兒",
      willing: "no",
      willingnessDetail: "現在不願意照顧初生嬰兒",
    });
    expect(result.workDuties[3]).toMatchObject({ experienced: "unknown", willing: "yes" });
    expect(result.workDuties[5].experienced).toBe("unknown");
  });

  it("保留 familyRisk.risk，且不自行把缺資料當成低風險", () => {
    const cv = createEmptyWorkerCvV2("Mary", "ai");
    cv.familyRisk[0].detail = "丈夫完全支持";
    cv.familyRisk[0].risk = "low";
    cv.familyRisk[1].detail = "子女一發燒便要立即回鄉";
    cv.familyRisk[1].risk = "high";

    const result = parse(cv);
    expect(result.familyRisk).toEqual([
      expect.objectContaining({ key: "familySupport", risk: "low", detail: "丈夫完全支持" }),
      expect.objectContaining({ key: "emergencyReturn", risk: "high" }),
    ]);
    const missing = parseWorkerCvV2("{}", "Mary");
    expect(missing.familyRisk.map((row) => row.risk)).toEqual(["unknown", "unknown"]);
  });

  it("所有狀態缺漏時使用 unknown，並拒絕無法辨識的列舉", () => {
    const result = parseWorkerCvV2("```json\n{}\n```", "Mary");
    expect(result.general12).toHaveLength(12);
    expect(result.health).toHaveLength(10);
    expect(result.security).toHaveLength(6);
    expect(result.general12.every((row) => row.status === "unknown")).toBe(true);
    expect(result.health.every((row) => row.status === "unknown")).toBe(true);
    expect(result.financial.burden).toBe("unknown");
    expect(result.family.father.health).toBe("unknown");

    const invalid = createEmptyWorkerCvV2("Mary", "ai");
    invalid.general12[0].status = "perhaps" as never;
    expect(() => parse(invalid)).toThrow(/yes\/no\/unknown/);
    expect(() => parseWorkerCvV2("not json")).toThrow(/有效 JSON/);
  });

  it("financial.burden 嚴格保留 Reasonable／High Debt／unknown", () => {
    const cv = createEmptyWorkerCvV2("Mary", "ai");
    cv.financial.burden = "High Debt";
    cv.financial.debtDetail = "每月匯款主要用於還債";
    expect(parse(cv).financial).toMatchObject({ burden: "High Debt", debtDetail: "每月匯款主要用於還債" });
    cv.financial.burden = "Reasonable";
    expect(parse(cv).financial.burden).toBe("Reasonable");
  });
});

describe("Advanced CV v2 checkbox duties", () => {
  it("把 AI 回傳的布林職責值規範成 Yes／No 文字", () => {
    const cv = parseWorkerCvV2(JSON.stringify({
      employers: [{ duties: { handWash: true, housework: false } }],
    }), "Mary");
    expect(cv.employers[0].duties.handWash).toBe("Yes");
    expect(cv.employers[0].duties.housework).toBe("No");
  });
});

describe("Advanced CV v2 supplement 純合併", () => {
  it("逐僱主合併 dayOff／salary／詳細 duties，並以明確補填值優先", () => {
    const cv = createEmptyWorkerCvV2("Mary", "ai");
    const first: EmployerRecordV2 = {
      location: "香港",
      period: "2022/01 至 2024/01",
      houseSize: "800 SF",
      served: "4 人",
      dayOff: "",
      helpers: "1 人",
      salary: "",
      duties: {
        baby: "1 歲", child: "", elderly: "", disabled: "", housework: "每日清潔",
        handWash: "", shareRoom: "", pets: "一隻貓", marketing: "每週兩次",
        carWash: "", cooking: "一日三餐", driving: "", other: "", detail: "AI 提取原文",
      },
      reasonLeft: "完約",
    };
    const second: EmployerRecordV2 = {
      ...first,
      location: "新加坡",
      period: "2020/01 至 2021/12",
      duties: { ...first.duties, baby: "", pets: "", detail: "第二份工作" },
    };
    cv.employers = [first, second];

    const result = mergeCvSupplement(cv, {
      maidNo: "M-001",
      DOB: "1990-02-03",
      family: {
        father: { age: "68" },
        children: { members: [{ gender: "female", age: "8" }] },
      },
      employers: [
        {
          index: 1,
          dayOff: "星期日",
          salary: "SGD 650",
          duties: { carWash: "2 輛車" },
        },
        {
          index: 0,
          location: "香港九龍",
          dayOff: "星期六",
          salary: "HKD 5,000",
          duties: { handWash: "嬰兒衣物" },
        },
      ],
    });

    expect(result.maidNo).toBe("M-001");
    expect(result.DOB).toBe("1990-02-03");
    expect(result.family.father).toMatchObject({ age: "68", health: "unknown" });
    expect(result.family.children.members[0]).toEqual({ gender: "female", age: "8" });
    expect(result.employers[0]).toMatchObject({
      location: "香港九龍",
      dayOff: "星期六",
      salary: "HKD 5,000",
      helpers: "1 人",
      reasonLeft: "完約",
    });
    expect(result.employers[0].duties).toMatchObject({
      baby: "1 歲",
      handWash: "嬰兒衣物",
      pets: "一隻貓",
      detail: "AI 提取原文",
    });
    expect(result.employers[1]).toMatchObject({
      location: "新加坡",
      dayOff: "星期日",
      salary: "SGD 650",
    });
    expect(result.employers[1].duties.carWash).toBe("2 輛車");
    expect(result.employers[1].duties.cooking).toBe("一日三餐");
    // 純函數不得修改輸入。
    expect(cv.employers[0].location).toBe("香港");
    expect(cv.employers[0].dayOff).toBe("");
  });

  it("兼容表單稀疏僱主補充，缺少的僱主只建立空白欄位", () => {
    const cv = createEmptyWorkerCvV2("Mary", "ai");
    const result = mergeCvSupplement(cv, {
      employers: [null, { index: 1, dayOff: "星期日" }] as never,
    });
    expect(result.employers).toHaveLength(2);
    expect(result.employers[0].location).toBe("");
    expect(result.employers[0].dayOff).toBe("");
    expect(result.employers[1].dayOff).toBe("星期日");
    expect(result.employers[1].duties.baby).toBe("");
  });
});

describe("Advanced CV v2 全模板欄位", () => {
  it("11 章所有欄位均可無損往返，包括問卷未問到的補充欄位", () => {
    const cv = createEmptyWorkerCvV2("Maria Santos", "ai");
    cv.maidNo = "MAID-88";
    cv.interviewDate = "2026-10-24";
    cv.DOB = "1988-06-07";
    cv.personalData = {
      nationality: "菲律賓", age: "38", helperType: "完約", religion: "天主教",
      maritalStatus: "已婚", height: "155 cm", weight: "52 kg", education: "大學",
      languages: { cantonese: "基本", english: "流利", mandarin: "未提供", other: "他加祿語" },
    };
    cv.family = {
      father: { age: "70", health: "healthy", detail: "同住" },
      mother: { age: "66", health: "deceased", detail: "2020 年已故" },
      husbandOccupation: "司機", husbandMonthlySalary: "USD 300",
      siblingPosition: "第 2 位", siblingCount: "5 人",
      children: {
        count: "2", maleCount: "1", femaleCount: "1", ages: "10、6",
        members: [{ gender: "male", age: "10" }, { gender: "female", age: "6" }],
        caregiver: "祖母",
      },
    };
    cv.financial = {
      yearsInHK: "4 年", goal: "子女學費", remitPercent: "70%", remitAmount: "HKD 3,500",
      keepPercent: "30%", keepAmount: "HKD 1,500", purpose: "生活費及學費",
      burden: "Reasonable", debtDetail: "無借貸",
    };
    cv.workDuties = cv.workDuties.map((row, index) => ({
      ...row,
      experienced: index % 2 === 0 ? "yes" : "no",
      experienceDetail: `經驗 ${index + 1}`,
      willing: "yes",
      willingnessDetail: `意向 ${index + 1}`,
    }));
    cv.employers = [{
      location: "香港", period: "2021/01 至 2025/01", houseSize: "1,000 SF", served: "5 人",
      dayOff: "星期日", helpers: "2 人", salary: "HKD 5,200",
      duties: {
        baby: "6 個月", child: "4 歲", elderly: "80 歲", disabled: "協助如廁",
        housework: "全屋", handWash: "絲質衣物", shareRoom: "與嬰兒同房", pets: "兩隻狗",
        marketing: "每日", carWash: "1 輛車", cooking: "港菜", driving: "無", other: "接送",
        detail: "完整原文",
      },
      reasonLeft: "僱主移民",
    }];
    cv.general12 = cv.general12.map((row, index) => ({
      ...row, status: index === 0 ? "no" : index === 1 ? "unknown" : "yes", answer: `答案 ${index + 1}`,
    }));
    cv.health = cv.health.map((row, index) => ({ ...row, status: index === 0 ? "unknown" : "no", detail: `健康資料 ${index + 1}` }));
    cv.social = cv.social.map((row, index) => ({ ...row, status: "yes", answer: `社交資料 ${index + 1}` }));
    cv.security = cv.security.map((row, index) => ({ ...row, status: "no", detail: `安全資料 ${index + 1}` }));
    cv.hobbies = { interests: "烹飪、閱讀", dayOffActivities: "到公園及教堂" };
    cv.photoNote = "兩張菜式照片及一張工作照";

    const result = parse(cv);
    expect(result).toEqual(cv);
    expect(Object.keys(result.personalData.languages)).toEqual(["cantonese", "english", "mandarin", "other"]);
    expect(Object.keys(result.employers[0].duties)).toHaveLength(14);
    expect(result.familyRisk.map((row) => row.key)).toEqual(["familySupport", "emergencyReturn"]);
    expect(result.workDuties.map((row) => row.key)).toEqual(["babies", "children", "elderly", "cooking", "housework", "pets"]);
    expect(result.health.map((row) => row.key)).toEqual([
      "sleepRoutine", "emotionalIssues", "anxiety", "depression", "skinAllergy",
      "foodAllergy", "surgicalHistory", "chronicIllnesses", "medication", "diagnosedDiseases",
    ]);
  });
});
