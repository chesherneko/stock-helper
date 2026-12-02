-- ─────────────────────────────────────────────────────────────
-- 008_theme_rank.sql — [테마 순위] 네이버 테마 소속표 + 전일 순위 저장
-- Supabase 대시보드 > SQL Editor 에 붙여넣고 실행하세요. (여러 번 실행해도 안전)
--
--  · stock_themes     : 테마 ↔ 종목 소속표. 아침 작업이 하루 한 번 통째로 새로 받아 바꿈
--  · theme_rank_daily : 거래일별 장 마감 테마 순위 (한 번 저장하면 덮어쓰지 않음, 30일 보관)
-- ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS stock_themes (
  theme_no    TEXT NOT NULL,                     -- 네이버 테마 번호
  theme_name  TEXT NOT NULL,
  stock_code  TEXT NOT NULL,                     -- 6자리 종목코드
  synced_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (theme_no, stock_code)
);
CREATE INDEX IF NOT EXISTS stock_themes_stock_code_idx ON stock_themes (stock_code);

CREATE TABLE IF NOT EXISTS theme_rank_daily (
  trade_date  DATE PRIMARY KEY,                  -- 거래일 (KST)
  payload     JSONB NOT NULL,                    -- ThemeRankPayload
  saved_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- RLS 활성화 (서버 service_role 전용 접근, 브라우저 anon 키에는 정책을 주지 않음)
ALTER TABLE stock_themes     ENABLE ROW LEVEL SECURITY;
ALTER TABLE theme_rank_daily ENABLE ROW LEVEL SECURITY;
