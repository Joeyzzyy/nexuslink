"use client";

import type { LocaleKey } from "@/lib/interview/i18n";
import type { TemplateSupplement, WorkDutyKey, YesNoUnknown } from "@/lib/interview/cv-v2";

export type SupplementFormData = TemplateSupplement & {
  /** Assessment-sheet metadata; nationality is also mirrored into personalData. */
  nationality?: string;
  petType?: string;
};

const COPY = {
  en: { title: "履歷模板補充資料", desc: "原 70 題保持不變。呢度只補充缺少嘅欄位；唔知道可以留空，人工智能唔會猜測。", personal: "個人及家庭", work: "工作經驗確認", employers: "前僱主補充資料", pet: "家中寵物", submit: "保存並繼續", optional: "可選" },
  zh: { title: "履历模板补充资料", desc: "原 70 题保持不变。这里只补充缺少的字段；不知道可留空，人工智能不会猜测。", personal: "个人及家庭", work: "工作经验确认", employers: "前雇主补充资料", pet: "家中宠物", submit: "保存并继续", optional: "可选" },
  yue: { title: "履歷模板補充資料", desc: "原 70 題保持不變。呢度只補充缺少嘅欄位；唔知道可以留空，人工智能唔會猜測。", personal: "個人及家庭", work: "工作經驗確認", employers: "前僱主補充資料", pet: "家中寵物", submit: "保存並繼續", optional: "可選" },
  id: { title: "Data tambahan templat riwayat hidup", desc: "70 pertanyaan asli tidak berubah. Isi hanya kolom yang kurang; kosongkan jika tidak tahu. Kecerdasan buatan tidak akan menebak.", personal: "Data pribadi & keluarga", work: "Konfirmasi pengalaman kerja", employers: "Data tambahan mantan pemberi kerja", pet: "Jenis hewan peliharaan", submit: "Simpan dan lanjutkan", optional: "Opsional" },
  tl: { title: "Karagdagang impormasyon sa talambuhay", desc: "Hindi babaguhin ang orihinal na 70 tanong. Punan lamang ang kulang; iwanang blanko kung hindi alam. Hindi hahaka ang katalinuhang artipisyal.", personal: "Personal at pamilya", work: "Kumpirmasyon ng karanasan", employers: "Karagdagang dating employer", pet: "Uri ng alaga", submit: "I-save at magpatuloy", optional: "Opsyonal" },
} as const;

const DUTIES: { key: WorkDutyKey; label: string }[] = [
  { key: "babies", label: "照顧嬰兒" },
  { key: "children", label: "照顧小童" },
  { key: "elderly", label: "老人護理" },
  { key: "cooking", label: "烹飪" },
  { key: "housework", label: "一般家務" },
  { key: "pets", label: "照顧寵物" },
];

const EMPLOYER_DUTY_FIELDS = [
  ["baby", "嬰兒年齡"], ["child", "小孩年齡"],
  ["elderly", "長者年齡"], ["disabled", "傷殘人士"],
  ["housework", "一般家務"], ["handWash", "手洗衣服"],
  ["shareRoom", "共用房間"], ["pets", "寵物"],
  ["marketing", "街市買餸"], ["carWash", "洗車及車數"],
  ["cooking", "烹飪"], ["driving", "駕駛"], ["other", "其他"],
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
      <option value="unknown">未明確</option>
      <option value="yes">有</option>
      <option value="no">無</option>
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
  const copy = COPY[lang] || COPY.yue;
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
          <Field label="傭工編號" value={data.maidNo || ""} onChange={(v) => update((d) => { d.maidNo = v; })} />
          <Field label="出生日期" type="date" value={data.DOB || ""} onChange={(v) => update((d) => { d.DOB = v; })} />
          <Field label="國籍" value={data.personalData?.nationality || data.nationality || ""} onChange={(v) => update((d) => {
            d.personalData ||= {}; d.personalData.nationality = v; d.nationality = v;
          })} />
          <Field label="父親年齡" value={data.family?.father?.age || ""} onChange={(v) => update((d) => {
            d.family ||= {}; d.family.father ||= {}; d.family.father.age = v;
          })} />
          <Field label="母親年齡" value={data.family?.mother?.age || ""} onChange={(v) => update((d) => {
            d.family ||= {}; d.family.mother ||= {}; d.family.mother.age = v;
          })} />
          <Field label="兒子數目" value={data.family?.children?.maleCount || ""} onChange={(v) => update((d) => {
            d.family ||= {}; d.family.children ||= {}; d.family.children.maleCount = v;
          })} />
          <Field label="女兒數目" value={data.family?.children?.femaleCount || ""} onChange={(v) => update((d) => {
            d.family ||= {}; d.family.children ||= {}; d.family.children.femaleCount = v;
          })} />
          <Field label="子女年齡（逐位）" value={data.family?.children?.ages || ""} onChange={(v) => update((d) => {
            d.family ||= {}; d.family.children ||= {}; d.family.children.ages = v;
          })} />
        </div>
      </section>

      <section className="rounded-2xl border border-[#e6e9f2] p-4">
        <h2 className="mb-1 text-[15px] font-bold text-[#161b2e]">{copy.work}</h2>
        <p className="mb-3 text-[12px] text-[#8b95ad]">第 23 至 27 題主要詢問意願；這裡補充模板要求的「有／無經驗」。</p>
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
                  <summary className="cursor-pointer text-[13px] font-bold text-[#35a07a]">第 {index + 1} 位僱主</summary>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    <Field label="放假安排" value={employer?.dayOff || ""} onChange={(v) => update((d) => {
                      d.employers ||= []; d.employers[index] ||= { index }; d.employers[index].dayOff = v;
                    })} />
                    <Field label="上份工資" value={employer?.salary || ""} onChange={(v) => update((d) => {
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
            {[["dog", "狗"], ["cat", "貓"], ["both", "皆有"]].map(([key, label]) => (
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
