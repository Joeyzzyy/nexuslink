"use client";

import Link from "next/link";
import { useLanguage } from "@/lib/i18n";

interface LegalSection {
  heading: string;
  lead?: string;
  paras?: string[];
  bullets?: string[];
}

interface LegalContent {
  title: string;
  intro?: string;
  subtitle?: string;
  effective?: string;
  scope?: string;
  notice?: string;
  copyright?: string;
  sections: LegalSection[];
}

/** 法律文件頁（私隱政策 / 服務條款 / 免責聲明 / 服務使用聲明）：按當前語言渲染字典內容 */
export default function LegalDoc({ doc }: { doc: "privacy" | "terms" | "disclaimer" | "declaration" }) {
  const { t } = useLanguage();
  const d = t.legal[doc] as LegalContent;
  const meta = [d.effective, d.scope].filter(Boolean).join("　｜　");

  return (
    <div className="bg-[#f8f9fc] px-6 py-16 sm:px-10 sm:py-24">
      <div className="mx-auto max-w-[760px]">
        <h1 className="text-[26px] font-bold text-[#161b2e]">{d.title}</h1>
        {d.subtitle && (
          <p className="mt-2 text-[13px] font-semibold text-[#5d6b85]">{d.subtitle}</p>
        )}
        <p className="mt-2 text-[12.5px] font-semibold text-[#8b95ad]">
          {meta ? `${meta}　｜　${t.legal.updated}` : t.legal.updated}
        </p>

        <div className="card mt-8 flex flex-col gap-7 p-7 sm:p-10">
          {d.notice && (
            <p className="rounded-2xl border border-[#f0e2c0] bg-[#fdf8ec] px-5 py-4 text-[13px] leading-[1.9] text-[#7a6420]">
              {d.notice}
            </p>
          )}
          {d.intro && (
            <p className="text-[14px] leading-[1.9] text-[#5d6b85]">{d.intro}</p>
          )}
          {d.sections.map((s) => (
            <section key={s.heading}>
              <h2 className="text-[15.5px] font-bold text-[#161b2e]">{s.heading}</h2>
              {s.lead && (
                <p className="mt-2.5 text-[13.5px] leading-[1.9] text-[#5d6b85]">{s.lead}</p>
              )}
              {s.paras && s.paras.length > 0 && (
                <div className="mt-2.5 flex flex-col gap-2">
                  {s.paras.map((p) => (
                    <p key={p.slice(0, 24)} className="text-[13.5px] leading-[1.9] text-[#5d6b85]">
                      {p}
                    </p>
                  ))}
                </div>
              )}
              {s.bullets && s.bullets.length > 0 && (
                <ul className="mt-2.5 flex list-disc flex-col gap-2 pl-5 marker:text-[#35a07a]">
                  {s.bullets.map((p) => (
                    <li key={p.slice(0, 24)} className="text-[13.5px] leading-[1.9] text-[#5d6b85]">
                      {p}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ))}
          {d.copyright && (
            <p className="border-t border-[#e5e9f2] pt-5 text-center text-[12px] text-[#8b95ad]">
              {d.copyright}
            </p>
          )}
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
