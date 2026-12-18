# 傭易做 — 服務預約 + AI 視頻面試平台

品牌概念：**Link・連結**（靛藍 `#4f46e5` → 青 `#06b6d4` 漸變，雙環相扣 logo）。

## 功能

**前台（用戶端）**
- `/` 品牌首頁（Hero / 服務項目 / 服務流程 / AI 面試介紹 / 關於 / CTA）
- `/login` 電郵 **或** 手機短訊驗證碼登入（首次登入即自動註冊）
- `/account` 賬號中心：綁定 / 解綁電郵與手機號（**必須至少保留一種**，暫不支援註銷賬戶）
- `/booking` 服務預約（按次購買套票：我的套票 / 購買套票 / 發起預約）

**服務及收費（HKD）**（配置見 `src/lib/booking/services.ts`，code-as-config 單一數據源）
- 工人接機 $300/次（接機時段只設 11:00 / 15:00 兩個選擇）
- 驗身 + 接機 $550/次（驗身報告經即時通訊發送）
- 上門辦理離職安排（接走姐姐）$1000/次（車費另計）
- 印尼護士上門培訓 $500/小時起
- 在職培訓 $100/小時（4 小時起計）

**前台（用戶端）**
- `/` 品牌首頁
- 登入彈窗（全站任意位置觸發）/ `/login` 深鏈回退
- `/account` 賬號中心：綁定 / 解綁電郵與手機號（至少保留一種，暫不支援註銷）
- `/booking` 預約工作台：發起預約 / 我的套票（餘額+購買）/ 我的預約 / AI 面試（付費訂閱）

**AI 視頻面試（月費訂閱制，Stripe subscription）**
- **Basic Plan（核實 CV）HK$199/月**：Q1–Q50＋最終聲明、前雇主按每份合約追問、逐題視頻/轉寫及 AI 簡歷匹配報告。公共題庫之外，agency 可新增自訂題，或只對自己停用公共題（`interview_question_preferences`）。
- **Advanced Plan（自製 CV）HK$399/月**：按《可選分類》提供 23 個獨立分類，全部可自由組合或全部不選；僱傭歷史按前僱主數量動態追問，DISC、能力及照顧／家務測試按所選分類評分。
- **評分完全按 docs**：4 份專項各 12 題，逐題完整 PASS/FAIL 標準、/12 總分及三檔建議；M1–M4 各兩題 5/3/1、各 /10；DISC 10 題只統計類型，不生成額外總分或合格線。
- **延遲記憶**：立即复述後繼續其他談話，600 秒插入回憶抽問；超過 900 秒必須重新測試，服務端保存實際延遲並防止跳過。
- **Advanced CV**：完整 11 章字段、家庭/財務風險、一般諮詢 Yes/No、健康 10 維、安全 6 項及每位雇主詳細職責；作答後另有模板補充資料，未知標「未提供」，不讓 AI 虛構。支持 TXT、列印/保存 PDF；選中實務作品照片分類時可上傳個人近照＋最多 3 菜式＋2 工作照。
- 工人端 `/interview/<token>` 免登入，問一題錄一題；流程狀態、雇主數、補充資料和照片均可刷新恢復。服務端重算必答題單，評分標準及 DISC 映射不下發工人。
- **斷點續答**：逐題作答與進度自動保存（`flow_state`），工人可隨時退出，重開同一連結由上次位置繼續（同意頁顯示已答題數及「繼續作答」）；舊 v3 面試（`flow_state={}`）由 GET 按已落庫作答推導續答位置（`deriveResumeStateFromAnswers`，兼容舊雇主 attempt 映射）。中介列表顯示「已答 N 題 · 進度已保存」。
- 報告/CV/評分生成失敗會保存 `generation_errors`，記錄頁可重新生成；主體題只標「已作答」，不冒充 AI 通過。
- 舊 continuous 面試保留兼容：整段錄製→整段轉寫→按題切分→整體報告。
- **統一粵語**：全站界面以粵語中文顯示；工人端面試保留多語言切換。
- **多語言**：題目新增/修改時自動翻譯 5 語（英/印尼/菲/普/粵）並生成自然女性 TTS（英文 CalmWoman、普通話 Warm Bestie、粵語 GentleLady、印尼語 GentleGirl，菲律賓語 CalmWoman）；動態雇主題按實際雇主序號朗讀，工人端可切換語言及重播。
- 訂閱由 Stripe webhook 同步；無有效訂閱時 `POST /api/my/interviews` 返回 402，面試及自訂模板均按用戶隔離。
- 題庫種子：`npm run seed:questions`（`--set core70` 70 題 / `--set basic-v3` Q1–Q50＋count＋聲明 / `--set assessments` 67 題 / `--set advanced` 83 題附加題庫；`--force` 重生成譯文/TTS）。
- v4 遷移：`interview-question-banks-v4.sql`、`interview-flow-v4.sql`、`interview-agency-templates-v4.sql`（模組分類、恢復狀態、runtime key、agency 模板偏好、Maid No 與生成錯誤）。
- v5 可選分類：`interview-optional-modules-v5.sql`（恢復 5 個仍使用的舊公共題章節，並記錄新舊 `sections` 格式兼容規則）。
- 資料表（`interview_questions` / `interviews` / `interview_answers` / `subscriptions`）與主站預約系統完全獨立，後續可隨時拆分成獨立服務

**後台（管理端，Ant Design）**
- `/admin` 預約訂單管理（視頻面試題庫/發起/記錄為前台功能，登入後於 `/booking` 使用）
- **密碼門禁**：進入 `/admin` 與調用 `/api/admin/*` 需先輸入管理密碼（環境變量 `ADMIN_PASSWORD`，未配置時默認 `admin@2026`，登入後 12 小時有效）

## 啟動

```bash
npm install
npm run dev    # 端口 3000
npm run build && npm run start
```

## 數據庫（Supabase）

依次在 Supabase Dashboard → SQL Editor 執行：

1. `supabase/booking-system.sql` — 基礎預約/套票表
2. `supabase/interview.sql` — 面試題庫/記錄表
3. `supabase/auth-upgrade.sql` — customers 加 `phone`、email 允許 NULL、通用驗證碼表 `otp_codes`
4. `supabase/interview-ownership.sql` — 面試題庫/面試按用戶隔離（`customer_id`）
5. `supabase/interview-i18n.sql` — 題目多語言：`translations` / `audio` 欄位（5 語翻譯 + TTS 語音）
6. `supabase/interview-category.sql` — 題目分類欄位 `category`（公共題庫按章節分組）
7. `supabase/customer-profile.sql` — 用戶註冊資料補全 + 審核流
8. `supabase/board.sql` — 交流區帖子表 + 圖片公共桶
9. `supabase/forum-admin.sql` — 論壇管理員標記 + 帖子置頂
10. `supabase/interview-plans.sql`、`interview-answer-segments.sql`、`interview-processing-status.sql`、`interview-advanced-v2.sql` — 計劃、舊版錄音段及提交狀態
11. `supabase/interview-question-banks-v3.sql` — rubric/assessments 基礎欄位及舊題下線
12. `supabase/interview-question-banks-v4.sql` — DISC/能力模組分類及延遲記憶 rubric
13. `supabase/interview-flow-v4.sql` — 可恢復流程狀態及 runtime key
14. `supabase/interview-agency-templates-v4.sql` — agency 模板偏好、Maid No、生成錯誤
15. `supabase/customer-declaration.sql` — 用戶登記服務使用聲明同意時間及版本記錄
15. `supabase/interview-optional-modules-v5.sql` — 恢復 `skills` / `language` / `country` / `preferences` / `legal` 五個可選分類；**新版部署必做**，否則這些分類會因題目仍為停用而少題
16. `supabase/interview-remove-basic-info.sql` — 下線與「個人紀錄」重複的舊版「基本資料」(basic-info) 公共題；可重複執行

## 公共題庫導入（種子腳本）

執行完上述 SQL 後，導入現行 Basic / Advanced / 評分題庫（含 5 語翻譯 + TTS；舊 Basic 72 中僅上述 5 個分類恢復啟用，其餘繼續封存）：

```bash
npm run seed:questions                 # 冪等，可反覆運行（已齊全的自動跳過）
npm run seed:questions -- --limit 3    # 只跑前 3 題（試跑）
npm run seed:questions -- --force      # 全部重新生成譯文 + 音頻
```

需要 `.env.local` 配置 Supabase；生產使用 `MINIMAX_API_KEY`（可保留 Gemini fallback），本地可改用上述 OpenHubs provider。

**面試 AI Provider（本地 / 生產隔離）**
- 生產預設使用 MiniMax 原廠接口；不要設置 `INTERVIEW_AI_PROVIDER=openhubs`，原有 `MINIMAX_API_KEY` 配置保持不變。
- 本地如暫未充值 MiniMax，可設 `INTERVIEW_AI_PROVIDER=openhubs`，並在 `.env.local` 配置 `OPENHUBS_API_KEY` 與 `OPENHUBS_BASE_URL=https://api.openhubs.com`。密鑰只放服務端 env，不得寫入前端或提交 Git。
- 本地默認模型：文本 `MiniMax-M2.5`、語音轉寫 `qwen-audio-3.0-asr-flash`、視頻兜底 `gemini-3.6-flash`、TTS `speech-2.8-hd`；可用對應 `OPENHUBS_*_MODEL` 變量覆蓋。
- `npm run check:interview-ai` 可做小樣本連通性檢查（加 `-- --all-langs` 驗證五語 TTS→STT），不會修改面試數據或全量生成題庫。
- `npm exec tsx scripts/check-cv-generation.ts`、`npm exec tsx scripts/check-scoring-generation.ts` 分別驗證結構化 CV 與完整評分標準；均使用合成資料，不連接 Supabase。
- 三個 v4 SQL、v5 SQL 及全量種子完成後，`NODE_USE_ENV_PROXY=1 npm exec tsx scripts/verify-interview-e2e.ts` 可建立並自動刪除一場舊格式合成面試，驗證 153 道作答、斷點續答推導（80 題中斷→index 80 續答）、4 個 /12 專項、M1–M4、DISC 與完整 CV。

## 環境變量

見 `.env.local.example`。重點：

- **電郵通道**：`RESEND_API_KEY`（未配置時開發環境直接返回 devCode 顯示在頁面）
- **短訊通道**：`TWILIO_ACCOUNT_SID` / `TWILIO_AUTH_TOKEN` / `TWILIO_FROM_NUMBER`
  （未配置時同上降級；要接其他供應商，改 `src/lib/booking/sms.ts` 即可）

## 主要目錄

```
src/
├─ app/
│  ├─ page.tsx              # 品牌首頁
│  ├─ (site)/               # 帶導航頁腳的站點頁：login / account / booking
│  ├─ admin/                # 管理後台（antd）
│  ├─ interview/[token]/    # 工人端視頻面試
│  └─ api/                  # auth / account / bookings / passes / admin / interview / stripe
├─ components/
│  ├─ brand/                # Logo / SiteHeader / SiteFooter / SectionHeader / Reveal / GlassGlow
│  ├─ home/                 # 首頁各區塊
│  └─ ui/                   # lighthare 風格 UI kit（Button/Input/Tabs/Modal/Badge）
└─ lib/
   ├─ brand.ts              # 品牌常量（VI）
   └─ booking/              # auth（OTP+綁定）/ sms / email / stripe / passes / services
```
