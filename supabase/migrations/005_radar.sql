-- ─────────────────────────────────────────────────────────────
-- 005_radar.sql — [공시·테마 레이더] 4번째 메인 탭 (SPEC_RADAR 2장)
-- Supabase 대시보드 > SQL Editor 에 붙여넣고 실행하세요. (여러 번 실행해도 안전)
--
-- SPEC 대비 추가한 것 (Vercel 서버 메모리에 기대지 않고 IP 차단 방어를 DB 에 남기기 위함)
--  · dart_radar_scans.done_rcept_nos : 본문까지 확인을 끝낸 접수번호 (같은 공시 원문을 두 번 받지 않음)
--  · dart_radar_scans.listed_complete : 그날 목록(list.json)을 끝까지 훑었는지
--  · high_growth_stocks.market_cap : [시가총액순] 정렬용 (배치 시점 값)
--  · radar_meta : 키워드 뉴스 15분 쿨다운·동시 갱신 락, Open DART 회로 차단(차단 신호 뒤 쉬는 시간) 기록
-- ─────────────────────────────────────────────────────────────

-- 1. DART 일자별 증분 스캔 커서 및 락 관리
CREATE TABLE IF NOT EXISTS dart_radar_scans (
  target_date     TEXT PRIMARY KEY,          -- 'YYYYMMDD' (KST)
  last_rcept_no   TEXT,                      -- 지금까지 목록을 훑은 가장 최신 접수번호
  pending_queue   JSONB NOT NULL DEFAULT '[]'::jsonb, -- 본문 확인 대기 중인 후보 (시간 예산 초과 시 이어받기)
  done_rcept_nos  JSONB NOT NULL DEFAULT '[]'::jsonb, -- 본문 확인을 마친 후보 접수번호
  listed_complete BOOLEAN NOT NULL DEFAULT FALSE,
  scanned_count   INTEGER NOT NULL DEFAULT 0,
  matched_count   INTEGER NOT NULL DEFAULT 0,
  scanning_until  TIMESTAMPTZ,               -- 동시 요청 방지 분산 락
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE dart_radar_scans ADD COLUMN IF NOT EXISTS done_rcept_nos JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE dart_radar_scans ADD COLUMN IF NOT EXISTS listed_complete BOOLEAN NOT NULL DEFAULT FALSE;

-- 2. 필터링을 통과한 DART 핵심 공시 저장소 (7일 보관)
CREATE TABLE IF NOT EXISTS dart_radar_items (
  rcept_no        TEXT PRIMARY KEY,
  target_date     TEXT NOT NULL,             -- 'YYYYMMDD'
  rcept_dt        TEXT NOT NULL,
  corp_code       TEXT NOT NULL,
  stock_code      TEXT NOT NULL,
  stock_name      TEXT NOT NULL,
  corp_cls        TEXT NOT NULL,             -- 'Y'(코스피) | 'K'(코스닥)
  report_nm       TEXT NOT NULL,
  tags            TEXT[] NOT NULL DEFAULT '{}',
  extracted_meta  JSONB NOT NULL DEFAULT '{}'::jsonb,
  ai_summary      TEXT,
  ai_impact       TEXT CHECK (ai_impact IS NULL OR ai_impact IN ('POSITIVE', 'CAUTION', 'NEUTRAL')),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_dart_radar_items_date ON dart_radar_items (target_date, rcept_no DESC);

-- 3. 키워드 뉴스 레이더 캐시 (48시간 보관)
CREATE TABLE IF NOT EXISTS keyword_news_items (
  id              TEXT PRIMARY KEY,          -- URL SHA-256 앞 24자
  keyword_tag     TEXT NOT NULL CHECK (keyword_tag IN ('LEE_JM', 'TRUMP', 'JENSEN_HUANG', 'GLOBAL_DEAL')),
  title           TEXT NOT NULL,
  link            TEXT NOT NULL,
  publisher       TEXT,
  published_at    TIMESTAMPTZ NOT NULL,
  cluster_count   INTEGER NOT NULL DEFAULT 1,
  matched_stocks  JSONB NOT NULL DEFAULT '[]'::jsonb, -- [{ stock_code, stock_name, market, custom_sector }]
  ai_summary      TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_keyword_news_published ON keyword_news_items (published_at DESC);

-- 4. 3년 연속 영업이익 +25% 고성장주 스크리닝 결과 (월간·실적 시즌 배치 갱신)
CREATE TABLE IF NOT EXISTS high_growth_stocks (
  stock_code      TEXT PRIMARY KEY,
  stock_name      TEXT NOT NULL,
  market          TEXT NOT NULL,
  custom_sector   TEXT NOT NULL DEFAULT '기타',
  base_year       INTEGER NOT NULL,          -- 기준 최근 사업연도 (예: 2025)
  fs_div          TEXT NOT NULL CHECK (fs_div IN ('CFS', 'OFS')),
  op_profits      JSONB NOT NULL,            -- [{ year: 2022, amount: ... }, ..., { year: 2025, amount: ... }]
  growth_rates    JSONB NOT NULL,            -- [y1Pct, y2Pct, y3Pct]
  cagr_pct        NUMERIC(8, 2) NOT NULL,
  market_cap      BIGINT,                    -- 배치 시점 시가총액 (원)
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE high_growth_stocks ADD COLUMN IF NOT EXISTS market_cap BIGINT;

-- 5. 레이더 공용 상태 (뉴스 쿨다운·락, DART 회로 차단 시각)
CREATE TABLE IF NOT EXISTS radar_meta (
  key           TEXT PRIMARY KEY,            -- 'news' | 'dart_breaker'
  value         JSONB NOT NULL DEFAULT '{}'::jsonb,
  locked_until  TIMESTAMPTZ,
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- RLS 활성화 (서버 service_role 전용 접근, 브라우저 anon 키에는 정책을 주지 않음)
ALTER TABLE dart_radar_scans   ENABLE ROW LEVEL SECURITY;
ALTER TABLE dart_radar_items   ENABLE ROW LEVEL SECURITY;
ALTER TABLE keyword_news_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE high_growth_stocks ENABLE ROW LEVEL SECURITY;
ALTER TABLE radar_meta         ENABLE ROW LEVEL SECURITY;
