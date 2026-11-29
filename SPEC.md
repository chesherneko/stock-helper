# SPEC.md — 국내 단기 매매용 개인 주식 정보 요약 웹 대시보드

## 1. 프로젝트 개요 및 제약 조건

### 1.1 목적 및 대상
- **사용자:** 국내 주식(코스피·코스닥) 단기 매매(데이트레이딩·단기 스윙) 중심의 개인 투자자 (1인 전용).
- **주 사용 환경:** PC(전체화면 2단 분할 및 HTS 옆 반화면 보조창) 및 태블릿(가로/세로).
- **핵심 가치:** 증권 앱의 정보 과부하를 덜어내고, **3초 만에 파악하는 요약 → 클릭 시 원문·상세 확인**의 2단계 정보 전달에 집중.

### 1.2 필수 제약 조건 (AI 에이전트 엄수 사항)
- **구현 금지:** 증권사 계좌/주문 API 연동, 자동매매, 주가 예측 ML 모델, 이메일 회원가입/OAuth, 텔레그램/카카오톡 외부 푸시 알림, 상시 가동 워커 서버를 절대 구현하지 않는다.
- **비용 제약:** 1인 사용량 기준 전 구간 무료 티어(Vercel, Supabase, GitHub Actions, Open DART, 네이버 검색 API, Gemini API)로 동작해야 한다.
- **환각 방지 원칙:** 주가, 등락률, 거래대금, 부채비율, 지지·저항선 가격, 이평선, 볼린저 밴드, 캔들 패턴 등 **모든 수치 계산과 패턴 판별은 TypeScript 코드로 정확히 수행**한다. LLM(Gemini)은 오직 텍스트 요약·분류·쉬운 한글 풀이 생성에만 사용한다.
- **국내 증시 색상 표준:** 상승은 **빨강(`#E53935`)**, 하락은 **파랑(`#1E88E5`)**, 보합은 **회색(`#6B7280`)**을 사용한다. 미국식(상승 초록/하락 빨강) 색상 사용 금지.

---

## 2. 기술 스택

| 영역 | 기술 스택 | 비고 |
| :--- | :--- | :--- |
| **프레임워크** | Next.js (App Router, TypeScript) | 프론트엔드 + 서버 API Route 통합, PWA 지원 |
| **스타일링** | Tailwind CSS | 라이트/다크 고대비 테마, 큰 글씨 모드 토글 |
| **배포** | Vercel | Git 푸시 자동 배포 |
| **DB & 캐시** | Supabase (PostgreSQL) | 관심종목 동기화, 브리핑 저장, 온디맨드 캐싱 |
| **배치 스케줄러** | GitHub Actions (Cron) | 평일 오전 08:15 KST 아침 브리핑 1회 실행 |
| **히트맵 시각화** | Apache ECharts (`echarts`) | 트리맵(Treemap), 섹터 드릴다운 지원 |
| **종목 차트** | TradingView Lightweight Charts | 일봉 캔들, 수평선, 마커, 지표선 렌더링 |
| **AI 요약** | Gemini API (Structured JSON Output) | 뉴스·공시·재무 쉬운 한글 요약 |
| **데이터 소스** | Open DART API, 구글 뉴스 RSS, 네이버 금융·Yahoo Finance 시세, KRX KIND 상장법인목록 | 데이터 수집부는 교체 가능하도록 어댑터 패턴으로 추상화 (네이버 뉴스 검색 API는 결과를 AI에 넣는 것을 약관으로 막아 쓰지 않음) |
| **문의 메일** | Resend | 상단 [문의] 버튼 → 관리자 메일 + Supabase `feedback` 보관 |

---

## 3. UI/UX 레이아웃 및 반응형 명세

### 3.1 브레이크포인트별 화면 구조
- **PC 전체화면 & 태블릿 가로 (`>= 900px`) — 2단 분할 (Master-Detail):**
  - **상단 고정 바:** 아침 1분 브리핑 요약(미 증시 신호등, 원/달러 환율, 핵심 테마 3개) + 종목 검색창 + 새로고침/마지막 갱신 시각 + `[큰 글씨]` `[다크모드]` 토글.
  - **좌측 메인 영역 (폭 55%):** 3개 메인 탭 — `[시장 히트맵]` / `[내 관심종목]` / `[오늘 돈 몰리는 곳(거래대금 상위)]`.
  - **우측 상세 패널 (폭 45%, 고정):** 좌측에서 종목 클릭/검색 시 화면 이동 없이 즉시 갱신. 내부 3개 탭 — `[이슈·뉴스]` / `[재무 체크]` / `[차트 분석]`.
- **PC 반화면(HTS 옆 보조창) & 태블릿 세로 (`< 900px`) — 1단 전환:**
  - 좌측 메인 영역을 100% 폭으로 표시.
  - 히트맵은 개별 타일 대신 **섹터 대표 타일 8~10개**로 자동 축약(클릭 시 해당 섹터 종목 리스트 노출).
  - 종목 클릭 시 상세 내용은 **우측 슬라이드 서랍(Drawer)**으로 오버레이 오픈.

### 3.2 가독성 기준
- 기본 본문 폰트 `16px` (`큰 글씨 모드` 활성화 시 `19px` 이상).
- 모든 클릭/터치 요소(버튼, 탭, 종목 카드) 최소 높이 `48px` 확보.
- 상태 배지는 색상만 쓰지 않고 **아이콘 + 텍스트 + 테두리**를 함께 표시 (`🟢 호재`, `🔴 악재주의`, `🟡 단순수급`).

---

## 4. 핵심 기능 상세 명세

### 기능 1. 4자리 PIN 기반 무로그인 기기 동기화
- 최초 접속 시 4자리 숫자 PIN 입력(또는 생성) 후 브라우저 `localStorage`에 저장.
- 서버 API 호출 시 PIN의 SHA-256 해시값을 헤더(`x-user-pin-hash`)로 전달해 Supabase의 `watchlists` 테이블과 동기화.
- 관심종목 5~15개 등록·삭제·순서 변경 가능.

### 기능 2. 아침 1분 장전 브리핑 (배치 자동화)
- **실행:** GitHub Actions Cron으로 평일 `08:15 KST` (`23:15 UTC` 전일) 자동 실행.
- **수집 항목:** 미 증시 주요 지수(다우, S&P500, 나스닥, 필라델피아 반도체), 원/달러 환율, 간밤 주요 글로벌·국내 증시 속보.
- **처리:** Gemini API로 아래 JSON 생성 후 Supabase `morning_briefings` 테이블에 저장.
  - `mood_level`: `"POSITIVE" | "NEUTRAL" | "CAUTION"`
  - `mood_one_line`: 시장 온도 1줄 요약
  - `fx_summary`: 환율 핵심 수치 및 한 줄 해석
  - `hot_themes`: 오늘 주목할 핵심 테마 3개 배열
  - `detail_bullets`: 클릭 시 펼칠 상세 요약 3~5줄
- **UI:** 상단 고정 바에 요약 표시, 바 클릭 시 상세 모달/아코디언 펼침.

### 기능 3. 한국형 시장 히트맵 (트리맵)
- **대상:** 당일 코스피·코스닥 주요 상위 60~100종목.
- **컨트롤:**
  - 면적 기준 토글: **`거래대금 기준`(기본값)** vs `시가총액 기준`.
  - 시장 필터: `전체` / `코스피` / `코스닥`.
- **색상 스케일:** 국내 표준 발산형(진한 파랑 → 회색 → 진한 빨강). 코스피 `±5%`, 코스닥 `±10%`를 색상 포화 기준으로 적용.
- **섹터 분류:** `stock_master.custom_sector` 기준 한국형 테마 섹터(`반도체`, `2차전지`, `바이오`, `방산·조선`, `전력·로봇`, `자동차`, `금융·지주`, `엔터·플랫폼`, `IT·통신`, `철강·화학·소재`, `건설·기계`, `유통·소비재`, `기타`)로 그룹화. KIND 업종으로 자동 분류하고 대표 종목은 `supabase/seed_sectors.sql`로 고정 (Phase 5).
- **인터랙션:** 타일 호버 시 등락률·거래대금 툴팁, **타일 클릭 시 우측 상세 패널에 해당 종목 즉시 로드**.
- **캐싱:** 장중 `1~3분` TTL 캐싱 + 수동 새로고침 지원.

### 기능 4. 종목 변동 원인 요약 ("이 종목 왜 움직여?" — `[이슈·뉴스]` 탭)
- **캐싱 정책:** Supabase `stock_issue_cache`에서 `5~10분` 이내 분석 결과가 있으면 즉시 반환. 만료되었거나 `force=true` 요청 시에만 외부 API 및 LLM 재호출.
- **데이터 수집:** 최근 24시간 구글 뉴스 RSS 검색 결과(상위 8~10건) + 최근 7일 Open DART 공시 목록(`list.json`).
- **AI 출력 JSON 규격:**
  - `sentiment_badge`: `"POSITIVE" | "DANGER" | "NEUTRAL"`
  - `one_line_summary`: 40자 이내 핵심 변동 원인
  - `three_line_reasons`: 3줄 상세 원인 배열
  - `dart_alerts`: 최근 주요 공시별 `{ raw_title, easy_explanation, risk_level }`
  - `news_links`: 원문 기사 제목·언론사·시각·링크 3~5건.

### 기능 5. Open DART 3초 재무 신호등 & 상세 재무제표 (`[재무 체크]` 탭)
- **매핑:** Open DART `corpCode.xml` 파싱 → `stock_master`의 6자리 `stock_code` ↔ 8자리 `corp_code` 매핑(주 1회 갱신).
- **캐싱 정책:** Supabase `financial_cache`에 **7~30일 장기 캐싱**.
- **필수 방어 로직:**
  1. `fnlttSinglAcnt.json`(요약) 및 `fnlttSinglAcntAll.json`(상세) 조회 시 **연결(`CFS`) 우선 조회 → 응답 없음 시 개별(`OFS`) 자동 폴백**.
  2. 계정명 차이(`매출액` vs `영업수익` vs `수익`)를 표준 XBRL `account_id` + 키워드 매핑 테이블로 정규화.
- **규칙 기반 신호등 계산 (코드 구현):**
  - `RED` (`🔴 상폐·자금난 주의`): 3년 연속 영업적자, 자본잠식 징후, 또는 부채비율 300% 초과 및 영업적자.
  - `YELLOW` (`🟡 실적 부진`): 최근 분기/연간 영업적자 전환 또는 매출 급감.
  - `GREEN` (`🟢 재무 안정`): 영업이익 흑자 유지 및 안정적 부채·유동성.
- **UI 2단계:**
  - 기본 노출: 종합 신호등 배지 + 4대 핵심 카드(매출·영업이익 추세, 부채비율, 현금성 자산, 적자 여부) + Gemini 2줄 쉬운 해설.
  - 펼쳐보기: 최근 3개년 연간 + 최근 4개 분기 손익계산서·재무상태표 표 + DART 공식 보고서 원문 링크.

### 기능 6. 드롭다운 자동 차트 분석 (`[차트 분석]` 탭)
- **데이터 기준:** 최근 6개월(약 120~180거래일) 일봉 OHLCV 데이터.
- **차트 라이브러리:** TradingView Lightweight Charts (양봉 빨강 / 음봉 파랑).
- **드롭다운 프리셋 (단일 선택 + `[초기화]` 버튼):**
  1. `이동평균선 & 정배열` *(기본값)*: 5·20·60·120일선 + 최근 골든/데드크로스 마커.
  2. `수평 지지·저항 & 매물대`: 좌우 5봉 피벗 고점/저점 추출 → `±1.5~2%` 이내 2회 이상 밀집 가격대 클러스터링(주요 수평선 4~5개) + 15~20구간 거래량 매물대.
  3. `볼린저 밴드 (변동성)`: 20일 이동평균 ± 2표준편차 밴드 및 상·하단 돌파 마커.
  4. `핵심 캔들 패턴`: 비율 규칙으로 망치형(Hammer), 장대양봉, 상승/하락 장악형(Engulfing) 감지 후 마커 표시.
- **상단 1줄 자동 해설 (코드 생성):** 현재가와 선택 프리셋 기준 핵심 상태를 1줄 요약으로 표시.

---

## 5. 데이터베이스 스키마 (Supabase PostgreSQL)

```sql
CREATE TABLE stock_master (
  stock_code VARCHAR(6) PRIMARY KEY,
  corp_code VARCHAR(8),
  stock_name VARCHAR(100) NOT NULL,
  market VARCHAR(10) NOT NULL,          -- 'KOSPI' | 'KOSDAQ'
  custom_sector VARCHAR(50) DEFAULT '기타',
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE watchlists (
  id BIGSERIAL PRIMARY KEY,
  pin_hash VARCHAR(64) NOT NULL,
  stock_code VARCHAR(6) NOT NULL REFERENCES stock_master(stock_code),
  sort_order INT DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(pin_hash, stock_code)
);

CREATE TABLE morning_briefings (
  briefing_date DATE PRIMARY KEY,
  payload JSONB NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE stock_issue_cache (
  stock_code VARCHAR(6) PRIMARY KEY,
  payload JSONB NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE financial_cache (
  stock_code VARCHAR(6) PRIMARY KEY,
  fs_div VARCHAR(3) NOT NULL,           -- 'CFS' | 'OFS'
  signal_level VARCHAR(10) NOT NULL,    -- 'GREEN' | 'YELLOW' | 'RED'
  payload JSONB NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE heatmap_cache (
  cache_key VARCHAR(20) PRIMARY KEY,    -- 'ALL' | 'KOSPI' | 'KOSDAQ'
  payload JSONB NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
```

---

## 6. Next.js API 엔드포인트 명세

| 메서드 & 경로 | 설명 | 캐시 정책 |
| :--- | :--- | :--- |
| `GET /api/briefing/today` | 최신 아침 1분 브리핑 조회 | DB 1일 1회 갱신 |
| `GET /api/heatmap?market=ALL` | 거래대금·시총 상위 100종목 히트맵 데이터 | 1~3분 캐시 |
| `GET /api/stocks/search?q=키워드` | 종목명/종목코드 자동완성 검색 | `stock_master` 조회 |
| `GET/POST/DELETE /api/watchlist` | 헤더 `x-user-pin-hash` 기반 관심종목 CRUD | 실시간 DB |
| `GET /api/stocks/quotes?codes=…` | 관심종목·상세 헤더 현재가 (최대 15개, Phase 5) | 히트맵 스냅샷 → 개별 시세 90초 |
| `GET /api/stocks/[code]/issue?force=false` | 구글 뉴스 RSS + DART 공시 + Gemini 요약 (`force=true`는 PIN 헤더 필요) | 5~10분 캐시 |
| `GET /api/stocks/[code]/financials` | Open DART 재무제표 + 3초 신호등 + AI 2줄 해설 (`force=true`는 PIN 헤더 필요) | 7~30일 캐시 |
| `GET /api/stocks/[code]/chart?preset=ma` | 최근 6개월 일봉 OHLCV + 선택 프리셋 계산 결과 | 5분 캐시 |
| `GET /api/stocks/[code]/chart/ai` | 차트 AI 쉬운 해설 3줄 (PIN 헤더 필요) | 30분 |
| `GET /api/news/read?url=` · `GET /api/news/summary?url=` | 기사 읽기 모드 · 기사 1건 AI 요약 (요약은 PIN 헤더 필요) | 저장 안 함 |
| `POST /api/feedback` | [문의] 글 → Resend 메일 + `feedback` 테이블 | IP당 10분 5회 |
| `GET /api/health/keys` | 키 설정 확인 (헤더 `x-admin-secret` = `ADMIN_HEALTH_SECRET` 일 때만, 아니면 404) | 1분 |

> 종목코드는 `/^[0-9A-Z]{6}$/`(대문자 정규화) — 영문이 섞인 신규 코드(예: `0004V0`) 포함. Gemini 를 부르는 요청은 IP·라우트별 10분 30회로 제한 (Phase 5).

---

## 7. 권장 폴더 구조

```text
src/
├── app/
│   ├── layout.tsx
│   ├── page.tsx
│   └── api/
│       ├── briefing/today/route.ts
│       ├── heatmap/route.ts
│       ├── watchlist/route.ts
│       └── stocks/
│           ├── search/route.ts
│           └── [code]/
│               ├── issue/route.ts
│               ├── financials/route.ts
│               └── chart/route.ts
├── components/
│   ├── layout/        # TopBriefingBar, ResponsiveShell, PinModal
│   ├── main/          # MarketHeatmap, WatchlistView, LeadingStocksView
│   └── detail/        # DetailPanel, DetailDrawer, IssueTab, FinancialTab, ChartTab
├── lib/
│   ├── supabase/      # server.ts, client.ts
│   ├── adapters/      # marketData.ts, opendart.ts, googleNews.ts, krxKind.ts, gemini.ts
│   └── analysis/      # financialSignal.ts, chartIndicators.ts, supportResistance.ts, candlePatterns.ts
├── types/             # 도메인 공용 TypeScript 타입
supabase/
└── migrations/
    └── 001_init.sql
scripts/
├── seed-stock-master.ts
└── generate-morning-briefing.ts
```

---

## 8. 환경 변수 (`.env.local`)

```env
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=

OPENDART_API_KEY=
GEMINI_API_KEY=
# 선택: GEMINI_API_KEY_2 ~ _5, GEMINI_MODEL, GEMINI_FALLBACK_MODEL

RESEND_API_KEY=
FEEDBACK_TO_EMAIL=

ADMIN_HEALTH_SECRET=
```

뉴스는 구글 뉴스 RSS 라 키가 필요 없습니다. 전체 목록과 설명은 `.env.example` 을 보세요.

---

## 9. 단계별 개발 계획 (Phase 1 ~ 4)

- **Phase 1:** 프로젝트 초기 세팅, DB 마이그레이션 및 샘플 시드, 반응형 레이아웃(2단/1단 서랍), 큰 글씨·다크모드 토글, 4자리 PIN 동기화 및 관심종목 검색·CRUD.
- **Phase 2:** Open DART `corpCode` 매핑 + `[이슈·뉴스]`(구글 뉴스 RSS + DART 공시 + Gemini 요약 + 5~10분 캐시) + `[재무 체크]`(CFS→OFS 폴백 + 신호등 규칙 엔진 + 7~30일 캐시).
- **Phase 3:** `[시장 히트맵]`(ECharts 트리맵, 거래대금/시총 토글, 900px 미만 섹터 축약) + `[차트 분석]`(TradingView Lightweight Charts + 4종 드롭다운 프리셋 + 1줄 자동 해설).
- **Phase 4:** GitHub Actions 평일 08:15 아침 브리핑 배치 파이프라인 + PWA(`manifest.json`) 설정 + Vercel 배포 검증.
- **Phase 5~7:** `SPEC_EXTENSION.md` 참고 (현재가, 섹터 정리, 최소 보안, 영문 종목코드 → 기준선·주봉 → 수급·CI).