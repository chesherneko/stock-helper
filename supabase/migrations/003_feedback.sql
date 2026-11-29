-- ─────────────────────────────────────────────────────────────
-- 003_feedback.sql — [문의] 버튼으로 보낸 글 보관 (메일이 실패해도 여기 남아요)
-- Supabase 대시보드 > SQL Editor 에 붙여넣고 실행하세요. (여러 번 실행해도 안전)
-- ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS feedback (
  id         BIGSERIAL   PRIMARY KEY,
  message    TEXT        NOT NULL,
  pin_hash   VARCHAR(64),
  user_agent TEXT,
  emailed    BOOLEAN     NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 서버(service_role)만 읽고 씀. 브라우저(anon)에는 정책을 주지 않음.
ALTER TABLE feedback ENABLE ROW LEVEL SECURITY;
