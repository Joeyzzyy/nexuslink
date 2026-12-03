import { getSessionCustomer } from "@/lib/booking/auth";
import { getSupabase } from "@/lib/booking/db";
import { getService } from "@/lib/booking/services";
import { createPassCheckoutSession, resolvePassPriceHkd } from "@/lib/booking/stripe";

export const dynamic = "force-dynamic";

/**
 * POST /api/passes/checkout
 * body: { serviceKey, quantity: 1 }
 * 建 pass_order（pending）→ 創建 Stripe Checkout Session → 返回付款頁 URL。
 */
export async function POST(request: Request) {
  const customer = await getSessionCustomer(request);
  if (!customer) {
    return Response.json({ error: "請先登入", code: "LOGIN_REQUIRED" }, { status: 401 });
  }
  const supabase = getSupabase();
  if (!supabase) {
    return Response.json({ error: "服務暫時不可用" }, { status: 503 });
  }

  let body: { serviceKey?: string; quantity?: number };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "請求格式錯誤" }, { status: 400 });
  }
  const service = getService(body.serviceKey || "");
  if (!service || body.quantity !== 1) {
    return Response.json({ error: "請選擇服務項目", code: "CHECKOUT_PARAMS" }, { status: 400 });
  }
  // 測試價覆蓋：訂單記錄與 Stripe 實扣保持一致
  const amountHkd = resolvePassPriceHkd(service.priceHkd);

  // 1) 建待付款訂單
  const { data: order, error: insertErr } = await supabase
    .from("pass_orders")
    .insert({
      customer_id: customer.id,
      service_key: service.key,
      quantity: 1,
      amount_hkd: amountHkd,
      status: "pending",
    })
    .select()
    .single();
  if (insertErr || !order) {
    console.error("[passes] 建訂單失敗:", insertErr);
    return Response.json({ error: "創建訂單失敗，請稍後再試" }, { status: 500 });
  }

  // 2) Stripe Checkout
  let session: { id: string; url: string | null } | null = null;
  try {
    session = await createPassCheckoutSession({
      passOrderId: order.id,
      customer,
      service,
      amountHkd,
    });
  } catch (e) {
    console.error("[passes] Stripe session 失敗:", e);
  }
  if (!session?.url) {
    return Response.json(
      { error: "線上付款未開通，請用即時通訊聯絡我哋購買（9755 0575）", code: "PAYMENT_UNAVAILABLE" },
      { status: 503 }
    );
  }

  await supabase
    .from("pass_orders")
    .update({ stripe_session_id: session.id })
    .eq("id", order.id);

  return Response.json({ url: session.url });
}
