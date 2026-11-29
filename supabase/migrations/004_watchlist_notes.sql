-- ─────────────────────────────────────────────────────────────
-- 004_watchlist_notes.sql — [Phase 6] 관심종목 "나만의 기준선" (목표가·손절가·한 줄 메모)
-- Supabase 대시보드 > SQL Editor 에 붙여넣고 실행하세요. (여러 번 실행해도 안전)
-- ─────────────────────────────────────────────────────────────
ALTER TABLE watchlists
  ADD COLUMN IF NOT EXISTS target_price INTEGER CHECK (target_price IS NULL OR target_price > 0),
  ADD COLUMN IF NOT EXISTS stop_price   INTEGER CHECK (stop_price IS NULL OR stop_price > 0),
  ADD COLUMN IF NOT EXISTS memo         VARCHAR(120);
