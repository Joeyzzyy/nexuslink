import { getSessionCustomer } from "@/lib/booking/auth";
import { parseTicket } from "@/lib/booking/ticket-ocr";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
export const preferredRegion = "sin1"; // Gemini 對香港區域有限制，同面試模組

const ACCEPT = ["image/jpeg", "image/png", "application/pdf"];

/**
 * POST /api/bookings/parse-ticket
 * multipart: file（機票/行程單 JPG/PNG/PDF，≤4MB）
 * → { passengerName, flightNo, arrivalDate, arrivalTime, departure }（識別唔到嘅字段為 null）
 */
export async function POST(request: Request) {
  const customer = await getSessionCustomer(request);
  if (!customer) {
    return Response.json({ error: "請先登入", code: "LOGIN_REQUIRED" }, { status: 401 });
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return Response.json({ error: "請求格式錯誤" }, { status: 400 });
  }
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return Response.json({ error: "請選擇機票檔案", code: "OCR_NO_FILE" }, { status: 400 });
  }
  if (!ACCEPT.includes(file.type)) {
    return Response.json({ error: "格式唔支援（只限圖片或可攜式檔案）", code: "BAD_FORMAT" }, { status: 400 });
  }
  if (file.size > 4 * 1024 * 1024) {
    return Response.json(
      { error: "檔案超過 4 兆字節上限，請壓縮或截圖後再上傳", code: "FILE_TOO_LARGE" },
      { status: 400 }
    );
  }

  try {
    const result = await parseTicket(Buffer.from(await file.arrayBuffer()), file.type);
    if (!result.flightNo && !result.passengerName && !result.arrivalDate && !result.arrivalTime) {
      return Response.json({ error: "識別唔到機票資料，請手動輸入", code: "OCR_EMPTY" }, { status: 422 });
    }
    return Response.json(result);
  } catch (e) {
    console.error("[parse-ticket]", e);
    return Response.json(
      { error: "識別失敗，請手動輸入" },
      { status: 500 }
    );
  }
}
