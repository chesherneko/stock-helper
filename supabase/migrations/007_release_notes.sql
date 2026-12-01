-- ─────────────────────────────────────────────────────────────
-- 007_release_notes.sql — [새 기능 공지] 매일 08:00 KST 에 전날 추가된 기능을 정리해 저장
-- Supabase 대시보드 > SQL Editor 에 붙여넣고 실행하세요. (여러 번 실행해도 안전)
--
--  · 하루 1행. 새 기능이 없던 날도 기록은 남겨(has_features=false) 다음 날 모으는 시작 시각(until_at)으로 씀
--  · 화면(/api/notices)은 has_features=true 인 최근 7일 행만 보여 줌
-- ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS release_notes (
  notice_date   DATE PRIMARY KEY,                 -- KST 날짜
  since_at      TIMESTAMPTZ NOT NULL,             -- 모은 기간 시작 (지난 공지의 until_at)
  until_at      TIMESTAMPTZ NOT NULL,             -- 모은 기간 끝 (그날 08:00 KST)
  has_features  BOOLEAN NOT NULL DEFAULT false,
  payload       JSONB NOT NULL DEFAULT '{}'::jsonb, -- { features: [{title, text}], fixes: [..], ai_generated, commits }
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- RLS 활성화 (서버 service_role 전용 접근, 브라우저 anon 키에는 정책을 주지 않음)
ALTER TABLE release_notes ENABLE ROW LEVEL SECURITY;
