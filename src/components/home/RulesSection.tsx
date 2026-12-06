"use client";

import SectionHeader from "@/components/brand/SectionHeader";
import Reveal from "@/components/brand/Reveal";
import { useLanguage } from "@/lib/i18n";

/** 合作規則：純 B2B 定位 / 套票制度 / 預約與扣票規則 三張速覽卡 */
export default function RulesSection() {
  const { t } = useLanguage();

  return (
    <section id="rules" className="bg-[#f8f9fc] px-6 py-20 sm:px-10 sm:py-28">
      <div className="mx-auto max-w-[1100px]">
        <SectionHeader
          eyebrow={t.rules.eyebrow}
          title={t.rules.title}
          subtitle={t.rules.subtitle}
        />

        <div className="grid gap-5 md:grid-cols-3">
          {t.rules.items.map((rule, i) => (
            <Reveal key={rule.title} delay={i * 0.06} className="h-full">
              <div className="card flex h-full flex-col gap-2.5 border-l-4 border-l-[#35a07a] p-6">
                <p className="text-[11px] font-bold tracking-[0.14em] text-[#35a07a]">{rule.label}</p>
                <h3 className="text-[17px] font-bold text-[#161b2e]">{rule.title}</h3>
                <p className="text-[13.5px] leading-[1.8] text-[#5d6b85]">{rule.desc}</p>
              </div>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}
