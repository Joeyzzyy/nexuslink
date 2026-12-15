-- ============================================================
-- 可選分類 v5：恢復《可選分類.docx》仍需使用的舊公共題章節
-- 執行位置：Supabase SQL Editor；請在 interview-question-banks-v4.sql 之後執行。
-- 不修改題目、譯文、音頻或歷史回答；行政資料及其餘重複舊章節繼續封存。
-- 若資料庫缺少這些章節的題目，請再執行 npm run seed:questions（完整種子）補齊。
-- ============================================================

begin;

update public.interview_questions
set active = true
where customer_id is null
  and category in ('skills', 'language', 'country', 'preferences', 'legal');

comment on column public.interviews.sections is
  'Advanced 可選分類；含 modules-v2 標記時只出所選分類，無標記的舊數組沿用 70 題主體＋basic-info';

commit;
