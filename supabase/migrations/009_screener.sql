-- ─────────────────────────────────────────────────────────────
-- 009_screener.sql — [오늘의 후보] 종목 감별기
-- Supabase 대시보드 > SQL Editor 에 붙여넣고 실행하세요. (여러 번 실행해도 안전)
--
--  · stock_daily_quotes : 거래일별 전 종목 마감 시세 (테마 종목 목록 응답 + 거래 상위 목록, 60일 보관)
--  · theme_daily_stats  : 거래일별 테마 성적 (순환매 추적 원자료, 120일 보관)
--  · theme_flow_daily   : 거래일별 테마 단계 판정 (유입·확산·피로·이탈, 120일 보관)
--  · stock_fundamentals : 전 종목 연간 영업이익 (월간 고성장주 배치가 함께 채움)
--  · screener_runs      : 그날 감별 결과 한 줄 (화면은 이 표만 읽음)
--  · screener_picks     : 뽑힌 종목 사후 검증 로그 (정규장 일봉 기준 수익률, 영구 보관)
-- 기존 테이블은 건드리지 않습니다.
-- ─────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS stock_daily_quotes (
  trade_date     DATE    NOT NULL,
  stock_code     TEXT    NOT NULL,
  stock_name     TEXT    NOT NULL,
  market         TEXT    NOT NULL,            -- 'KOSPI' | 'KOSDAQ'
  close          NUMERIC NOT NULL,
  change_pct     NUMERIC NOT NULL,
  volume         BIGINT  NOT NULL DEFAULT 0,
  trading_value  BIGINT  NOT NULL DEFAULT 0,  -- 원
  market_cap     BIGINT  NOT NULL DEFAULT 0,  -- 원
  trade_stopped  BOOLEAN NOT NULL DEFAULT FALSE,
  PRIMARY KEY (trade_date, stock_code)
);
CREATE INDEX IF NOT EXISTS stock_daily_quotes_code_idx ON stock_daily_quotes (stock_code, trade_date DESC);

CREATE TABLE IF NOT EXISTS theme_daily_stats (
  trade_date         DATE    NOT NULL,
  theme_no           TEXT    NOT NULL,
  theme_name         TEXT    NOT NULL,
  member_count       INTEGER NOT NULL,
  rise_count         INTEGER NOT NULL,
  fall_count         INTEGER NOT NULL,
  rise_ratio         NUMERIC NOT NULL,         -- 0~1
  median_change_pct  NUMERIC NOT NULL,
  avg_change_pct     NUMERIC NOT NULL,
  trading_value      BIGINT  NOT NULL,         -- 원 (소속 종목 합)
  strong_count       INTEGER NOT NULL,         -- +5% 이상 종목 수
  tv_ratio           NUMERIC,                  -- 거래대금 ÷ 직전 10거래일 평균 (기록 없으면 NULL)
  score              NUMERIC,                  -- 0~100 (종목 수 5개 미만이면 NULL)
  rank               INTEGER,
  leader_codes       TEXT[]  NOT NULL DEFAULT '{}',
  PRIMARY KEY (trade_date, theme_no)
);

CREATE TABLE IF NOT EXISTS theme_flow_daily (
  trade_date      DATE    NOT NULL,
  theme_no        TEXT    NOT NULL,
  theme_name      TEXT    NOT NULL,
  stage           TEXT    NOT NULL CHECK (stage IN ('INFLOW', 'SPREAD', 'FATIGUE', 'EXIT', 'NONE', 'WARMUP')),
  streak_days     INTEGER NOT NULL DEFAULT 0,
  top_days_5d     INTEGER NOT NULL DEFAULT 0,
  cum_change_5d   NUMERIC,
  tv_ratio        NUMERIC,
  score           NUMERIC,
  rank            INTEGER,
  PRIMARY KEY (trade_date, theme_no)
);

CREATE TABLE IF NOT EXISTS stock_fundamentals (
  stock_code     TEXT PRIMARY KEY,
  base_year      INTEGER NOT NULL,
  fs_div         TEXT    NOT NULL CHECK (fs_div IN ('CFS', 'OFS')),
  op_profits     JSONB   NOT NULL,             -- [{ year, amount }] 오래된 해 → 최근 해
  op_growth_pct  NUMERIC,                      -- 최근 1년 영업이익 증가율 (적자 낀 해면 NULL)
  loss_latest    BOOLEAN NOT NULL,             -- 최근 사업연도 영업이익 ≤ 0
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS screener_runs (
  trade_date    DATE PRIMARY KEY,
  payload       JSONB NOT NULL,                -- ScreenerRun (신호등·테마 흐름·후보 카드·단계별 수·AI 문장)
  ai_generated  BOOLEAN NOT NULL DEFAULT FALSE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS screener_picks (
  trade_date        DATE    NOT NULL,          -- 선정 거래일
  stock_code        TEXT    NOT NULL,
  stock_name        TEXT    NOT NULL,
  market            TEXT    NOT NULL,
  rank              INTEGER NOT NULL,
  slot              TEXT    NOT NULL CHECK (slot IN ('MAIN', 'LAGGARD')),
  primary_theme_no  TEXT,
  theme_stage       TEXT,
  theme_ready       BOOLEAN NOT NULL DEFAULT TRUE,  -- 테마 기록이 5거래일 이상 쌓인 뒤의 판정인지
  score             NUMERIC NOT NULL,
  score_parts       JSONB   NOT NULL,
  market_light      TEXT    NOT NULL,
  entry_close       NUMERIC NOT NULL,          -- 선정일 정규장 종가
  next_open         NUMERIC,                   -- 다음 거래일 정규장 시가
  close_3d          NUMERIC,
  close_5d          NUMERIC,
  ret_3d            NUMERIC,                   -- 선정일 종가 → 3거래일 뒤 종가 (%)
  ret_5d            NUMERIC,
  ret_open_3d       NUMERIC,                   -- 다음 날 시가 → 3거래일 뒤 종가 (%)
  ret_open_5d       NUMERIC,
  bench_ret_3d      NUMERIC,                   -- 같은 기간 소속 시장 지수 수익률 (%)
  bench_ret_5d      NUMERIC,
  filled_3d_at      TIMESTAMPTZ,
  filled_5d_at      TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (trade_date, stock_code)
);

-- RLS 활성화 (서버 service_role 전용 접근, 브라우저 anon 키에는 정책을 주지 않음)
ALTER TABLE stock_daily_quotes ENABLE ROW LEVEL SECURITY;
ALTER TABLE theme_daily_stats  ENABLE ROW LEVEL SECURITY;
ALTER TABLE theme_flow_daily   ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_fundamentals ENABLE ROW LEVEL SECURITY;
ALTER TABLE screener_runs      ENABLE ROW LEVEL SECURITY;
ALTER TABLE screener_picks     ENABLE ROW LEVEL SECURITY;
