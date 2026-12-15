import type { Metadata } from "next";
import LegalDoc from "@/components/legal/LegalDoc";

export const metadata: Metadata = {
  title: "僱傭中心用戶登記及每次登入服務使用聲明｜傭易做",
  description:
    "傭易做僱傭中心用戶登記及每次登入服務使用聲明：純 B2B 持牌僱傭中心資格、個人資料合法授權、預付套票及扣票規則、服務細則與免責聲明。",
};

export default function DeclarationPage() {
  return <LegalDoc doc="declaration" />;
}
