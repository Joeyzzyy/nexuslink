"use client";

import Reveal from "@/components/brand/Reveal";
import { useLanguage } from "@/lib/i18n";

export default function ProcessSection() {
  const { t } = useLanguage();

  return (
    <Reveal delay={0.08}>
      <div className="mt-14 rounded-3xl border border-[#e2e8f0] bg-white p-6 shadow-sm sm:p-10">
        <h3 className="mb-8 text-center text-xl font-bold text-[#0f172a]">{t.process.title}</h3>
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {t.process.steps.map((step, index) => (
            <div key={step.title} className="flex flex-col items-center text-center">
              <span className={`mb-3 inline-flex h-12 w-12 items-center justify-center rounded-2xl text-lg font-bold text-white shadow-sm ${index % 2 === 0 ? "bg-[#0f172a]" : "bg-[#0d9488]"}`}>
                {index + 1}
              </span>
              <h4 className="font-bold text-[#0f172a]">{step.title}</h4>
              <p className="mt-1 text-xs leading-relaxed text-[#64748b]">{step.desc}</p>
            </div>
          ))}
        </div>
      </div>
    </Reveal>
  );
}
