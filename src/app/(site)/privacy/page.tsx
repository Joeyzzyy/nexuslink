import type { Metadata } from "next";
import LegalDoc from "@/components/legal/LegalDoc";

export const metadata: Metadata = {
  title: "私隱政策｜傭易做",
  description:
    "傭易做私隱政策：嚴格遵守香港《個人資料（私隱）條例》（第 486 章），機構對機構資料隔離承諾與雲端留證保存期限說明。",
};

export default function PrivacyPage() {
  return <LegalDoc doc="privacy" />;
}
