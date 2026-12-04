-- ============================================================
-- 題庫 v4：comprehensive 拆成 aptitude / personality
-- 執行位置：Supabase SQL Editor；依賴 interview-question-banks-v3.sql。
-- 本遷移只調整 rubric / category / active，不修改題目或歷史 question_text。
-- 執行後須在發布流程另行運行 `npm run seed:questions -- --set advanced`，以補上延遲記憶新題、
-- 完整 binary criteria、各題最新 rubric 及排序；本 SQL 不會生成翻譯或 TTS。
-- ============================================================

begin;

-- 1) v3 的第一條記憶題其實是「立即複述」指示，不應佔 M1 分數。
--    只識別舊 comprehensive 原文；重跑或新 category 均不會重複改寫。
update public.interview_questions
set rubric = (rubric - 'bands' - 'module') || jsonb_build_object(
  'kind', 'instruction',
  'max', 0,
  'role', 'memory-instruction'
)
where customer_id is null
  and category = 'comprehensive'
  and rubric ->> 'kind' = 'scale'
  and rubric ->> 'module' = 'M1'
  and question like 'I need you to remember 4 important things for me:%';

-- 2) 按現有 rubric kind 分流：scale / instruction → aptitude；choice(DISC) → personality。
--    保留同一 row id、question、translations 及 audio；歷史回答快照不受影響。
update public.interview_questions
set category = case rubric ->> 'kind'
  when 'choice' then 'personality'
  when 'scale' then 'aptitude'
  when 'instruction' then 'aptitude'
  else category
end
where customer_id is null
  and category = 'comprehensive'
  and rubric ->> 'kind' in ('choice', 'scale', 'instruction');

-- 3) 舊版沒有 rubric kind 的 8 題模組不得重新啟用。
--    新版 binary / scale / instruction / choice 均有 kind，因此重跑是冪等的。
update public.interview_questions
set active = false
where customer_id is null
  and category in (
    'personality', 'aptitude', 'infant-care', 'child-care',
    'pet-care', 'housework-cooking'
  )
  and rubric ->> 'kind' is null;

-- 4) 無法識別 rubric 的殘餘 comprehensive 一律下線；有效舊題已在步驟 2 遷移。
update public.interview_questions
set active = false
where customer_id is null
  and category = 'comprehensive';

comment on column public.interview_questions.rubric is '評分定義：binary 用完整 passCriteria/failCriteria（非關鍵詞命中）；scale 用 5/3/1 bands 及 M1-M4；choice 為 DISC；instruction(max=0) 不評分，role 可為 memory-instruction / memory-delayed';

commit;
