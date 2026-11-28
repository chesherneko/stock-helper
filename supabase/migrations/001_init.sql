-- ─────────────────────────────────────────────────────────────
-- 001_init.sql — 주식 도우미 초기 스키마 (SPEC.md 5장)
-- Supabase 대시보드 > SQL Editor 에 붙여넣고 실행하세요.
-- ─────────────────────────────────────────────────────────────

-- 1) 종목 마스터
CREATE TABLE IF NOT EXISTS stock_master (
  stock_code    VARCHAR(6)  PRIMARY KEY,
  corp_code     VARCHAR(8),
  stock_name    VARCHAR(100) NOT NULL,
  market        VARCHAR(10)  NOT NULL CHECK (market IN ('KOSPI', 'KOSDAQ')),
  custom_sector VARCHAR(50)  DEFAULT '기타',
  updated_at    TIMESTAMPTZ  DEFAULT NOW()
);

-- 종목명 부분 일치 검색 가속 (ILIKE '%키워드%')
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX IF NOT EXISTS idx_stock_master_name_trgm
  ON stock_master USING gin (stock_name gin_trgm_ops);

-- 2) PIN 기반 관심종목
CREATE TABLE IF NOT EXISTS watchlists (
  id          BIGSERIAL   PRIMARY KEY,
  pin_hash    VARCHAR(64) NOT NULL,
  stock_code  VARCHAR(6)  NOT NULL REFERENCES stock_master(stock_code),
  sort_order  INT         DEFAULT 0,
  created_at  TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (pin_hash, stock_code)
);
CREATE INDEX IF NOT EXISTS idx_watchlists_pin ON watchlists (pin_hash, sort_order);

-- 3) 아침 브리핑 (Phase 4)
CREATE TABLE IF NOT EXISTS morning_briefings (
  briefing_date DATE        PRIMARY KEY,
  payload       JSONB       NOT NULL,
  created_at    TIMESTAMPTZ DEFAULT NOW()
);

-- 4) 이슈·뉴스 캐시 (Phase 2)
CREATE TABLE IF NOT EXISTS stock_issue_cache (
  stock_code VARCHAR(6)  PRIMARY KEY,
  payload    JSONB       NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 5) 재무 캐시 (Phase 2)
CREATE TABLE IF NOT EXISTS financial_cache (
  stock_code   VARCHAR(6)  PRIMARY KEY,
  fs_div       VARCHAR(3)  NOT NULL CHECK (fs_div IN ('CFS', 'OFS')),
  signal_level VARCHAR(10) NOT NULL CHECK (signal_level IN ('GREEN', 'YELLOW', 'RED')),
  payload      JSONB       NOT NULL,
  expires_at   TIMESTAMPTZ NOT NULL,
  updated_at   TIMESTAMPTZ DEFAULT NOW()
);

-- 6) 히트맵 캐시 (Phase 3)
CREATE TABLE IF NOT EXISTS heatmap_cache (
  cache_key  VARCHAR(20) PRIMARY KEY CHECK (cache_key IN ('ALL', 'KOSPI', 'KOSDAQ')),
  payload    JSONB       NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- ─────────────────────────────────────────────────────────────
-- 보안: Row Level Security
-- 모든 읽기/쓰기는 Next.js 서버(API Route)가 service_role 키로 수행합니다.
-- 브라우저의 anon 키로는 stock_master 읽기만 허용하고,
-- 관심종목(watchlists)·캐시 테이블은 직접 접근을 막습니다.
-- ─────────────────────────────────────────────────────────────
ALTER TABLE stock_master      ENABLE ROW LEVEL SECURITY;
ALTER TABLE watchlists        ENABLE ROW LEVEL SECURITY;
ALTER TABLE morning_briefings ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_issue_cache ENABLE ROW LEVEL SECURITY;
ALTER TABLE financial_cache   ENABLE ROW LEVEL SECURITY;
ALTER TABLE heatmap_cache     ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "stock_master_public_read" ON stock_master;
CREATE POLICY "stock_master_public_read" ON stock_master
  FOR SELECT TO anon, authenticated USING (true);
