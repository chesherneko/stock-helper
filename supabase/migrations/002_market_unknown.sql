-- ─────────────────────────────────────────────────────────────
-- 002_market_unknown.sql — stock_master.market 에 'UNKNOWN' 허용
-- seed:dart 가 KIND(거래소) 목록을 못 받아 corpCode 만으로 새 종목을 넣을 때 쓰는 값이에요.
-- 다음에 KIND 가 정상으로 받아지면 'KOSPI'/'KOSDAQ' 로 바로 고쳐집니다.
-- Supabase 대시보드 > SQL Editor 에 붙여넣고 실행하세요. (여러 번 실행해도 안전)
-- ─────────────────────────────────────────────────────────────
ALTER TABLE stock_master DROP CONSTRAINT IF EXISTS stock_master_market_check;
ALTER TABLE stock_master
  ADD CONSTRAINT stock_master_market_check CHECK (market IN ('KOSPI', 'KOSDAQ', 'UNKNOWN'));
