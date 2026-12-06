import type { Metadata } from "next";
import LegalDoc from "@/components/legal/LegalDoc";

export const metadata: Metadata = {
  title: "服務條款｜傭易做 NexusLink",
  description:
    "傭易做服務條款：純 B2B 用戶資格、套票有效期 1 年、提前 3 日預約、接機時段與取消退票規則、交通費實報實銷及惡劣天氣安排。",
};

export default function TermsPage() {
  return <LegalDoc doc="terms" />;
}
