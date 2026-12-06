"use client";

import Image from "next/image";
import { ArrowRight, Check } from "lucide-react";
import AuthGatedLink from "@/components/auth/AuthGatedLink";
import SectionHeader from "@/components/brand/SectionHeader";
import Reveal from "@/components/brand/Reveal";
import { SERVICES } from "@/lib/booking/services";
import { useLanguage } from "@/lib/i18n";

/** 服務項目：情境圖 + 白卡，圖片只取人物場景，避免重複顯示圖內標題 */
export default function ServicesSection() {
  const { t } = useLanguage();

  return (
    <section id="services" className="px-6 py-20 sm:px-10 sm:py-28">
      <div className="mx-auto max-w-[1200px]">
        <SectionHeader
          eyebrow={t.services.eyebrow}
          title={t.services.title}
          subtitle={t.services.subtitle}
        />

        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {SERVICES.map((s, i) => {
            const copy = t.services.items[s.key as keyof typeof t.services.items];
            const badge = "badge" in copy ? copy.badge : undefined;
            return (
              <Reveal key={s.key} delay={i * 0.06} className="h-full">
                <div className="card flex h-full flex-col overflow-hidden">
                  <div className="relative aspect-[16/9] overflow-hidden bg-[#fff6e8]">
                    <Image
                      src={s.image}
                      alt=""
                      fill
                      sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
                      className="object-cover object-[center_85%]"
                    />
                    {badge && (
                      <span className="absolute right-3 top-3 rounded-full bg-[#35a07a] px-2.5 py-1 text-[11px] font-bold text-white shadow-sm">
                        {badge}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-1 flex-col p-6">
                    <h3 className="text-[17px] font-bold text-[#161b2e]">{copy.label}</h3>
                    <p className="mt-2 text-[13.5px] leading-[1.75] text-[#5d6b85]">{copy.description}</p>
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {copy.tags.map((tag) => (
                        <span
                          key={tag}
                          className="rounded-md border border-[#e3eee8] bg-[#f2faf6] px-2 py-0.5 text-[11px] font-semibold text-[#2a8163]"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                    <ul className="mt-4 flex flex-col gap-1.5">
                      {copy.includes.map((item) => (
                        <li key={item} className="flex items-start gap-2 text-[12.5px] text-[#5d6b85]">
                          <Check size={13} className="mt-0.5 shrink-0 text-[#35a07a]" aria-hidden="true" />
                          {item}
                        </li>
                      ))}
                    </ul>
                    <div className="mt-auto pt-6">
                      <p className="text-[15px] font-bold text-[#35a07a]">
                        港幣 {s.priceHkd} 元
                        <span className="ml-1 text-[12px] font-semibold text-[#8b95ad]">
                          {s.priceUnit ? t.services.units[s.priceUnit] : t.services.perTime}
                        </span>
                      </p>
                      <AuthGatedLink
                        href="/booking"
                        className="mt-3 inline-flex items-center gap-1.5 text-[13px] font-bold text-[#35a07a] hover:text-[#2a8163]"
                      >
                        {t.services.bookNow}
                        <ArrowRight size={14} aria-hidden="true" />
                      </AuthGatedLink>
                    </div>
                  </div>
                </div>
              </Reveal>
            );
          })}
        </div>
      </div>
    </section>
  );
}
