# SPEC_STOCK_INFO.md — 토스증권 스타일 `[종목 정보]` 탭 개편 작업지시서

이 문서는 `chesherneko/stock-helper`의 기존 `[재무 체크]` 탭(`FinancialTab`)을 토스증권 스타일의 **`[종목 정보]`** 탭으로 확장하기 위한 작업지시서입니다.
단기 매매 판단에 필요한 핵심 정보만 **6개 요약 카드 + 경량 시각화**로 압축하되, 기존 아키텍처(`route.ts → lib/services/* → lib/adapters/* + lib/analysis/* + lib/repo/*`)와 무료 티어 원칙을 그대로 유지합니다.

---

## 0. 핵심 원칙 (AI 에이전트 엄수 사항)

* **기존 3탭 구조 유지:** 우측 상세 패널(`DetailPanel` / `DetailDrawer`)의 탭은 `[이슈·뉴스]` / **`[종목 정보]`**(기존 `[재무 체크]` 승격) / `[차트 분석]` 3개를 유지한다.
* **신규 차트 라이브러리 설치 금지:** 6개 섹션의 모든 시각화(52주 위치 바, 5일 수급 막대, 실적 콤보 차트, 자산·부채 누적 막대, 배당 미니 막대, 등락률 비교 막대, 투자의견·목표가 범위 바)는 **순수 Tailwind CSS + 경량 React SVG**로 구현한다. (다크모드·큰 글씨 모드 0ms 즉시 대응)
* **수치·판정 코드 전용 원칙:** 등락률, 52주 위치 %, 영업이익률, YoY/QoQ 증감률, 수급 연속 일수, 목표가 괴리율, 재무 신호등 등 모든 계산은 TypeScript 순수 함수로만 처리한다. Gemini는 기존 `financials` 호출 1회에 `company_intro` 문장 생성만 합승시키며, `numbersAreGrounded` 검증을 그대로 유지한다.
* **무데이터 자동 축소 (필수 UX):** 코스닥 중소형주 등 배당이나 애널리스트 리포트가 없는 종목은 빈 그래프 박스 대신 **높이 48px짜리 1줄 안내 카드**로 자동 축소해 스크롤 피로를 없앤다.
* **부분 실패 격리:** 외부 데이터 중 특정 블록(예: 애널리스트 또는 배당)이 실패해도 API는 500을 반환하지 않고, 해당 블록만 `null` + `notices[]` 안내로 내려 나머지 카드는 정상 표시한다.
* **국내 증시 색상 표준:** 상승·순매수·흑자 강조 빨강(`#E53935`), 하락·순매도·적자 파랑(`#1E88E5`), 보합·중립 회색(`#6B7280`).
* **기존 캐시·데모 모드 호환:** 모든 API Route는 `dynamic = "force-dynamic"`, `Cache-Control: no-store`를 유지하며, Supabase 미설정 데모 모드(`memoryStore.ts`)에서도 크래시 없이 동작해야 한다.

---

## 1. 화면 구조 및 6개 섹션 상세 명세

### 1.1 탭 상단 공통 구성
* **상세 헤더 시세 연동:** `overview` 응답에서 받은 `현재가`와 `등락률`을 `DetailPanel` / `DetailDrawer` 상단 종목명 옆에 함께 표시한다.
* **상단 퀵 점프 바 (`QuickJumpBar`):** 탭 최상단에 6개 칩(`주요정보`, `실적`, `재무`, `배당`, `업계비교`, `애널리스트`)을 가로 스크롤/고정 배치해 클릭 시 해당 섹션으로 부드럽게 스크롤(`scrollIntoView`)한다.
* **카드 통일 패턴:** 모든 섹션 카드는 `[제목 + 1줄 핵심 판정]` → `[핵심 시각화 1개]` → (필요 시) `[자세히 보기 펼침]` 구조로 통일한다.

### 1.2 섹션별 축약 정보 & 시각화 스펙

#### ① 주요 정보 (`KeyInfoCard`)
* **기업 2줄 소개:** *"이 회사가 뭘 팔아 돈 버는지"* 쉬운 한글 2줄 요약 (14일 캐시).
* **핵심 4칸 그리드:** `시가총액` · `당일 거래대금` · `PER` · `PBR` (적자 또는 결측 시 `적자` / `—` 표기).
* **시각화 A — 52주 가격 위치 바:**
  * 좌측 `52주 최저가`, 우측 `52주 최고가`를 두고 수평 막대 위에 현재가 핀을 배치.
  * 현재 위치 백분율과 고점 대비 하락률(예: `고점 대비 -12.4%`) 표시.
* **시각화 B — 최근 5거래일 외국인·기관 수급 미니 막대:**
  * 5일 치 일별 외국인·기관 순매수(빨강) / 순매도(파랑) 미니 막대 + 1줄 코드 요약 (예: `외국인 4일 연속 순매수 · 기관 순매도 전환`).
* **펼쳐보기:** 상장주식수, 외국인 소진율(%), 52주 최고·최저가 기록일.

#### ② 실적 (`PerformanceCard`)
* **상단 1줄 요약 (코드 생성):** 최근 분기·연간 기준 매출 증감과 영업이익 흑자/적자 전환 여부 1줄 판정.
* **기간 토글:** 카드 우측 상단 `[분기]`(기본값, 최근 4분기) / `[연간]`(최근 3개년) 세그먼트 전환.
* **시각화 — 매출·영업이익·영업이익률 경량 SVG 콤보 차트:**
  * 막대: 매출액(연한 중립색), 영업이익(흑자 `#E53935`, 적자 시 0 기준선 아래로 `#1E88E5`).
  * 꺾은선: 영업이익률(%) 오버레이 + 점 호버/터치 시 정확한 금액(억원)과 이익률 툴팁 표시.
* **펼쳐보기:** 분기·연간 손익계산서 숫자 표 (매출액, 영업이익, 당기순이익, 영업이익률, 전년 동기/직전 기 대비 증감률).

#### ③ 재무 (`FinanceCard`)
* **기존 `FinancialTab` 핵심 자산 유지:**
  * **3초 재무 신호등 (`GREEN` / `YELLOW` / `RED`)** + 판정 이유 배지 + 연결(`CFS`)/개별(`OFS`) 기준 표시 + Gemini 2줄 쉬운 해설(실패 시 규칙 문장, `useAutoRetry` 유지).
* **핵심 3칸 그리드:** `부채비율` · `자본총계` · `현금성자산` (금융업 부채비율 예외 판별 유지).
* **시각화 — 자산 = 자본 + 부채 100% 수평 누적 막대:**
  * 전체 자산 대비 자본(%)과 부채(%) 비율을 한 줄 수평 바에 대비시켜 재무 압박 정도를 직관화 (자본잠식 시 경고 강조).
* **펼쳐보기:** 기존 연간·분기 재무상태표 비교 표 + 최신 정기보고서 Open DART 원문 바로가기 버튼.

#### ④ 배당 (`DividendCard`)
* **핵심 3칸:** `최근 배당수익률(%)` · `주당배당금(원)` · `배당 기준월`.
* **시각화 — 최근 3개년 주당배당금 미니 막대 3개:**
  * 연도별 주당배당금 막대 높이와 금액 표시 + 추세 배지(`배당 증가` / `유지` / `축소`).
* **펼쳐보기:** 최근 3개년 주당배당금, 시가배당률(%), 배당성향(%) 표.
* **무데이터 자동 축소:** 최근 3개년 배당 이력이 모두 없거나 0원이면 차트 없이 높이 48px 1줄 안내 카드(`최근 3년 배당 이력이 없는 종목입니다.`)만 표시.

#### ⑤ 동종 업계 비교 (`PeerCompareCard`)
* **상단 1줄 비교 배지:** `현재 PER 14.2배 · 동일업종 평균 18.5배` (적자/데이터 없음 시 안전 표기).
* **비교 대상:** 현재 종목(연한 강조 배경) + 동일업종 대표 4개사 = 총 5개사.
* **시각화 — 당일 등락률 가로 비교 막대 + 4컬럼 미니 표:**
  * 컬럼: `종목명` | `당일 등락률(0 기준 좌/우 가로 막대)` | `시가총액` | `PER`.
  * 45% 좁은 패널과 큰 글씨 모드에서도 가로 스크롤 없이 읽기 좋게 4컬럼으로 엄격히 제한.
* **핵심 인터랙션:** 경쟁사 행 클릭 시 화면 이동 없이 `AppProvider`의 종목 선택 상태를 갱신해 **우측 상세 패널이 해당 경쟁사로 즉시 전환**된다.
* **폴백:** 네이버 동일업종 데이터 파싱 실패 시, `stock_master`에서 같은 `custom_sector` 소속 종목 최대 4개 + 시세로 자동 폴백한다.

#### ⑥ 애널리스트 분석 (`AnalystCard`)
* **핵심 요약:** 컨센서스 투자의견 + 참여 증권사 수 + **평균 목표주가 대비 현재가 괴리율 배지** (예: `+24.5% 상승 여력` 빨강 배지 / `목표가 초과 -3.1%` 파랑 배지).
* **시각화 A — 5단계 투자의견 세그먼트 바:**
  * `매도 — 비중축소 — 중립 — 매수 — 강력매수` 5구간 중 현재 컨센서스 점수(1.0~5.0) 위치 강조.
* **시각화 B — 목표가 범위 슬라이더 바:**
  * `최저 목표가 ~ 평균 목표가 ~ 최고 목표가` 구간 수평 바 위에 **현재가 핀**을 표시 (현재가가 범위를 벗어나면 좌/우 끝으로 클램프하고 수치 라벨로 명확히 표기).
* **펼쳐보기:** 최근 증권사 리포트 목록 최대 5건 (증권사명 · 목표주가 · 투자의견 · 발표일).
* **무데이터 자동 축소:** 컨센서스 및 최근 리포트가 없으면 높이 48px 1줄 안내 카드(`최근 증권사 리포트(목표주가)가 없습니다.`)만 표시.

---

## 2. 데이터 수집 & 2-API 캐시 아키텍처

변동 주기가 다른 데이터를 섞지 않고 **장중/일간 변동 API(`overview`)**와 **분기 변동 API(`financials`)** 2개로 분리해 속도와 API 한도를 모두 확보한다.

### 2.1 API A (신규): `GET /api/stocks/[code]/overview?force=false`
* **설정:** `export const dynamic = "force-dynamic"`, `export const maxDuration = 30`.
* **캐시:** 서버 메모리(LRU, 최대 100종목) **3분 TTL**, `force=true`는 30초 최소 간격, 동시 요청 합치기(in-flight deduplication), 외부 장애 시 만료 캐시(`stale: true`) 폴백.
* **담당 섹션:** 주요 정보(시세·52주·시총·PER/PBR·외국인 소진율), 5일 외국인·기관 수급, 동종 업계 비교, 애널리스트 컨센서스, 배당 보조 수치.
* **데이터 소스 (`src/lib/adapters/naverOverview.ts`):**
  * 네이버 금융 모바일/종목 통합 엔드포인트(`m.stock.naver.com/api/stock/{code}/basic`, `/integration`, `/trend` 또는 필요 시 `finance.naver.com` 보조 파싱)를 **최대 3회 병렬 호출** (`AbortSignal.timeout(10000)`).
  * 각 섹션 파서를 독립된 `try/catch`로 감싸 한 섹션의 HTML/JSON 구조가 바뀌어도 나머지 섹션은 정상 반환하고 `notices[]`에 한국어 안내만 추가한다.

### 2.2 API B (기존 확장): `GET /api/stocks/[code]/financials?force=false`
* **설정:** 기존 `maxDuration = 60` 및 `financial_cache` TTL(AI 성공 14일 / 키 없음 규칙 문장 6시간 / AI 일시 오류 미저장) 그대로 유지.
* **확장 항목 (하위 호환 유지):**
  1. **`companyIntro` (기업 2줄 소개):** Open DART `company.json` 기업개황(업종·주요 사업 정보)을 기존 재무 조회와 병렬로 1회 추가 조회(실패 무시). 기존 재무 2줄 해설용 **Gemini 1회 호출의 JSON 스키마에 `company_intro` 필드만 추가**해 AI 호출 횟수 증가 없이 함께 생성한다(`numbersAreGrounded` 검증 유지, AI 실패 시 업종 기반 코드 기본 문장).
  2. **`performanceSeries` (실적 콤보 차트용):** 이미 수집된 연간(3개년)·분기(최대 4분기) 손익 데이터에서 `{ period, revenue, operatingProfit, netIncome, operatingMargin, yoyRevenuePct, yoyOpPct }` 배열을 코드로 정규화해 반환한다.
  3. **`balanceComposition` (자산=자본+부채 막대용):** 최신 기준 `{ totalAssets, totalEquity, totalLiabilities, equityRatioPct, liabilityRatioPct, isCapitalImpaired }`를 코드로 계산한다.
  4. **`dividend` (배당 3개년 이력):** Open DART `alotMatter.json`(최근 3개 사업연도)으로 주당배당금·시가배당률·배당성향을 조회한다(실패 또는 데이터 없음 시 `overview`의 네이버 배당 요약으로 프론트에서 안전 폴백).
* **캐시 호환 방어:** 기존 `financial_cache`에 저장된 구버전 payload(`schemaVersion` 없음)를 읽었을 때 프론트엔드가 깨지지 않도록 `schemaVersion: 2`가 아니면 캐시 미스로 간주해 1회 자연 갱신하거나 옵셔널 기본값으로 방어한다.

---

## 3. 공용 TypeScript 타입 명세 (핵심 구조)

### `src/types/overview.ts` (신규)
```ts
export interface StockQuoteSummary {
  price: number;
  change: number;
  changeRate: number;
  marketCap: number | null;        // 억원
  tradingValue: number | null;     // 억원
  per: number | null;
  pbr: number | null;
  eps: number | null;
  listedShares: number | null;
  foreignExhaustionRate: number | null; // %
  high52w: number | null;
  high52wDate: string | null;
  low52w: number | null;
  low52wDate: string | null;
  position52wPct: number | null;   // 0 ~ 100 (코드 계산)
}

export interface InvestorFlowDay {
  date: string;                    // MM/DD
  foreignNet: number;              // 주
  institutionNet: number;          // 주
}

export interface InvestorFlowSummary {
  days: InvestorFlowDay[];         // 최근 5거래일 (오래된 순 → 최신 순)
  foreignStreakDays: number;       // 양수: 연속 순매수, 음수: 연속 순매도
  institutionStreakDays: number;
  summaryLine: string;             // 코드 생성 1줄 요약
}

export interface PeerStockItem {
  stockCode: string;
  stockName: string;
  isCurrent: boolean;
  price: number | null;
  changeRate: number | null;
  marketCap: number | null;        // 억원
  per: number | null;
}

export interface PeerComparison {
  industryName: string | null;
  industryPer: number | null;
  currentPer: number | null;
  peers: PeerStockItem[];          // 최대 5개 (현재 종목 포함)
  source: "naver_peer" | "sector_fallback";
}

export interface AnalystReportItem {
  broker: string;
  targetPrice: number | null;
  opinion: string | null;
  date: string;
}

export interface AnalystConsensus {
  opinionScore: number | null;     // 1.0 ~ 5.0
  opinionLabel: string | null;     // 강력매수 / 매수 / 중립 / 비중축소 / 매도
  analystCount: number;
  targetPriceAvg: number | null;
  targetPriceHigh: number | null;
  targetPriceLow: number | null;
  upsidePct: number | null;        // 코드 계산: (평균목표가 - 현재가) / 현재가 * 100
  reports: AnalystReportItem[];    // 최대 5건
}

export interface OverviewDividendFallback {
  dividendYield: number | null;    // %
  dps: number | null;              // 원
}

export interface StockOverviewResponse {
  stockCode: string;
  stockName: string;
  fetchedAt: string;
  stale: boolean;
  quote: StockQuoteSummary | null;
  investorFlow: InvestorFlowSummary | null;
  peers: PeerComparison | null;
  analyst: AnalystConsensus | null;
  dividendFallback: OverviewDividendFallback | null;
  notices: string[];
}
```

---

## 4. 권장 파일 구조 (추가·수정 대상)

```text
src/
├── app/api/stocks/[code]/
│   ├── overview/route.ts                # 신규: 3분 메모리 캐시 overview API
│   └── financials/route.ts              # 유지 (서비스 응답 확장)
├── types/
│   ├── overview.ts                      # 신규: 주요정보·수급·동종업계·애널리스트 타입
│   └── financial.ts                     # 수정: companyIntro, performanceSeries, balanceComposition, dividend 추가
├── lib/
│   ├── adapters/
│   │   ├── naverOverview.ts             # 신규: 네이버 basic/integration/trend 파서
│   │   ├── opendart.ts                  # 수정: company.json(기업개황), alotMatter.json(배당) 추가
│   │   └── gemini.ts                    # 수정: 재무 해설 스키마에 company_intro 추가
│   ├── analysis/
│   │   ├── overviewCalc.ts              # 신규: 52주 위치 %, 수급 연속일, 목표가 괴리율 순수 계산
│   │   └── financialSignal.ts           # 수정: 실적 시계열, 자산/부채 비율, 배당 추세 순수 계산
│   └── services/
│       ├── stockOverview.ts             # 신규: 캐시·폴백·동종업계 섹터 폴백 조립
│       └── stockFinancials.ts           # 수정: schemaVersion 2 확장
└── components/detail/
    ├── DetailPanel.tsx                  # 수정: 탭명 '종목 정보', 헤더 현재가/등락률 표시
    ├── DetailDrawer.tsx                 # 수정: 헤더 현재가/등락률 표시
    ├── FinancialTab.tsx                 # 대체 또는 StockInfoTab 래퍼 유지
    └── stock-info/
        ├── StockInfoTab.tsx             # 신규: overview + financials 병렬 로드 및 6개 카드 배치
        ├── QuickJumpBar.tsx             # 신규: 6섹션 퀵 점프 칩
        ├── KeyInfoCard.tsx              # 신규: ① 주요 정보 + 52주 바 + 5일 수급 막대
        ├── PerformanceCard.tsx          # 신규: ② 실적 + 분기/연간 콤보 차트 + 표
        ├── FinanceCard.tsx              # 신규: ③ 재무 신호등 + 자산/부채 누적 바 + 표
        ├── DividendCard.tsx             # 신규: ④ 배당 미니 막대 + 무배당 1줄 축소
        ├── PeerCompareCard.tsx          # 신규: ⑤ 동종 업계 비교 + 클릭 즉시 종목 전환
        ├── AnalystCard.tsx              # 신규: ⑥ 투자의견/목표가 범위 바 + 리포트 없음 1줄 축소
        └── charts/
            ├── RangeBar.tsx             # 공용: 52주 위치 바 / 목표가 범위 바
            ├── PerformanceComboChart.tsx# 공용: 매출·영업이익·이익률 SVG 콤보 차트
            └── MiniBars.tsx             # 공용: 5일 수급 막대 / 3개년 배당 막대 / 자산·부채 누적 바
```

---

## 5. AI 코딩 도구용 단계별 실행 프롬프트

백엔드 파서와 6개 시각화 UI를 한 번에 생성하면 누락이나 파싱 버그가 생기기 쉬우므로, 반드시 **Step 1 → Step 2 순서**로 나누어 지시하세요.

### ▶ Step 1 실행 프롬프트 (백엔드: `overview` API + `financials` 확장)

```text
프로젝트 루트의 SPEC_STOCK_INFO.md와 현재 코드베이스를 먼저 확인한 뒤, 이번 작업에서는 **Step 1(백엔드 타입, 어댑터, 순수 계산, API 라우트)**만 정확하게 구현해줘.
프론트엔드 UI 컴포넌트 개편(Step 2)은 아직 건드리지 말고 기존 FinancialTab이 깨지지 않도록 하위 호환을 유지할 것.

[Step 1 필수 구현 범위]
1. 타입 정의: `src/types/overview.ts` 신규 작성 및 `src/types/financial.ts` 하위 호환 확장(`schemaVersion`, `companyIntro`, `performanceSeries`, `balanceComposition`, `dividend`).
2. 네이버 종목 통합 어댑터 (`src/lib/adapters/naverOverview.ts`):
   - 네이버 금융 모바일/종목 통합 엔드포인트(`basic`, `integration`, `trend` 등)를 최대 3회 병렬 호출(각 10초 타임아웃)해 시세·52주·PER/PBR·5일 외국인/기관 수급·동종업계(업종 PER + 경쟁사 4~5개)·애널리스트 컨센서스(투자의견/목표가/최근 리포트)·배당 보조값을 파싱할 것.
   - 각 블록 파싱은 독립적으로 방어 처리해, 특정 블록이 없거나 형식이 달라져도 나머지를 정상 반환하고 `notices[]`에 한국어 안내를 추가할 것.
3. 순수 계산 모듈 (`src/lib/analysis/overviewCalc.ts`):
   - 52주 위치 백분율, 최근 5일 외국인/기관 연속 순매수·매도 일수 및 1줄 요약, 평균 목표주가 대비 괴리율(%)을 순수 TypeScript 함수로 구현.
4. 신규 API (`src/lib/services/stockOverview.ts`, `src/app/api/stocks/[code]/overview/route.ts`):
   - `dynamic = "force-dynamic"`, `Cache-Control: no-store`, `maxDuration = 30`.
   - 서버 메모리 3분 캐시(LRU 최대 100종목) + 30초 force 쿨다운 + 동시 요청 합치기 + 만료 stale 폴백.
   - 네이버 동종업계 파싱이 비어 있으면 `stock_master` 동일 `custom_sector` 종목으로 자동 폴백할 것.
5. 기존 `financials` 확장 (`opendart.ts`, `financialSignal.ts`, `gemini.ts`, `stockFinancials.ts`):
   - Open DART `company.json`(기업개황)과 `alotMatter.json`(최근 3개년 배당) 조회를 안전하게 추가(실패 시 무시).
   - 기존 재무 해설 Gemini 1회 호출 스키마에 `company_intro`(기업 2줄 소개) 필드를 추가해 AI 호출 횟수 증가 없이 함께 생성(`numbersAreGrounded` 유지, 실패 시 코드 기본 문장).
   - `performanceSeries`(분기 4개·연간 3개 매출/영업이익/이익률/증감률)와 `balanceComposition`(자산=자본+부채 비율) 계산을 추가하고 `schemaVersion: 2`로 저장. 기존 캐시에 `schemaVersion !== 2`면 재수집하도록 처리.

구현 전 생성·수정할 파일 목록을 5줄 이내로 공유하고 진행해 줘. 완료 후 `npm run lint`와 `npm run build` 통과를 직접 확인하고, `curl`이나 브라우저로 삼성전자(`005930`)와 코스닥 중소형주(예: `475660`)의 `/overview` 및 `/financials` 응답을 확인하는 체크리스트를 5줄 이내로 알려줘.
```

### ▶ Step 2 실행 프롬프트 (프론트엔드: 토스 스타일 `[종목 정보]` 6개 카드 + 경량 시각화 UI)

```text
프로젝트 루트의 SPEC_STOCK_INFO.md와 Step 1에서 완성한 `/api/stocks/[code]/overview`, `/api/stocks/[code]/financials` 코드를 확인한 뒤, **Step 2(토스증권 스타일 `[종목 정보]` UI 및 경량 SVG 시각화)**를 완성해줘.

[Step 2 필수 구현 범위]
1. 탭 명칭 및 상세 헤더 시세 연동:
   - `DetailPanel.tsx`와 `DetailDrawer.tsx`에서 `[재무 체크]` 탭 이름을 **`[종목 정보]`**로 변경하고, `overview`에서 받은 현재가·등락률(`ChangeRate`)을 상세 패널 상단 종목명 옆에 표시할 것.
2. `StockInfoTab.tsx` + `QuickJumpBar.tsx`:
   - 선택된 종목에 대해 `/overview`와 `/financials`를 병렬 요청(각각 독립 로딩 스켈레톤 지원 — 빠른 `overview`가 먼저 뜨면 상단 주요정보·업계비교·애널리스트부터 즉시 렌더링).
   - 상단 6개 퀵 점프 칩(`주요정보 · 실적 · 재무 · 배당 · 업계비교 · 애널리스트`) 클릭 시 해당 섹션으로 부드럽게 스크롤.
3. 6개 섹션 카드 & 경량 React SVG 시각화 (`src/components/detail/stock-info/`):
   - 신규 차트 라이브러리 설치 없이 순수 Tailwind + React SVG로 구현하며, 다크모드와 `[큰 글씨]` 모드(19px+), 최소 터치 높이 48px, 국내 색상 표준(상승 빨강 `#E53935` / 하락 파랑 `#1E88E5`)을 엄수할 것.
   - ① `KeyInfoCard`: 기업 2줄 소개, 4칸 카드(시총·거래대금·PER·PBR), **52주 위치 바**, **최근 5일 외국인/기관 수급 미니 막대 + 1줄 요약**, 펼쳐보기(상장주식수·외국인 소진율·52주 날짜).
   - ② `PerformanceCard`: 1줄 실적 요약, `[분기]`/`[연간]` 토글, **매출·영업이익(음수 파랑 하방 막대)·영업이익률(꺾은선) SVG 콤보 차트(호버 툴팁)**, 펼쳐보기(손익 표).
   - ③ `FinanceCard`: 기존 3초 재무 신호등·AI 2줄 해설(`useAutoRetry` 유지)·CFS/OFS 배지·3칸 카드(부채비율·자본·현금) + **자산=자본+부채 100% 수평 누적 막대** + 펼쳐보기(재무상태표 + DART 원문 링크).
   - ④ `DividendCard`: 배당수익률·주당배당금·기준월 + **3개년 주당배당금 미니 막대** + 펼쳐보기. **최근 3년 배당이 없으면 높이 48px 1줄 안내 카드로 자동 축소.**
   - ⑤ `PeerCompareCard`: 현재 PER vs 업종 평균 PER 배지 + 현재 종목(강조) 포함 5개사 **당일 등락률 가로 막대 + 4컬럼 미니 표**. **다른 경쟁사 행 클릭 시 즉시 해당 종목 상세로 전환**되도록 연결.
   - ⑥ `AnalystCard`: 투자의견 + 참여 수 + 목표가 괴리율 배지 + **5단계 투자의견 세그먼트 바** + **목표가 범위 슬라이더 바(현재가 핀)** + 펼쳐보기(최근 리포트 5건). **리포트/컨센서스가 없으면 높이 48px 1줄 안내 카드로 자동 축소.**
4. 45% 폭 PC 패널과 `< 900px` 슬라이드 서랍 양쪽에서 가로 깨짐·글자 겹침이 없도록 검증할 것.

구현 전 생성·수정할 파일 목록을 5줄 이내로 공유하고 진행해 줘. 완료 후 `npm run lint`와 `npm run build` 통과를 직접 확인하고, 대형주(삼성전자 `005930` — 6개 카드 풀 노출)와 무배당·리포트 없는 중소형주(자동 축소 확인) 테스트 체크리스트를 5줄 이내로 정리해 줘.
```