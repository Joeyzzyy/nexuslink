import { getSupabase } from "@/lib/booking/db";
import { adminUnauthorized, isAdminRequest } from "@/lib/booking/admin-auth";
import { INTERVIEW_BUCKET } from "../route";

export const dynamic = "force-dynamic";

type StoredPhoto = {
  kind: "personal" | "dish" | "work";
  label: string;
  path: string;
  legacyUrl: string | null;
};

function stringField(row: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    if (typeof row[key] === "string" && row[key].trim()) return (row[key] as string).trim();
  }
  return "";
}

/** 兼容個人近照 applicant/portrait、3 張菜式及 2 張工作照的歷史命名。 */
function storedPhotos(value: unknown): StoredPhoto[] {
  if (!Array.isArray(value)) return [];
  const out: StoredPhoto[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const row = item as Record<string, unknown>;
    let path = stringField(row, ["path", "storagePath", "storage_path", "filePath", "file_path"]);
    let legacyUrl = stringField(row, ["url"]) || null;
    if (/^https?:\/\//i.test(path)) {
      legacyUrl ||= path;
      path = "";
    }
    const token = `${stringField(row, ["kind", "type", "photoKey", "photo_key"])} ${path} ${legacyUrl || ""}`.toLowerCase();
    const kind = /personal|portrait|applicant|profile|headshot/.test(token)
      ? "personal"
      : /dish|food|cook/.test(token) ? "dish" : "work";
    out.push({ kind, label: stringField(row, ["label", "description", "title"]), path, legacyUrl });
  }
  return out;
}

/** GET 面試詳情：作答記錄（含視頻 signed URL）+ 報告 + 簡歷下載鏈接 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  if (!isAdminRequest(request)) return adminUnauthorized();
  const supabase = getSupabase();
  if (!supabase) return Response.json({ error: "數據庫未配置" }, { status: 503 });

  const { id } = await params;
  const { data: interview, error } = await supabase
    .from("interviews")
    .select("*")
    .eq("id", id)
    .single();
  if (error || !interview) return Response.json({ error: "面試不存在" }, { status: 404 });

  const { data: answers } = await supabase
    .from("interview_answers")
    .select("*")
    .eq("interview_id", id)
    .order("created_at", { ascending: true });

  const questionIds = [...new Set((answers || []).map((answer) => answer.question_id).filter(Boolean))] as string[];
  const { data: questionRows } = questionIds.length > 0
    ? await supabase.from("interview_questions").select("id, translations").in("id", questionIds)
    : { data: [] };
  const questionDisplay = new Map((questionRows || []).map((question) => {
    const translations = (question.translations || {}) as Record<string, string>;
    return [question.id as string, translations.yue || translations.zh || "中文題目未有提供"] as const;
  }));

  // 面試結尾聲明：手寫簽名 / 即時自拍（storage 路徑）
  const rawAttestation = interview.attestation && typeof interview.attestation === "object" && !Array.isArray(interview.attestation)
    ? interview.attestation as Record<string, unknown>
    : null;
  const attestationSignaturePath = typeof rawAttestation?.signaturePath === "string" ? rawAttestation.signaturePath : "";
  const attestationSelfiePath = typeof rawAttestation?.selfiePath === "string" ? rawAttestation.selfiePath : "";

  // 批量生成視頻/音頻段/簡歷/照片/聲明 signed URL（1 小時）
  const photos = storedPhotos(interview.photos);
  const paths = [...new Set([
    ...(answers || []).map((a) => a.video_path).filter(Boolean),
    ...(answers || []).map((a) => a.audio_path).filter(Boolean),
    interview.resume_file_path,
    ...photos.map((photo) => photo.path),
    attestationSignaturePath,
    attestationSelfiePath,
  ].filter(Boolean) as string[])];
  const urlMap = new Map<string, string>();
  if (paths.length > 0) {
    const { data: signed, error: signError } = await supabase.storage
      .from(INTERVIEW_BUCKET)
      .createSignedUrls(paths, 3600);
    if (signError) console.error("[interview] 詳情媒體 signed URL 失敗:", signError);
    for (const s of signed || []) {
      if (s.path && s.signedUrl) urlMap.set(s.path, s.signedUrl);
    }
  }

  return Response.json({
    interview: {
      ...interview,
      resume_url: interview.resume_file_path ? urlMap.get(interview.resume_file_path) || null : null,
      photos: photos.map((photo) => ({
        kind: photo.kind,
        label: photo.label,
        path: photo.path,
        url: photo.path ? urlMap.get(photo.path) || null : photo.legacyUrl,
      })),
      attestation: rawAttestation ? {
        signaturePath: attestationSignaturePath,
        selfiePath: attestationSelfiePath,
        signatureUrl: attestationSignaturePath ? urlMap.get(attestationSignaturePath) || null : null,
        selfieUrl: attestationSelfiePath ? urlMap.get(attestationSelfiePath) || null : null,
        declarationAccepted: rawAttestation.declarationAccepted === true,
        declarationVersion: typeof rawAttestation.declarationVersion === "string" ? rawAttestation.declarationVersion : null,
        acceptedAt: typeof rawAttestation.acceptedAt === "string" ? rawAttestation.acceptedAt : null,
        lang: typeof rawAttestation.lang === "string" ? rawAttestation.lang : null,
      } : null,
    },
    answers: (answers || []).map((a) => ({
      ...a,
      question_display: questionDisplay.get(a.question_id) || "中文題目未有提供",
      video_url: a.video_path ? urlMap.get(a.video_path) || null : null,
      audio_url: a.audio_path ? urlMap.get(a.audio_path) || null : null,
    })),
  });
}

/**
 * DELETE /api/admin/interviews/[id]
 * 刪除整場面試：作答記錄（級聯）、storage 視頻、簡歷原件、面試記錄。
 */
export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  if (!isAdminRequest(request)) return adminUnauthorized();
  const supabase = getSupabase();
  if (!supabase) return Response.json({ error: "數據庫未配置" }, { status: 503 });

  const { id } = await params;
  const { data: interview } = await supabase
    .from("interviews")
    .select("id, resume_file_path")
    .eq("id", id)
    .maybeSingle();
  if (!interview) return Response.json({ error: "面試不存在" }, { status: 404 });

  // 清理 storage：視頻目錄 + 照片目錄 + 簡歷原件
  const { data: files } = await supabase.storage
    .from(INTERVIEW_BUCKET)
    .list(`videos/${id}`, { limit: 100 });
  const paths = (files || []).map((f) => `videos/${id}/${f.name}`);
  const { data: photoFiles } = await supabase.storage
    .from(INTERVIEW_BUCKET)
    .list(`photos/${id}`, { limit: 100 });
  for (const f of photoFiles || []) paths.push(`photos/${id}/${f.name}`);
  const { data: attestationFiles } = await supabase.storage
    .from(INTERVIEW_BUCKET)
    .list(`attestation/${id}`, { limit: 20 });
  for (const f of attestationFiles || []) paths.push(`attestation/${id}/${f.name}`);
  if (interview.resume_file_path) paths.push(interview.resume_file_path);
  if (paths.length > 0) {
    const { error: rmErr } = await supabase.storage.from(INTERVIEW_BUCKET).remove(paths);
    if (rmErr) console.error("[interview] 清理存儲失敗:", rmErr);
  }

  const { error } = await supabase.from("interviews").delete().eq("id", id);
  if (error) {
    console.error("[interview] 刪除失敗:", error);
    return Response.json({ error: "刪除失敗" }, { status: 500 });
  }
  return Response.json({ ok: true });
}
