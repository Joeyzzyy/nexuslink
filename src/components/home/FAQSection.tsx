"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import SectionHeader from "@/components/brand/SectionHeader";
import Reveal from "@/components/brand/Reveal";
import { whatsappLink } from "@/lib/brand";
import { useLanguage } from "@/lib/i18n";

export default function FAQSection() {
  const { t } = useLanguage();
  const firstItem = t.faq.items[0];
  const [category, setCategory] = useState("all");
  const [open, setOpen] = useState<string | null>(firstItem ? `${firstItem.cat}-${firstItem.q}` : null);
  const cats = Object.entries(t.faq.cats) as [string, string][];
  const visibleCats = category === "all" ? cats : cats.filter(([key]) => key === category);

  const selectCategory = (key: string) => {
    setCategory(key);
    const first = t.faq.items.find((item) => key === "all" || item.cat === key);
    setOpen(first ? `${first.cat}-${first.q}` : null);
  };

  return (
    <section id="faq" className="border-t border-[#e2e8f0] bg-white px-6 py-16 sm:px-10 sm:py-20">
      <div className="mx-auto max-w-[900px]">
        <SectionHeader eyebrow={t.faq.eyebrow} title={t.faq.title} subtitle={t.faq.subtitle} />

        <div className="mb-8 flex flex-wrap items-center justify-center gap-2" aria-label={t.faq.filterLabel}>
          {["all", ...cats.map(([key]) => key)].map((key) => {
            const selected = category === key;
            return (
              <button
                key={key}
                type="button"
                aria-pressed={selected}
                onClick={() => selectCategory(key)}
                className={`cursor-pointer rounded-xl px-3.5 py-2 text-xs transition-colors sm:text-sm ${
                  selected
                    ? "bg-[#0f172a] font-bold text-white shadow-sm"
                    : "bg-[#f1f5f9] font-medium text-[#475569] hover:bg-[#e2e8f0]"
                }`}
              >
                {key === "all" ? `${t.faq.all} (${t.faq.items.length})` : t.faq.cats[key as keyof typeof t.faq.cats]}
              </button>
            );
          })}
        </div>

        <div className="flex flex-col gap-8">
          {visibleCats.map(([catKey, catLabel]) => {
            const items = t.faq.items.filter((item) => item.cat === catKey);
            if (items.length === 0) return null;
            return (
              <div key={catKey}>
                {category === "all" && (
                  <p className="mb-4 text-xs font-bold tracking-[0.14em] text-[#0d9488]">{catLabel}</p>
                )}
                <div className="flex flex-col gap-3">
                  {items.map((item) => {
                    const id = `${catKey}-${item.q}`;
                    const isOpen = open === id;
                    return (
                      <div key={item.q} className="overflow-hidden rounded-2xl border border-[#e2e8f0] bg-[#f8fafc]/50">
                        <button
                          type="button"
                          onClick={() => setOpen(isOpen ? null : id)}
                          aria-expanded={isOpen}
                          className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left transition-colors hover:bg-[#f1f5f9] sm:px-6"
                        >
                          <span className="text-sm font-bold leading-[1.6] text-[#0f172a] sm:text-base">{item.q}</span>
                          <ChevronDown
                            size={18}
                            aria-hidden="true"
                            className={`shrink-0 transition-transform duration-300 ${isOpen ? "rotate-180 text-[#0d9488]" : "text-[#94a3b8]"}`}
                          />
                        </button>
                        {isOpen && (
                          <div className="flex flex-col gap-2.5 border-t border-[#e2e8f0] bg-white px-5 py-4 sm:px-6">
                            {item.a.map((para) => (
                              <p key={para.slice(0, 24)} className="text-xs leading-[1.85] text-[#475569] sm:text-sm">{para}</p>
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
          <p className="mt-8 rounded-2xl border border-[#99f6e4] bg-[#f0fdfa]/70 p-5 text-center text-sm text-[#334155]">
            {t.faq.whatsappPrompt}{" "}
            <a
              href={whatsappLink}
              target="_blank"
              rel="noopener noreferrer"
              className="ml-1 font-bold text-[#0f766e] underline underline-offset-4 hover:text-[#0d9488]"
            >
              {t.faq.whatsappCta} ➔
            </a>
          </p>
        </Reveal>
      </div>
    </section>
  );
}
