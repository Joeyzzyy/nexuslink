"use client";

import { ArrowRight, ShieldCheck, FileText, Brain, ChartBar, Cloud, CheckCircle2 } from "lucide-react";
import AuthGatedLink from "@/components/auth/AuthGatedLink";
import Reveal from "@/components/brand/Reveal";
import { useLanguage } from "@/lib/i18n";

const FEATURE_ICONS = [ShieldCheck, FileText, Brain, ChartBar] as const;

export default function InterviewSection() {
  const { t } = useLanguage();
  const report = t.interview.report;

  return (
    <section id="interview" className="overflow-hidden bg-[#0f172a] px-6 py-16 text-white sm:px-10 sm:py-20">
      <div className="mx-auto grid max-w-[1200px] items-center gap-10 lg:grid-cols-2">
        <Reveal>
          <span className="mb-4 inline-flex items-center rounded-full border border-[#14b8a6]/30 bg-[#14b8a6]/20 px-3 py-1 text-xs font-semibold text-[#5eead4]">
            {t.interview.eyebrow}
          </span>
          <h2 className="text-[clamp(28px,3.5vw,40px)] font-bold leading-[1.3] tracking-[-0.02em]">
            {t.interview.title}
          </h2>
          <p className="mb-6 mt-4 text-sm leading-[1.85] text-[#cbd5e1] sm:text-base">{t.interview.subtitle}</p>

          <div className="mb-8 grid gap-3.5 sm:grid-cols-2">
            {t.interview.features.map((feature, index) => {
              const Icon = FEATURE_ICONS[index];
              return (
                <div key={feature.title} className="rounded-2xl border border-[#334155] bg-[#1e293b]/80 p-4">
                  <div className="mb-1.5 flex items-center gap-2 font-bold text-[#2dd4bf]">
                    <Icon size={17} aria-hidden="true" />
                    <h3 className="text-sm">{feature.title}</h3>
                  </div>
                  <p className="text-xs leading-relaxed text-[#cbd5e1]">{feature.desc}</p>
                </div>
              );
            })}
          </div>

          <AuthGatedLink
            href="/booking?tab=create"
            className="btn-primary inline-flex items-center justify-center gap-2 rounded-xl bg-[#0d9488] px-6 py-3.5 text-sm font-semibold text-white shadow-lg hover:bg-[#14b8a6]"
          >
            {t.interview.cta}
            <ArrowRight size={17} aria-hidden="true" />
          </AuthGatedLink>
        </Reveal>

        <Reveal delay={0.08}>
          <div className="space-y-4 rounded-3xl border border-[#334155] bg-[#1e293b]/95 p-5 shadow-2xl sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#334155] pb-3.5">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-bold text-[#2dd4bf]">{report.title}</span>
                  <span className="inline-flex items-center gap-1 rounded border border-[#3b82f6]/30 bg-[#3b82f6]/20 px-2 py-0.5 text-[10px] font-semibold text-[#93c5fd]">
                    <Cloud size={11} aria-hidden="true" />
                    {report.cloud}
                  </span>
                </div>
                <p className="mt-1 text-sm font-bold sm:text-base">{report.candidate}</p>
              </div>
              <span className="rounded-lg border border-[#10b981]/30 bg-[#10b981]/20 px-3 py-1 text-xs font-bold text-[#6ee7b7]">
                {report.score}
              </span>
            </div>

            <div className="rounded-xl border border-[#334155] bg-[#0f172a]/90 p-3.5">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-1.5">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#5eead4]">
                  <FileText size={13} aria-hidden="true" />
                  {report.cvTitle}
                </span>
                <span className="inline-flex items-center gap-1 text-[11px] text-[#94a3b8]">
                  <CheckCircle2 size={11} aria-hidden="true" />
                  {report.verified}
                </span>
              </div>
              <div className="grid gap-2 text-xs text-[#cbd5e1] sm:grid-cols-3">
                {report.cv.map((item) => (
                  <div key={item} className="rounded-lg bg-[#1e293b]/80 px-2.5 py-2">{item}</div>
                ))}
              </div>
            </div>

            <div className="space-y-3 rounded-xl border border-[#334155] bg-[#0f172a]/90 p-3.5">
              <div className="text-xs font-bold text-[#fcd34d]">{report.assessmentTitle}</div>
              <div className="grid gap-3 text-xs sm:grid-cols-2">
                {report.metrics.map((metric, index) => (
                  <div key={metric.label}>
                    <div className="mb-1 flex justify-between gap-2 text-[#cbd5e1]">
                      <span>{metric.label}</span>
                      <span className={`font-bold ${index === 2 ? "text-[#60a5fa]" : "text-[#2dd4bf]"}`}>{metric.value}</span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#334155]">
                      <div
                        className={`h-full rounded-full ${index === 2 ? "bg-[#3b82f6]" : "bg-[#14b8a6]"}`}
                        style={{ width: `${metric.percent}%` }}
                      />
                    </div>
                  </div>
                ))}
                <div className="flex items-center rounded-lg border border-[#334155] bg-[#1e293b]/90 px-2.5 py-1.5 text-xs font-bold text-[#6ee7b7]">
                  {report.personality}
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-[#334155] bg-[#0f172a]/90 p-3.5 text-xs">
              <div className="mb-1 font-semibold text-[#94a3b8]">{report.analysisTitle}</div>
              <p className="leading-relaxed text-[#cbd5e1]">{report.analysis}</p>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
