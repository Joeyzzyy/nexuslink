-- Agency-specific Basic/Advanced template preferences.
-- Shared questions remain global; each agency may disable a shared item for its own interviews only.
create table if not exists public.interview_question_preferences (
  customer_id uuid not null references public.customers(id) on delete cascade,
  question_id uuid not null references public.interview_questions(id) on delete cascade,
  active boolean not null default true,
  updated_at timestamptz not null default now(),
  primary key (customer_id, question_id)
);

comment on table public.interview_question_preferences is
  'Per-agency shared-question overrides; active=false hides that shared question only for this agency.';

alter table public.interviews
  add column if not exists maid_no text,
  add column if not exists generation_errors jsonb not null default '[]'::jsonb;

comment on column public.interviews.maid_no is 'Maid/Candidate No. shown on the advanced CV template';
comment on column public.interviews.generation_errors is
  'Report/CV/assessment generation failures; empty means all required outputs were generated.';
