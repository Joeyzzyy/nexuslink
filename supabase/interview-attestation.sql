-- 面試結尾合規聲明：手寫簽名、實時自拍、自願參與及回答真實聲明
-- 工人端提交面試前必須完成簽名、即時自拍並勾選確認，服務端校驗後寫入此列。
alter table interviews add column if not exists attestation jsonb;

comment on column interviews.attestation is '面試結尾聲明記錄：signaturePath / selfiePath（storage attestation/<interview_id>/）、declarationAccepted、declarationVersion、acceptedAt、lang';
