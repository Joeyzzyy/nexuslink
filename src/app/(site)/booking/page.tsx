import type { Metadata } from "next";
import BookingClient from "./BookingClient";
import { SERVICES } from "@/lib/booking/services";

export const metadata: Metadata = {
  title: "服務預約",
  description:
    "網上預約陪同驗身、工人接機或全部打包服務，提交資料後專人確認並電郵通知。立即預約，流程透明簡單。",
};

export default async function BookingPage({
  searchParams,
}: {
  searchParams: Promise<{ service?: string | string[]; tab?: string | string[] }>;
}) {
  const { service, tab } = await searchParams;
  const serviceKey = Array.isArray(service) ? service[0] : service;
  const initialServiceKey = serviceKey && SERVICES.some((item) => item.key === serviceKey) ? serviceKey : "";
  const tabKey = Array.isArray(tab) ? tab[0] : tab;
  const initialTab = tabKey === "create" ? "create" : "book";

  return <BookingClient initialServiceKey={initialServiceKey} initialTab={initialTab} />;
}
