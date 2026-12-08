"use client";

import { useState } from "react";
import { ArrowRight, Check } from "lucide-react";
import AuthGatedLink from "@/components/auth/AuthGatedLink";
import SectionHeader from "@/components/brand/SectionHeader";
import Reveal from "@/components/brand/Reveal";
import { SERVICES } from "@/lib/booking/services";
import { useLanguage } from "@/lib/i18n";

type ServiceCategory = "all" | "airport" | "settlement" | "training";

const SERVICE_CATEGORY: Record<string, Exclude<ServiceCategory, "all">> = {
  pickup: "airport",
  combo: "airport",
  settlement: "settlement",
  boarding: "settlement",
  "nurse-training": "training",
  "onjob-training": "training",
};

const CATEGORIES: ServiceCategory[] = ["all", "airport", "settlement", "training"];

export default function ServicesSection() {
  const { t } = useLanguage();
  const [category, setCategory] = useState<ServiceCategory>("all");
  const visibleServices = SERVICES.filter((service) => category === "all" || SERVICE_CATEGORY[service.key] === category);

  return (
    <section id="services" className="border-t border-[#e2e8f0] bg-white px-6 py-16 sm:px-10 sm:py-20">
      <div className="mx-auto max-w-[1200px]">
        <SectionHeader eyebrow={t.services.eyebrow} title={t.services.title} subtitle={t.services.subtitle} />

        <div className="mb-10 flex flex-wrap items-center justify-center gap-2" aria-label={t.services.filterLabel}>
          {CATEGORIES.map((item) => {
            const selected = category === item;
            return (
              <button
                key={item}
                type="button"
                aria-pressed={selected}
                onClick={() => setCategory(item)}
                className={`cursor-pointer rounded-xl px-4 py-2 text-sm transition-colors ${
                  selected
                    ? "bg-[#0f172a] font-semibold text-white shadow-sm"
                    : "bg-[#f1f5f9] font-medium text-[#475569] hover:bg-[#e2e8f0]"
                }`}
              >
                {t.services.filters[item]}
                {item === "all" ? ` (${SERVICES.length})` : ""}
              </button>
            );
          })}
        </div>

        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {visibleServices.map((service, index) => {
            const copy = t.services.items[service.key as keyof typeof t.services.items];
            const badge = "badge" in copy ? copy.badge : undefined;
            const popular = service.key === "combo";
            return (
              <Reveal key={service.key} delay={index * 0.04} className="h-full">
                <article className="relative flex h-full flex-col justify-between rounded-2xl border border-[#e2e8f0] bg-[#f8fafc]/60 p-6 transition hover:border-[#0d9488]/50 hover:bg-white hover:shadow-lg">
                  {badge && (
                    <span className="absolute -top-3 right-5 rounded-full bg-[#0d9488] px-2.5 py-0.5 text-[11px] font-bold text-white shadow-sm">
                      {badge}
                    </span>
                  )}
                  <div>
                    <div className="mb-3 flex items-start justify-between gap-3">
                      <h3 className="text-lg font-bold text-[#0f172a]">{copy.label}</h3>
                      <p className="shrink-0 text-xl font-bold text-[#0d9488]">
                        HK${service.priceHkd.toLocaleString()}
                        <span className="text-xs font-normal text-[#64748b]">
                          {service.priceUnit ? t.services.units[service.priceUnit] : t.services.perTime}
                        </span>
                      </p>
                    </div>
                    <div className="mb-4 flex flex-wrap gap-1.5">
                      {copy.tags.map((tag) => (
                        <span key={tag} className="rounded-md border border-[#ccfbf1] bg-[#f0fdfa] px-2.5 py-0.5 text-xs font-medium text-[#0f766e]">
                          {tag}
                        </span>
                      ))}
                    </div>
                    <ul className="mb-6 flex flex-col gap-2">
                      {copy.includes.map((item) => (
                        <li key={item} className="flex items-start gap-2 text-sm leading-relaxed text-[#475569]">
                          <Check size={16} className="mt-0.5 shrink-0 text-[#0d9488]" aria-hidden="true" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <AuthGatedLink
                    href={`/booking?service=${encodeURIComponent(service.key)}`}
                    className={`inline-flex w-full items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-sm font-semibold transition-colors ${
                      popular
                        ? "bg-[#0d9488] text-white shadow-sm hover:bg-[#0f766e]"
                        : "border border-[#cbd5e1] bg-white text-[#0f172a] hover:border-[#0f172a] hover:bg-[#0f172a] hover:text-white"
                    }`}
                  >
                    {t.services.bookNow}
                    <ArrowRight size={15} aria-hidden="true" />
                  </AuthGatedLink>
                </article>
              </Reveal>
            );
          })}
        </div>
      </div>
    </section>
  );
}
