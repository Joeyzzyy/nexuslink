"use client";

import Link from "next/link";
import Logo from "./Logo";
import { brandName, contact, whatsappLink } from "@/lib/brand";
import { SERVICES } from "@/lib/booking/services";
import { useLanguage } from "@/lib/i18n";

export default function SiteFooter() {
  const { t, locale } = useLanguage();
  return (
    <footer className="border-t border-[#1e293b] bg-[#0f172a] px-6 pb-10 pt-14 text-[#cbd5e1] sm:px-10">
      <div className="mx-auto max-w-[1200px]">
        <div className="grid gap-8 border-b border-[#1e293b] pb-10 sm:grid-cols-2 lg:grid-cols-4">
          <div className="flex min-w-0 flex-col gap-3">
            <Logo size={34} wordmarkSize={17} name={brandName(locale)} light />
            <p className="max-w-[300px] text-xs leading-relaxed text-[#94a3b8]">{t.footer.tagline}</p>
            <p className="text-xs text-[#64748b]">{t.footer.operator}</p>
          </div>

          <nav aria-label={t.footer.quickLinks} className="flex flex-col gap-2.5 text-xs">
            <p className="mb-1 text-sm font-bold text-white">{t.footer.quickLinks}</p>
            <Link href="/#services" className="text-[#94a3b8] transition-colors hover:text-[#2dd4bf]">{t.header.nav.services}</Link>
            <Link href="/#interview" className="text-[#94a3b8] transition-colors hover:text-[#2dd4bf]">{t.footer.interview}</Link>
            <Link href="/#rules" className="text-[#94a3b8] transition-colors hover:text-[#2dd4bf]">{t.footer.rules}</Link>
            <Link href="/#faq" className="text-[#94a3b8] transition-colors hover:text-[#2dd4bf]">{t.footer.faq}</Link>
            <Link href="/booking" className="text-[#94a3b8] transition-colors hover:text-[#2dd4bf]">{t.footer.booking}</Link>
            <Link href="/account" className="text-[#94a3b8] transition-colors hover:text-[#2dd4bf]">{t.footer.account}</Link>
          </nav>

          <div className="flex flex-col gap-2.5 text-xs">
            <p className="mb-1 text-sm font-bold text-white">{t.footer.servicesTitle}</p>
            {SERVICES.map((service) => {
              const item = t.services.items[service.key as keyof typeof t.services.items];
              const unit = service.priceUnit ? t.services.units[service.priceUnit] : t.services.perTime;
              return (
                <p key={service.key} className="text-[#94a3b8]">
                  {item.label}
                  <span className="ml-1.5 text-[#64748b]">港幣{service.priceHkd.toLocaleString()}{unit}</span>
                </p>
              );
            })}
          </div>

          <div className="flex flex-col gap-2.5 text-xs">
            <p className="mb-1 text-sm font-bold text-white">{t.footer.contact}</p>
            <p className="text-[#94a3b8]">
              {t.footer.emailLabel}：
              <a href={`mailto:${contact.email}`} className="text-[#2dd4bf] hover:underline">發送查詢電郵</a>
            </p>
            <p className="text-[#94a3b8]">
              {t.footer.whatsappLabel}：
              <a href={whatsappLink} target="_blank" rel="noopener noreferrer" className="text-[#2dd4bf] hover:underline">
                {contact.phone}
              </a>
            </p>
            <p className="text-[#64748b]">{t.footer.hours}</p>
          </div>
        </div>

        <div className="flex flex-col items-center justify-between gap-4 pt-6 text-xs text-[#64748b] sm:flex-row">
          <p>© {new Date().getFullYear()} {brandName(locale)}. {t.footer.rights}</p>
          <nav aria-label="法律文件" className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <Link href="/privacy" className="text-[#94a3b8] transition-colors hover:text-white">{t.footer.legal.privacy}</Link>
            <span>｜</span>
            <Link href="/terms" className="text-[#94a3b8] transition-colors hover:text-white">{t.footer.legal.terms}</Link>
            <span>｜</span>
            <Link href="/disclaimer" className="text-[#94a3b8] transition-colors hover:text-white">{t.footer.legal.disclaimer}</Link>
            <span>｜</span>
            <Link href="/declaration" className="text-[#94a3b8] transition-colors hover:text-white">{t.footer.legal.declaration}</Link>
          </nav>
        </div>
      </div>
    </footer>
  );
}
