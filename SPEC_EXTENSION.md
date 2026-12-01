# SPEC_EXTENSION.md — 주식 도우미 보완 및 확장 작업지시서 (Phase 5 ~ 7)

이 문서는 `chesherneko/stock-helper` (Phase 1~4 및 문의·다중 키 복구 완료 기준)의 **실제 구현 코드를 바탕으로** 이어서 진행할 보완 및 확장 작업을 정의합니다.
AI 코딩 도구는 반드시 기존 코드의 아키텍처(`route.ts → lib/services/* → lib/adapters/* + lib/analysis/* + lib/repo/*`)와 원칙을 그대로 유지하며 **Phase 5 → Phase 6 → Phase 7 순서로 한 단계씩** 구현합니다.

---

## 0. 공통 원칙 (전 Phase 엄수 사항)

- **무료 티어·무유지보수 유지:** Vercel, Supabase, GitHub Actions 무료 플랜 및 무료 데이터 소스(네이버 금융, Yahoo Finance, 구글 뉴스 RSS, Open DART, KIND, Gemini) 범위를 넘지 않는다.
- **구현 금지 유지:** 증권사 계좌/주문 API, 자동매매, ML 주가 예측, 이메일 로그인/OAuth, 외부 메신저 푸시 봇은 추가하지 않는다.
- **수치·판정 코드 전용 원칙:** 시세, 괴리율, 주봉 집계, 수급 연속 일수, 지지·저항선 등 모든 수치 계산은 TypeScript 순수 함수로만 처리한다.
- **국내 증시 색상 표준:** 상승 빨강(`#E53935`), 하락 파랑(`#1E88E5`), 보합 회색(`#6B7280`).
- **기존 캐시·폴백 규칙 준수:** 모든 API Route는 `dynamic = "force-dynamic"`, `Cache-Control: no-store`를 유지하고, 외부 소스 실패 시 500 대신 부분 결과 + `notices[]` 또는 stale 캐시 폴백으로 처리한다.
- **데모 모드 호환:** Supabase 환경 변수가 비어 있는 인메모리 데모 모드(`memoryStore.ts`)에서도 새로 추가되는 기능이 크래시 없이 동작해야 한다.

---

## 1. Phase 5 — 핵심 공백 보완 및 최소 보안 잠금 (최우선)

### 5.1 관심종목 & 종목 상세 헤더 실시간 시세 연동
현재 `WatchlistView`에 `"시세 준비 중"`으로 비어 있는 영역과 `DetailPanel`/`DetailDrawer` 헤더의 현재가 표시를 실제 시세로 채운다.

- **백엔드 (`src/lib/adapters/marketData.ts`, `src/lib/services/watchlistQuotes.ts`, `GET /api/watchlist` 또는 `GET /api/stocks/quotes?codes=...`):**
  1. 1차로 `heatmap_cache`의 최신 스냅샷에서 요청된 종목코드들의 `{ price, change_pct, trading_value }`를 먼저 매칭한다.
  2. 스냅샷에 없는 관심종목(최대 15개)만 네이버 모바일 종목 시세 API(`m.stock.naver.com/api/stock/{code}/basic` 등, 10초 타임아웃, 병렬 제한 5건)로 보충 조회한다.
  3. 보충 조회 결과는 서버 메모리에 **1~2분 TTL**로 캐싱하고, 일부 종목 조회 실패 시 해당 종목만 `null`로 내려 전체 목록이 깨지지 않게 방어한다.
- **프론트엔드 (`WatchlistView.tsx`, `DetailPanel.tsx`, `DetailDrawer.tsx`):**
  - `WatchlistView` 각 행 오른쪽에 현재가(천 단위 콤마)와 등락률(`ChangeRate` 컴포넌트)을 표시한다.
  - `DetailPanel` / `DetailDrawer` 상단 종목명 옆에도 현재가·등락률을 함께 노출한다.

### 5.2 히트맵 `'기타'` 섹터 쏠림 해소
현재 `seed.sql`의 30종목 외 `seed:dart`로 적재된 종목이 대부분 `custom_sector = '기타'`로 묶여 히트맵 섹터 요약 효율이 떨어지는 문제를 해결한다.

- **KIND 업종 → 한국형 테마 섹터 자동 매핑 (`src/lib/adapters/krxKind.ts`, `scripts/seed-stock-master.ts`):**
  - KIND 상장법인목록의 `업종` 컬럼을 함께 파싱한다.
  - 업종 문자열을 한국형 핵심 섹터(`반도체`, `2차전지`, `바이오`, `방산·조선`, `전력·로봇`, `자동차`, `금융·지주`, `엔터·플랫폼`, `IT·통신`, `철강·화학·소재`, `건설·기계`, `유통·소비재`, `기타`)로 분류하는 순수 매핑 함수(`mapKindIndustryToSector`)를 작성한다.
  - **보존 규칙:** `seed:dart` 실행 시 기존 DB 행의 `custom_sector`가 `'기타'`가 아닌 수동 지정 값이면 절대 덮어쓰지 않고, `'기타'`이거나 신규 삽입 행일 때만 자동 분류 값을 적용한다.
- **대표 종목 수동 보강 SQL (`supabase/seed_sectors.sql`):**
  - KIND 업종명만으로 테마 구분이 모호한 코스피·코스닥 주요 거래대금 상위 100~150종목(예: HBM 장비, 변압기·전력기기, 협동로봇, 방산, 2차전지 소재, 플랫폼 등)의 `custom_sector`를 정확히 매핑하는 `UPDATE` 스크립트를 제공한다.

### 5.3 공개 API 최소 보안 잠금 및 남용 방어
- **`/api/health/keys` 잠금 (`src/app/api/health/keys/route.ts`):**
  - 환경 변수 `ADMIN_HEALTH_SECRET`을 추가한다.
  - 요청 헤더 `x-admin-secret` (또는 개발 환경 로컬 요청)이 일치할 때만 응답하고, 프로덕션에서 시크릿이 미설정이거나 불일치하면 `404` 또는 `401`을 반환한다.
  - 응답에서 키 앞 4글자 노출을 제거하고 `configured`, `status`, `count` 수준의 최소 정보만 반환한다.
- **Gemini 호출 라우트 보호:**
  - `/api/news/summary`, `/api/stocks/[code]/chart/ai`, `/api/stocks/[code]/issue?force=true`, `/api/stocks/[code]/financials?force=true` 요청 시 유효한 형식의 `x-user-pin-hash` 헤더를 확인한다.
  - IP + 라우트 기반 경량 요청 제한(예: 10분당 AI 강제/요약 호출 30회)을 공통 유틸(`src/lib/net/rateLimit.ts`)로 분리해 적용한다.

### 5.4 영문 혼합 종목코드 지원 & 문서 동기화
- **종목코드 유효성 규칙 완화:**
  - 기존 `/^\d{6}$/` 정규식을 `/^[0-9A-Z]{6}$/`(대문자 정규화)로 통일해 영문이 포함된 신규 상장 종목코드가 시드·검색·상세 조회에서 누락되지 않도록 한다.
  - 대상: `krxKind.ts`, `seed-stock-master.ts`, `stocks.ts`, `watchlist.ts`, `marketData.ts`, 각 `[code]` API Route.
- **문서·주석 동기화:**
  - `SPEC.md`와 코드 내 구버전 주석(네이버 뉴스 API 언급, `MainTabs`의 Phase 1 임시 주석 등)을 실제 구현(구글 뉴스 RSS, Resend 문의 등)에 맞게 정리한다.

---

## 2. Phase 6 — 단기 매매 실전 UX 확장

### 6.1 관심종목 "나만의 기준선" (목표가·손절가·한 줄 메모) & 순서 변경
계좌 연동 없이 아버지가 매수했거나 진입을 노리는 종목의 기준 가격을 직접 관리하고 차트에 바로 겹쳐 볼 수 있게 한다.

- **DB 마이그레이션 (`supabase/migrations/004_watchlist_notes.sql`):**
  ```sql
  ALTER TABLE watchlists
    ADD COLUMN IF NOT EXISTS target_price INTEGER CHECK (target_price IS NULL OR target_price > 0),
    ADD COLUMN IF NOT EXISTS stop_price   INTEGER CHECK (stop_price IS NULL OR stop_price > 0),
    ADD COLUMN IF NOT EXISTS memo         VARCHAR(120);
  ```
- **API 확장 (`src/app/api/watchlist/route.ts`, `src/lib/repo/watchlist.ts`):**
  - `PATCH /api/watchlist`: 특정 `stock_code`의 `target_price`, `stop_price`, `memo` 수정 또는 순서 변경(`direction: "up" | "down"`으로 인접 `sort_order` 스왑).
  - 인메모리 데모 저장소(`memoryStore.ts`)에도 동일 필드·동작 반영.
- **UI & 차트 연동:**
  - `WatchlistView.tsx`: 각 종목 카드에 위/아래 순서 이동 버튼, 메모 1줄 미리보기, 목표가·손절가 도달 시 배지 강조(`🎯 목표가 도달`, `⚠️ 손절선 이탈`).
  - `DetailPanel.tsx` / `DetailDrawer.tsx`: 관심종목에 담긴 종목일 때 상단에 접이식 `[내 기준선·메모]` 입력 바 제공(목표가, 손절가, 120자 메모 저장).
  - `ChartTab.tsx`: 해당 종목에 설정된 `target_price`(빨간 점선 `PriceLine`)와 `stop_price`(파란 점선 `PriceLine`)를 프리셋과 무관하게 차트 위에 자동 오버레이하고, 상단 해설 영역에 현재가 대비 목표/손절 괴리율(`+4.2%` / `-2.8%`)을 함께 표시한다.

### 6.2 차트 기간 및 주봉 전환 (`3개월 / 6개월 / 1년 / 주봉`)
이미 `marketData.ts`가 약 400거래일 치 일봉을 수집하고 있으므로 **외부 API 호출을 1건도 늘리지 않고** 구현한다.

- **순수 집계 로직 (`src/lib/analysis/chartTimeframe.ts`):**
  - 일봉 배열을 월~금 주 단위로 병합해 주봉 OHLCV(`open`=첫 거래일 시가, `high`=주간 최고가, `low`=주간 최저가, `close`=마지막 거래일 종가, `volume`=주간 거래량 합산)를 생성하는 함수 구현.
  - 기간 옵션: `3m`(약 65봉) / `6m`(약 130봉, 기본값) / `1y`(약 250봉) / `weekly`(전체 이력 주봉).
  - 지표(이동평균·볼린저·지지저항·캔들 패턴)는 선택된 봉(일봉/주봉) 기준으로 정확히 재계산한다.
- **API & UI (`GET /api/stocks/[code]/chart?preset=ma&range=6m`, `ChartTab.tsx`):**
  - `ChartTab` 상단에 `[3개월] [6개월] [1년] [주봉]` 세그먼트 버튼 추가.
  - 주봉 모드일 때는 캔들 패턴·이평선 명칭을 자동으로 `주`(예: `5주선`, `20주선`)로 표기해 혼동을 방지한다.

### 6.3 장중 시간 인식 + 선택형 자동 새로고침 (2분 주기)
PC 모니터 옆에 HTS 보조창으로 띄워둘 때 수동 새로고침 번거로움을 없애되, 장 외 시간에는 불필요한 호출을 완전히 막는다.

- **장 운영 시간 판별 유틸 (`src/lib/time/kst.ts` (당시 `src/lib/briefing/kst.ts`) 확장):**
  - KST 기준 평일 `08:55 ~ 15:35`을 `MARKET_OPEN`, 평일 `08:00 ~ 08:54`를 `PRE_MARKET`, 그 외 및 주말을 `MARKET_CLOSED`로 판별.
- **UI (`TopBriefingBar.tsx`, `MarketHeatmap.tsx`, `WatchlistView.tsx`):**
  - 상단 바에 현재 시장 상태 배지 표시(`● 장중` / `장 시작 전` / `장 마감 · 직전 종가`).
  - `[자동 갱신]` 토글 스위치 추가(기본값 OFF, `localStorage` 저장).
  - ON 상태이고 `MARKET_OPEN`이며 브라우저 탭이 활성 상태(`document.visibilityState === "visible"`)일 때만 **2분마다** 히트맵과 관심종목 시세를 조용히 갱신한다. 장 마감 시 자동 중지.

---

## 3. Phase 7 — 단기 수급·시간외 고도화 및 운영 자동화

### 7.1 외국인·기관 최근 5일 수급 요약 & 아침 브리핑 '전일 시간외 급등주'
- **종목별 수급 요약 (`src/lib/adapters/marketData.ts`, `DetailPanel.tsx` 또는 `ChartTab.tsx`):**
  - 네이버 금융 투자자별 매매동향 경량 엔드포인트에서 최근 5거래일 외국인·기관 순매수 수량을 파싱(10초 타임아웃, 서버 메모리 5분 캐시, 실패 시 조용히 숨김).
  - 코드로 연속 매수/매도 일수를 계산해 상세 상단에 간단한 칩 2개 표시 (예: `외국인 3일 연속 매수`, `기관 순매도 전환`).
- **아침 브리핑 전일 시간외 급등주 (`scripts/generate-morning-briefing.ts`, `TopBriefingBar.tsx`):**
  - 평일 08:15 배치 실행 시 네이버 금융 시간외 단일가 상승 상위 5종목(종목명, 코드, 시간외 등락률) 수집을 추가한다.
  - 수집 실패 시에도 기존 미 증시·환율·뉴스 브리핑 생성을 절대 중단하지 않고 `after_hours_top: []`로 안전하게 폴백한다.
  - `TopBriefingBar` 상세 펼침 영역에 `[전일 시간외 강세 TOP 5]` 칩 목록을 추가하고, 칩 클릭 시 해당 종목 상세 패널이 바로 열리게 연결한다.

### 7.2 주간 `seed:dart` 자동화 & GitHub Actions CI + 핵심 단위 테스트
- **주간 상장사 마스터 자동 갱신 (`.github/workflows/seed-stock-master.yml`):**
  - 매주 일요일 밤 `22:00 KST` (`13:00 UTC`) 자동 실행 + `workflow_dispatch` 수동 실행 지원.
  - `npm run seed:dart` 실행(신규 상장사·종목명 변경·`corp_code` 자동 반영, 기존 수동 `custom_sector` 보존).
  - 부수 효과: 주기적 워크플로 및 리포지토리 유지로 장기 미활동 시 스케줄 점검이 쉬워짐.
- **Vitest 순수 로직 단위 테스트 & CI (`.github/workflows/ci.yml`):**
  - `vitest` 설치 및 `"test": "vitest run"` 스크립트 추가.
  - 외부 네트워크 없이 100% 결정론적으로 검증 가능한 핵심 모듈 단위 테스트 작성:
    1. `financialSignal.test.ts` (GREEN/YELLOW/RED 판정, 금융주 부채비율 예외, CFS/OFS 정규화)
    2. `supportResistance.test.ts` & `candlePatterns.test.ts` & `chartIndicators.test.ts`
    3. `issueAggregate.test.ts` & `newsFilter.test.ts` (배지 점수, 광고 필터, 중복 묶음)
    4. `krxKind.test.ts` (KIND 업종 → 섹터 매핑, 영문 혼합 종목코드 파싱)
    5. `chartTimeframe.test.ts` (일봉 → 주봉 집계 정확성)
  - `push` / `pull_request` 시 `npm run lint && npm run test && npm run build`가 자동 실행되는 CI 워크플로 추가.

---

## 4. 추가·변경 환경 변수 목록

| 변수명 | 위치 | 용도 | 비고 |
| :--- | :--- | :--- | :--- |
| `ADMIN_HEALTH_SECRET` | Vercel, `.env.local` | `/api/health/keys` 접근 보호용 시크릿 | 미설정 시 프로덕션에서 해당 라우트 차단 |
| `OPENDART_API_KEY` | GitHub Actions Secrets 추가 | 주간 `seed-stock-master.yml` 워크플로 실행용 | 기존 Vercel에만 있던 키를 GitHub에도 등록 |

---

## 5. AI 코딩 도구용 단계별 실행 프롬프트

한 번에 모든 Phase를 지시하지 말고, 아래 프롬프트를 **Phase 5 → Phase 6 → Phase 7 순으로 하나씩** 복사해 실행하세요.

### ▶ Phase 5 실행 프롬프트 (보완 & 보안 잠금)
```text
프로젝트 루트의 SPEC_EXTENSION.md와 현재 코드베이스를 먼저 확인한 뒤, 이번 작업에서는 **오직 Phase 5(5.1 ~ 5.4)만** 정확하게 구현해줘.
Phase 6~7 기능은 건드리지 말 것.

[핵심 체크사항]
1. 관심종목 시세 연동: `heatmap_cache` 스냅샷에서 먼저 매칭하고, 빠진 종목만 네이버 모바일 시세에서 보충 조회(1~2분 서버 메모리 캐시, 10초 타임아웃, 부분 실패 허용)해 `WatchlistView`의 "시세 준비 중"을 실제 현재가·등락률로 교체하고 `DetailPanel`/`DetailDrawer` 헤더에도 현재가를 표시할 것.
2. 히트맵 '기타' 섹터 해소: `krxKind.ts`에서 KIND 업종 컬럼을 파싱해 한국형 핵심 섹터로 매핑하는 `mapKindIndustryToSector`를 구현하고, `scripts/seed-stock-master.ts`에서 기존 수동 `custom_sector`(기타가 아닌 값)는 보존하면서 나머지 종목을 자동 분류할 것. 추가로 주요 거래대금 상위 100~150종목 수동 보강용 `supabase/seed_sectors.sql`을 작성할 것.
3. 최소 보안 잠금: `/api/health/keys`를 `ADMIN_HEALTH_SECRET` 헤더 검증으로 보호(프로덕션 미설정 시 404, 키 앞 4글자 노출 제거)하고, Gemini를 호출하는 라우트들에 `x-user-pin-hash` 형식 검증과 공통 경량 요청 제한(`src/lib/net/rateLimit.ts`)을 적용할 것.
4. 영문 혼합 6자리 종목코드(`/^[0-9A-Z]{6}$/`) 지원으로 정규식을 통일하고, `SPEC.md` 및 구버전 주석(네이버 뉴스 언급 등)을 현재 코드에 맞게 정리할 것.

구현 전 변경 파일 목록을 5줄 이내로 먼저 제시하고 진행해 줘. 완료 후 `npm run lint`와 `npm run build` 통과를 직접 확인하고, 내가 `seed_sectors.sql`과 `npm run seed:dart`를 적용해 검증할 체크리스트를 5줄 이내로 정리해 줘.
```

### ▶ Phase 6 실행 프롬프트 (단기 매매 실전 확장)
```text
프로젝트 루트의 SPEC_EXTENSION.md와 현재 코드베이스를 확인한 뒤, 이번 작업에서는 **오직 Phase 6(6.1 ~ 6.3)만** 정확하게 구현해줘.
Phase 7은 건드리지 말 것.

[핵심 체크사항]
1. 관심종목 기준선·메모 & 순서 변경: `supabase/migrations/004_watchlist_notes.sql`을 작성하고 `PATCH /api/watchlist`로 `target_price`, `stop_price`, `memo`(120자) 및 `sort_order` 위/아래 이동을 지원할 것(`memoryStore.ts` 데모 모드 포함). `WatchlistView`에 순서 버튼·메모·목표/손절 도달 배지를 표시하고, `ChartTab`에서 해당 종목의 목표가(빨간 점선)·손절가(파란 점선)를 `PriceLine`으로 자동 오버레이하며 괴리율을 함께 보여줄 것.
2. 차트 기간·주봉 전환: `marketData.ts`가 이미 받아오는 약 400일 일봉을 재활용해 외부 API 호출 추가 없이 `3개월 / 6개월 / 1년 / 주봉` 전환(`src/lib/analysis/chartTimeframe.ts`)을 구현하고, 주봉 모드에서는 이평선·해설 문구를 주 단위로 표기할 것.
3. 장중 시간 인식 & 선택형 자동 갱신: KST 평일 08:55~15:35 기준 시장 상태 배지를 `TopBriefingBar`에 표시하고, `[자동 갱신]` 토글(기본 OFF, localStorage 저장)이 ON이면서 장중 + 활성 탭일 때만 2분 주기로 히트맵·관심종목 시세를 갱신할 것.

구현 전 변경 파일 목록을 5줄 이내로 먼저 제시하고 진행해 줘. 완료 후 `npm run lint`와 `npm run build` 통과를 직접 확인하고, Supabase 마이그레이션 적용 및 브라우저 검증 체크리스트를 5줄 이내로 정리해 줘.
```

### ▶ Phase 7 실행 프롬프트 (수급·시간외 & 운영 자동화)
```text
프로젝트 루트의 SPEC_EXTENSION.md와 현재 코드베이스를 확인한 뒤, 이번 작업에서는 **Phase 7(7.1 ~ 7.2)**을 완성해줘.

[핵심 체크사항]
1. 외국인·기관 5일 수급 & 전일 시간외 급등주: 종목 상세에 최근 5거래일 외국인·기관 순매수 연속 일수 요약 칩을 추가하고(5분 캐시, 실패 시 조용히 숨김), `scripts/generate-morning-briefing.ts`에 전일 시간외 단일가 상승 TOP 5 수집을 추가하되 실패해도 기존 브리핑 생성을 막지 않게 방어할 것. `TopBriefingBar` 상세 영역에서 시간외 종목 칩 클릭 시 해당 종목 상세가 열리게 연결할 것.
2. 주간 `seed:dart` 배치: `.github/workflows/seed-stock-master.yml`을 추가해 매주 일요일 22:00 KST(13:00 UTC) 및 수동 실행으로 상장사 마스터를 안전하게 갱신할 것.
3. Vitest 단위 테스트 & CI: `vitest`를 추가하고 `financialSignal`, `supportResistance`, `candlePatterns`, `chartIndicators`, `issueAggregate`, `newsFilter`, `krxKind`, `chartTimeframe`의 순수 함수 단위 테스트를 작성할 것. `push`/`pull_request` 시 `lint + test + build`를 돌리는 `.github/workflows/ci.yml`을 추가할 것.

구현 전 변경 파일 목록을 5줄 이내로 먼저 제시하고 진행해 줘. 완료 후 `npm run lint`, `npm run test`, `npm run build`가 모두 통과하는지 직접 검증하고, GitHub Secrets 추가 항목과 최종 확인 방법을 5줄 이내로 정리해 줘.
```