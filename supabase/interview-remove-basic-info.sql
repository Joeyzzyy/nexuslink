-- ============================================================
-- 取消舊版「基本資料」(basic-info) 公共題庫分組
-- 原因：內容與「個人紀錄」(basic-personal) 重複。
-- 說明：只下線公共題，不刪除資料；歷史舊面試的 70 題主體仍可兼容讀取。
-- 執行位置：Supabase SQL Editor；可重複執行（冪等）。
-- ============================================================

begin;

update public.interview_questions
set active = false
where customer_id is null
  and category = 'basic-info';

commit;
