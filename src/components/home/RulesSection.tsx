"use client";

import SectionHeader from "@/components/brand/SectionHeader";
import Reveal from "@/components/brand/Reveal";
import ProcessSection from "@/components/home/ProcessSection";
import { useLanguage } from "@/lib/i18n";

const RULE_STYLES = [
  { border: "border-l-[#0f172a]", label: "text-[#1e3a8a]" },
  { border: "border-l-[#0d9488]", label: "text-[#0f766e]" },
  { border: "border-l-[#f59e0b]", label: "text-[#b45309]" },
] as const;

export default function RulesSection() {
  const { t } = useLanguage();

  return (
    <section id="rules" className="border-t border-[#e2e8f0] bg-[#f8fafc] px-6 py-16 sm:px-10 sm:py-20">
      <div className="mx-auto max-w-[1200px]">
        <SectionHeader title={t.rules.title} subtitle={t.rules.subtitle} />

        <div className="grid gap-6 md:grid-cols-3">
          {t.rules.items.map((rule, index) => (
            <Reveal key={rule.title} delay={index * 0.06} className="h-full">
              <article className={`flex h-full flex-col gap-2 rounded-2xl border border-l-4 border-[#e2e8f0] bg-white p-6 shadow-sm ${RULE_STYLES[index].border}`}>
                <p className={`text-xs font-bold uppercase tracking-wider ${RULE_STYLES[index].label}`}>{rule.label}</p>
                <h3 className="text-lg font-bold text-[#0f172a]">{rule.title}</h3>
                <p className="text-sm leading-relaxed text-[#475569]">{rule.desc}</p>
              </article>
            </Reveal>
          ))}
        </div>

        <ProcessSection />
      </div>
    </section>
  );
}
