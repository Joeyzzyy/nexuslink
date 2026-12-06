"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import SectionHeader from "@/components/brand/SectionHeader";
import Reveal from "@/components/brand/Reveal";
import { whatsappLink } from "@/lib/brand";
import { useLanguage } from "@/lib/i18n";

/** 常見問題：按類別分組的手風琴（16 題，涵蓋賬戶 / 套票 / 預約退票 / 服務與 AI 面試） */
export default function FAQSection() {
  const { t } = useLanguage();
  const [open, setOpen] = useState<string | null>(null);

  const cats = Object.entries(t.faq.cats) as [string, string][];

  return (
    <section id="faq" className="px-6 py-20 sm:px-10 sm:py-28">
      <div className="mx-auto max-w-[860px]">
        <SectionHeader
          eyebrow={t.faq.eyebrow}
          title={t.faq.title}
          subtitle={t.faq.subtitle}
        />

        <div className="flex flex-col gap-10">
          {cats.map(([catKey, catLabel]) => {
            const items = t.faq.items.filter((item) => item.cat === catKey);
            if (items.length === 0) return null;
            return (
              <div key={catKey}>
                <p className="mb-4 text-[12px] font-bold tracking-[0.18em] text-[#35a07a]">
                  {catLabel}
                </p>
                <div className="flex flex-col gap-3">
                  {items.map((item) => {
                    const id = `${catKey}-${item.q}`;
                    const isOpen = open === id;
                    return (
                      <div key={item.q} className="card overflow-hidden">
                        <button
                          type="button"
                          onClick={() => setOpen(isOpen ? null : id)}
                          aria-expanded={isOpen}
                          className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left"
                        >
                          <span className="text-[14.5px] font-bold leading-[1.6] text-[#161b2e]">
                            {item.q}
                          </span>
                          <ChevronDown
                            size={16}
                            aria-hidden="true"
                            className={`shrink-0 text-[#35a07a] transition-transform duration-300 ${
                              isOpen ? "rotate-180" : ""
                            }`}
                          />
                        </button>
                        {isOpen && (
                          <div className="flex flex-col gap-2.5 border-t border-[#eef1f7] px-5 py-4">
                            {item.a.map((para) => (
                              <p key={para.slice(0, 24)} className="text-[13.5px] leading-[1.85] text-[#5d6b85]">
                                {para}
                              </p>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        <Reveal delay={0.1}>
          <p className="mt-10 rounded-2xl border border-[#d9ece4] bg-[#f2faf6] px-6 py-5 text-center text-[13.5px] font-semibold text-[#161b2e]">
            {t.faq.whatsappPrompt}{" "}
            <a
              href={whatsappLink}
              target="_blank"
              rel="noopener noreferrer"
              className="font-bold text-[#2a8163] underline underline-offset-4 hover:text-[#35a07a]"
            >
              {t.faq.whatsappCta} ➔
            </a>
          </p>
        </Reveal>
      </div>
    </section>
  );
}
