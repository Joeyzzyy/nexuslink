-- ============================================================
-- 僱傭中心用戶登記及每次登入服務使用聲明：同意記錄
-- 執行位置：Supabase SQL Editor；在 customer-profile.sql 之後執行。
-- 提交註冊資料（待審核）前必須勾選同意聲明，complete-profile API 會寫入同意時間及版本。
-- ============================================================

alter table customers
  add column if not exists declaration_accepted_at timestamptz,
  add column if not exists declaration_version text;

comment on column customers.declaration_accepted_at is
  '最近一次提交註冊資料時同意《僱傭中心用戶登記及每次登入服務使用聲明》的時間';
comment on column customers.declaration_version is
  '同意的聲明版本（對應 src/lib/booking/declaration.ts DECLARATION_VERSION）';
