"use client";

import type { LocaleKey } from "@/lib/interview/i18n";
import type { TemplateSupplement, WorkDutyKey, YesNoUnknown } from "@/lib/interview/cv-v2";

export type SupplementFormData = TemplateSupplement & {
  /** Assessment-sheet metadata; nationality is also mirrored into personalData. */
  nationality?: string;
  petType?: string;
};

const COPY = {
  en: { title: "CV template supplements", desc: "The original 70 questions are unchanged. Fill only missing fields; leave anything unknown blank. The AI will not guess.", personal: "Personal & family", work: "Experience confirmation", employers: "Previous employer supplements", pet: "Pet type", submit: "Save and continue", optional: "Optional" },
  zh: { title: "CV 模板补充资料", desc: "原 70 题保持不变。这里只补充缺少的字段；不知道可留空，AI 不会猜测。", personal: "个人及家庭", work: "工作经验确认", employers: "前雇主补充资料", pet: "家中宠物", submit: "保存并继续", optional: "可选" },
  yue: { title: "CV 模板補充資料", desc: "原 70 題保持不變。呢度只補充缺少嘅欄位；唔知道可以留空，AI 唔會猜測。", personal: "個人及家庭", work: "工作經驗確認", employers: "前僱主補充資料", pet: "家中寵物", submit: "保存並繼續", optional: "可選" },
  id: { title: "Data tambahan templat CV", desc: "70 pertanyaan asli tidak berubah. Isi hanya kolom yang kurang; kosongkan jika tidak tahu. AI tidak akan menebak.", personal: "Data pribadi & keluarga", work: "Konfirmasi pengalaman kerja", employers: "Data tambahan mantan pemberi kerja", pet: "Jenis hewan peliharaan", submit: "Simpan dan lanjutkan", optional: "Opsional" },
  tl: { title: "Karagdagang impormasyon sa CV template", desc: "Hindi babaguhin ang orihinal na 70 tanong. Punan lamang ang kulang; iwanang blanko kung hindi alam. Hindi hahaka ang AI.", personal: "Personal at pamilya", work: "Kumpirmasyon ng karanasan", employers: "Karagdagang dating employer", pet: "Uri ng alaga", submit: "I-save at magpatuloy", optional: "Opsyonal" },
} as const;

const DUTIES: { key: WorkDutyKey; label: string }[] = [
  { key: "babies", label: "照顧嬰兒 / Baby care" },
  { key: "children", label: "照顧小童 / Child care" },
  { key: "elderly", label: "老人護理 / Elderly care" },
  { key: "cooking", label: "烹飪 / Cooking" },
  { key: "housework", label: "一般家務 / Housework" },
  { key: "pets", label: "照顧寵物 / Pet care" },
];

const EMPLOYER_DUTY_FIELDS = [
  ["baby", "嬰兒年齡 Baby age"], ["child", "小孩年齡 Child age"],
  ["elderly", "長者年齡 Elderly age"], ["disabled", "傷殘人士 Disabled"],
  ["housework", "一般家務 Housework"], ["handWash", "手洗衣服 Hand-wash"],
  ["shareRoom", "共用房間 Shared room"], ["pets", "寵物 Pets"],
  ["marketing", "街市買餸 Marketing"], ["carWash", "洗車及車數 Car wash"],
  ["cooking", "烹飪 Cooking"], ["driving", "駕駛 Driving"], ["other", "其他 Other"],
] as const;

const INPUT = "w-full rounded-xl border border-[#dfe4ee] bg-white px-3 py-2 text-[13px] text-[#161b2e] outline-none focus:border-[#35a07a]";

function Field({ label, value, onChange, type = "text", placeholder = "" }: {
  label: string; value: string; onChange: (value: string) => void; type?: string; placeholder?: string;
}) {
  return (
    <label className="block text-[12px] font-semibold text-[#5d6b85]">
      {label}
      <input type={type} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} className={`${INPUT} mt-1`} />
    </label>
  );
}

function StatusSelect({ value, onChange }: { value: YesNoUnknown | undefined; onChange: (value: YesNoUnknown) => void }) {
  return (
    <select value={value || "unknown"} onChange={(e) => onChange(e.target.value as YesNoUnknown)} className={INPUT}>
      <option value="unknown">未明確 / Unknown</option>
      <option value="yes">有 / Yes</option>
      <option value="no">無 / No</option>
    </select>
  );
}

export default function TemplateSupplementForm({
  value,
  onChange,
  onComplete,
  employerCount,
  includePetType,
  lang,
  busy = false,
}: {
  value: SupplementFormData;
  onChange: (next: SupplementFormData) => void;
  onComplete: () => void;
  employerCount: number;
  includePetType: boolean;
  lang: LocaleKey;
  busy?: boolean;
}) {
  const copy = COPY[lang] || COPY.en;
  const data = value || {};
  const update = (recipe: (draft: SupplementFormData) => void) => {
    const draft = structuredClone(data);
    recipe(draft);
    onChange(draft);
  };

  return (
    <div className="space-y-5">
      <div>
        <p className="text-[11px] font-bold uppercase tracking-wide text-[#35a07a]">{copy.optional}</p>
        <h1 className="mt-1 text-[20px] font-bold text-[#161b2e]">{copy.title}</h1>
        <p className="mt-2 text-[13px] leading-[1.8] text-[#5d6b85]">{copy.desc}</p>
      </div>

      <section className="rounded-2xl border border-[#e6e9f2] p-4">
        <h2 className="mb-3 text-[15px] font-bold text-[#161b2e]">{copy.personal}</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="傭工編號 / Maid No." value={data.maidNo || ""} onChange={(v) => update((d) => { d.maidNo = v; })} />
          <Field label="出生日期 / Date of birth" type="date" value={data.DOB || ""} onChange={(v) => update((d) => { d.DOB = v; })} />
          <Field label="國籍 / Nationality" value={data.personalData?.nationality || data.nationality || ""} onChange={(v) => update((d) => {
            d.personalData ||= {}; d.personalData.nationality = v; d.nationality = v;
          })} />
          <Field label="父親年齡 / Father's age" value={data.family?.father?.age || ""} onChange={(v) => update((d) => {
            d.family ||= {}; d.family.father ||= {}; d.family.father.age = v;
          })} />
          <Field label="母親年齡 / Mother's age" value={data.family?.mother?.age || ""} onChange={(v) => update((d) => {
            d.family ||= {}; d.family.mother ||= {}; d.family.mother.age = v;
          })} />
          <Field label="兒子數目 / Sons" value={data.family?.children?.maleCount || ""} onChange={(v) => update((d) => {
            d.family ||= {}; d.family.children ||= {}; d.family.children.maleCount = v;
          })} />
          <Field label="女兒數目 / Daughters" value={data.family?.children?.femaleCount || ""} onChange={(v) => update((d) => {
            d.family ||= {}; d.family.children ||= {}; d.family.children.femaleCount = v;
          })} />
          <Field label="子女年齡（逐位）/ Children's ages" value={data.family?.children?.ages || ""} onChange={(v) => update((d) => {
            d.family ||= {}; d.family.children ||= {}; d.family.children.ages = v;
          })} />
        </div>
      </section>

      <section className="rounded-2xl border border-[#e6e9f2] p-4">
        <h2 className="mb-1 text-[15px] font-bold text-[#161b2e]">{copy.work}</h2>
        <p className="mb-3 text-[12px] text-[#8b95ad]">Q23–Q27 主要詢問意願；這裡補充模板要求的「有／無經驗」。</p>
        <div className="space-y-3">
          {DUTIES.map((duty) => {
            const row = data.workDuties?.find((item) => item.key === duty.key);
            return (
              <div key={duty.key} className="grid items-center gap-2 sm:grid-cols-[1fr_170px]">
                <span className="text-[12.5px] font-semibold text-[#3d4763]">{duty.label}</span>
                <StatusSelect value={row?.experienced} onChange={(status) => update((d) => {
                  d.workDuties ||= [];
                  let item = d.workDuties.find((candidate) => candidate.key === duty.key);
                  if (!item) {
                    item = { key: duty.key, label: duty.label };
                    d.workDuties.push(item);
                  }
                  item.experienced = status;
                })} />
              </div>
            );
          })}
        </div>
      </section>

      {employerCount > 0 && (
        <section className="rounded-2xl border border-[#e6e9f2] p-4">
          <h2 className="mb-3 text-[15px] font-bold text-[#161b2e]">{copy.employers}</h2>
          <div className="space-y-3">
            {Array.from({ length: employerCount }, (_, index) => {
              const employer = data.employers?.[index];
              return (
                <details key={index} className="rounded-xl border border-[#e6e9f2] p-3" open={index === 0}>
                  <summary className="cursor-pointer text-[13px] font-bold text-[#35a07a]">Employer #{index + 1}</summary>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    <Field label="放假安排 / Day off" value={employer?.dayOff || ""} onChange={(v) => update((d) => {
                      d.employers ||= []; d.employers[index] ||= { index }; d.employers[index].dayOff = v;
                    })} />
                    <Field label="上份工資 / Previous salary" value={employer?.salary || ""} onChange={(v) => update((d) => {
                      d.employers ||= []; d.employers[index] ||= { index }; d.employers[index].salary = v;
                    })} />
                  </div>
                  <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    {EMPLOYER_DUTY_FIELDS.map(([key, label]) => (
                      <Field key={key} label={label} value={employer?.duties?.[key] || ""} onChange={(v) => update((d) => {
                        d.employers ||= [];
                        d.employers[index] ||= { index };
                        d.employers[index].duties ||= {};
                        d.employers[index].duties[key] = v;
                      })} />
                    ))}
                  </div>
                </details>
              );
            })}
          </div>
        </section>
      )}

      {includePetType && (
        <section className="rounded-2xl border border-[#e6e9f2] p-4">
          <h2 className="mb-3 text-[15px] font-bold text-[#161b2e]">{copy.pet}</h2>
          <div className="flex flex-wrap gap-2">
            {[["dog", "狗 / Dog"], ["cat", "貓 / Cat"], ["both", "皆有 / Both"]].map(([key, label]) => (
              <button
                type="button"
                key={key}
                onClick={() => update((d) => { d.petType = key; })}
                className={`rounded-full border px-4 py-2 text-[13px] font-semibold ${data.petType === key ? "border-[#35a07a] bg-[#e9f5f0] text-[#2a8163]" : "border-[#dfe4ee] text-[#5d6b85]"}`}
              >
                {label}
              </button>
            ))}
          </div>
        </section>
      )}

      <button
        type="button"
        disabled={busy}
        onClick={onComplete}
        className="inline-flex w-full cursor-pointer items-center justify-center rounded-full bg-[#35a07a] px-6 py-3 text-[14.5px] font-bold text-white hover:bg-[#2a8163] disabled:opacity-60"
      >
        {copy.submit}
      </button>
    </div>
  );
}
