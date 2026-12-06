"use client";

import Link from "next/link";
import Logo from "./Logo";
import { brandName, contact, whatsappLink } from "@/lib/brand";
import { SERVICES } from "@/lib/booking/services";
import { useLanguage } from "@/lib/i18n";

/** 站點頁腳：僅首頁使用（功能區 /booking、/account 不顯示） */
export default function SiteFooter() {
  const { t, locale } = useLanguage();
  return (
    <footer className="border-t border-[#e6e9f2] bg-white px-6 py-10 sm:px-10">
      <div className="mx-auto max-w-[1200px]">
        <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
          <div className="flex min-w-0 flex-col gap-3">
            <Logo size={34} wordmarkSize={16} name={brandName(locale)} />
            <p className="max-w-[300px] text-[12.5px] leading-[1.75] text-[#8b95ad]">
              {t.footer.tagline}
            </p>
            <p className="text-[12px] text-black/30">{t.footer.operator}</p>
          </div>

          <nav aria-label={t.footer.quickLinks} className="flex flex-col gap-2.5 text-[13px]">
            <p className="text-[11px] font-bold tracking-[0.18em] text-[#8b95ad]">{t.footer.quickLinks}</p>
            <Link href="/#services" className="font-semibold text-black/50 transition-colors hover:text-[#2a8163]">
              {t.header.nav.services}
            </Link>
            <Link href="/#rules" className="font-semibold text-black/50 transition-colors hover:text-[#2a8163]">
              {t.footer.rules}
            </Link>
            <Link href="/#interview" className="font-semibold text-black/50 transition-colors hover:text-[#2a8163]">
              {t.footer.interview}
            </Link>
            <Link href="/#faq" className="font-semibold text-black/50 transition-colors hover:text-[#2a8163]">
              {t.footer.faq}
            </Link>
            <Link href="/booking" className="font-semibold text-black/50 transition-colors hover:text-[#2a8163]">
              {t.footer.booking}
            </Link>
            <Link href="/account" className="font-semibold text-black/50 transition-colors hover:text-[#2a8163]">
              {t.footer.account}
            </Link>
          </nav>

          <div className="flex flex-col gap-2.5 text-[13px]">
            <p className="text-[11px] font-bold tracking-[0.18em] text-[#8b95ad]">{t.footer.servicesTitle}</p>
            {SERVICES.map((s) => {
              const item = t.services.items[s.key as keyof typeof t.services.items];
              const unit = s.priceUnit ? t.services.units[s.priceUnit] : t.services.perTime;
              return (
                <p key={s.key} className="font-semibold text-black/50">
                  {item.label}
                  <span className="ml-1.5 text-[12px] font-medium text-black/35">
                    HK${s.priceHkd.toLocaleString()}
                    {unit}
                  </span>
                </p>
              );
            })}
          </div>

          <div className="flex flex-col gap-2.5 text-[13px]">
            <p className="text-[11px] font-bold tracking-[0.18em] text-[#8b95ad]">{t.footer.contact}</p>
            <p className="font-semibold text-black/50">
              {t.footer.emailLabel}：
              <a
                href={`mailto:${contact.email}`}
                className="text-black/50 transition-colors hover:text-[#2a8163]"
              >
                {contact.email}
              </a>
            </p>
            <p className="font-semibold text-black/50">
              {t.footer.whatsappLabel}：
              <a
                href={whatsappLink}
                target="_blank"
                rel="noopener noreferrer"
                className="text-black/50 transition-colors hover:text-[#2a8163]"
              >
                {contact.phone}
              </a>
            </p>
            <p className="text-[12px] font-medium text-black/35">{t.footer.hours}</p>
          </div>
        </div>

        <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-[#e6e9f2] pt-6">
          <p className="text-[12px] text-black/30">
            © {new Date().getFullYear()} {brandName(locale)}. {t.footer.rights}
          </p>
          <nav aria-label="Legal" className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px]">
            <Link href="/privacy" className="font-semibold text-black/40 transition-colors hover:text-[#2a8163]">
              {t.footer.legal.privacy}
            </Link>
            <span className="text-black/20">｜</span>
            <Link href="/terms" className="font-semibold text-black/40 transition-colors hover:text-[#2a8163]">
              {t.footer.legal.terms}
            </Link>
            <span className="text-black/20">｜</span>
            <Link href="/disclaimer" className="font-semibold text-black/40 transition-colors hover:text-[#2a8163]">
              {t.footer.legal.disclaimer}
            </Link>
          </nav>
        </div>
      </div>
    </footer>
  );
}
