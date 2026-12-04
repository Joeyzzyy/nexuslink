-- ============================================================
-- Interview flow v4：可恢復流程狀態 + runtimeKey 作答身份
-- 在 Supabase SQL Editor 執行；全部操作可重複執行，不改寫歷史 question_text。
-- ============================================================

alter table public.interviews
  add column if not exists flow_state jsonb not null default '{}'::jsonb;

alter table public.interview_answers
  add column if not exists runtime_key text;

-- 舊資料普通題以 qid 作 runtimeKey；舊雇主迴圈仍保留原 attempt，不會互相覆蓋。
update public.interview_answers
set runtime_key = question_id::text
where runtime_key is null and question_id is not null;

create index if not exists idx_interview_answers_runtime
  on public.interview_answers(interview_id, runtime_key);

-- 新流程中普通題 runtime_key=qid、雇主題 runtime_key=qid-eK，attempt 均為作答重試次數。
create unique index if not exists uq_interview_answers_runtime_attempt
  on public.interview_answers(interview_id, runtime_key, attempt)
  where runtime_key is not null;

comment on column public.interviews.flow_state is
  'v4 工人端恢復狀態：currentIndex/employerCount/lang/step/supplement；memory answeredAt/delaySeconds 僅服務端寫入';
comment on column public.interview_answers.runtime_key is
  '動態運行時題目 key：普通題=qid，雇主迴圈=qid-eK，延遲回憶=recall qid';
comment on column public.interview_answers.attempt is
  'v4 起為同一 runtime_key 的作答重試序號；雇主序號編碼於 runtime_key（qid-eK），不再借用 attempt';
