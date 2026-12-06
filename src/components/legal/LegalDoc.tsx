"use client";

import Link from "next/link";
import { useLanguage } from "@/lib/i18n";

/** 法律文件頁（私隱政策 / 服務條款 / 免責聲明）：按當前語言渲染字典內容 */
export default function LegalDoc({ doc }: { doc: "privacy" | "terms" | "disclaimer" }) {
  const { t } = useLanguage();
  const d = t.legal[doc];

  return (
    <div className="bg-[#f8f9fc] px-6 py-16 sm:px-10 sm:py-24">
      <div className="mx-auto max-w-[760px]">
        <h1 className="text-[26px] font-bold text-[#161b2e]">{d.title}</h1>
        <p className="mt-2 text-[12.5px] font-semibold text-[#8b95ad]">{t.legal.updated}</p>

        <div className="card mt-8 flex flex-col gap-7 p-7 sm:p-10">
          {d.intro && (
            <p className="text-[14px] leading-[1.9] text-[#5d6b85]">{d.intro}</p>
          )}
          {d.sections.map((s) => (
            <section key={s.heading}>
              <h2 className="text-[15.5px] font-bold text-[#161b2e]">{s.heading}</h2>
              <div className="mt-2.5 flex flex-col gap-2">
                {s.paras.map((p) => (
                  <p key={p.slice(0, 24)} className="text-[13.5px] leading-[1.9] text-[#5d6b85]">
                    {p}
                  </p>
                ))}
              </div>
            </section>
          ))}
        </div>

        <p className="mt-8 text-center text-[13px]">
          <Link href="/" className="font-semibold text-[#2a8163] transition-colors hover:text-[#35a07a]">
            ← 返回首頁
          </Link>
        </p>
      </div>
    </div>
  );
}
