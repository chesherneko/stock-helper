# 📈 주식 도우미 (stock-helper)

국내 주식(코스피·코스닥) 단기 매매용 **3초 요약 → 클릭 시 상세** 대시보드입니다. 전체 명세는 `SPEC.md`(작업지시서)를 따릅니다.

## 현재 단계: Phase 3

| 구현됨 | 자리만 준비됨 |
| --- | --- |
| **Phase 1** Next.js + Tailwind, Supabase 스키마·시드, 반응형 2단/서랍, 큰 글씨·다크모드, PIN 관심종목 | 아침 브리핑 배치, PWA, 배포 (Phase 4) |
| **Phase 2** DART corpCode 매핑(`npm run seed:dart`), `[이슈·뉴스]`(구글 뉴스 RSS + DART 7일 공시 + Gemini 요약, 10분 캐시, 기사 읽기 모드), `[재무 체크]`(CFS→OFS 폴백 + 코드 신호등 + Gemini 2줄 해설, 14일 캐시) | |
| **Phase 3** `[시장 히트맵]`(ECharts 트리맵, 거래대금/시총 토글, 900px 미만 섹터 축약), `[오늘 돈 몰리는 곳]`, `[차트 분석]`(Lightweight Charts v5 + 4종 프리셋 + 1줄 해설, LLM 미사용) | |

Phase 4 API(`/api/briefing/today`)는 아직 `501 NOT_IMPLEMENTED`를 돌려줍니다.

## 실행

```bash
npm install
cp .env.example .env.local   # Supabase 값은 비워 둬도 실행됩니다
npm run dev                  # http://localhost:3000
```

### 데모 모드 (Supabase 미설정)
`.env.local`의 Supabase 값이 비어 있으면 화면 상단에 **🧪 데모 모드** 안내가 뜨고, 종목 30개와 관심종목을 서버 메모리에 보관합니다. 서버를 재시작하면 관심종목이 초기화됩니다.

### Supabase 연결
1. Supabase 대시보드 → SQL Editor에서 `supabase/migrations/001_init.sql` 실행
2. 이어서 `supabase/seed.sql` 실행 (대표 종목 30개)
3. Project Settings → API에서 값을 복사해 `.env.local`에 입력
   - `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`
4. `npm run dev` 재시작 → 데모 모드 안내가 사라지면 연결 완료

모든 DB 접근은 서버 API가 `service_role` 키로 수행하며, 테이블에는 RLS가 켜져 있어 브라우저(anon 키)에서는 `stock_master` 읽기만 가능합니다.

## PIN 동기화 방식
- PIN 원문은 어디에도 저장하지 않고, `SHA-256("stock-helper:v1:" + PIN)` 해시만 `localStorage`에 저장합니다.
- API 요청 시 헤더 `x-user-pin-hash`로 보내며, 같은 PIN을 다른 기기에서 입력하면 같은 관심종목이 보입니다.
- 4자리 PIN은 경우의 수가 1만 개뿐이라 강한 보안 수단이 아닙니다. 1인 사용·관심종목 동기화 용도로만 쓰세요.

## API
| 메서드 | 경로 | 설명 |
| --- | --- | --- |
| GET | `/api/stocks/search?q=삼성` | 종목명·코드 부분 일치 (최대 10건) |
| GET | `/api/watchlist` | 내 관심종목 (헤더 `x-user-pin-hash` 필수) |
| POST | `/api/watchlist` body `{ "stock_code": "005930" }` | 추가 (중복 409, 15개 초과 409) |
| DELETE | `/api/watchlist?code=005930` | 삭제 |

| GET | `/api/stocks/005930/issue?force=false` | 뉴스·공시 요약 (10분 캐시, `force=true`로 새로고침) |
| GET | `/api/stocks/005930/financials?force=false` | 재무 신호등·표·2줄 해설 (14일 캐시) |
| GET | `/api/news/read?url=기사주소` | 읽기 모드 본문 추출 (저장·캐시 안 함) |

## Phase 2: 이슈·뉴스 / 재무 체크

### 키 발급 (.env.local)
| 변수 | 어디서 | 없으면 |
| --- | --- | --- |
| `OPENDART_API_KEY` | [Open DART 인증키 신청](https://opendart.fss.or.kr/uss/umt/EgovMberInsertView.do) | 공시·재무 없이 안내 문구만 |
| `GEMINI_API_KEY` (+ 선택 예비 키 `GEMINI_API_KEY_2`~`_5`, `GEMINI_MODEL` 기본 `gemini-3.5-flash`, `GEMINI_FALLBACK_MODEL` 기본 `gemini-3.5-flash-lite`) | [Google AI Studio](https://aistudio.google.com/apikey) | AI 대신 코드가 만든 기본 정리 |

예비 Gemini 키를 넣어 두면, 1번 키가 그 모델의 하루 한도를 다 썼을 때 다음 키로 넘어가고 한도 초기화 시각(미국 태평양 자정, 한국 오후 4~5시) 뒤에는 다시 1번 키부터 씁니다. 모든 키가 소진되면 초기화 전까지는 Gemini를 부르지 않고 안내만 보여요.

뉴스는 구글 뉴스 RSS(`hl=ko&gl=KR`)를 써서 키가 필요 없어요. 키가 없거나 외부 API가 잠시 실패해도 서버는 500을 내지 않고, 화면에 한국어 안내와 함께 가능한 부분 결과를 보여줍니다.

### 종목 ↔ DART 고유번호 매핑
```bash
npm run seed:dart                  # corpCode.xml + 거래소 KIND 목록 조인 → 현재 상장 코스피·코스닥만 upsert (보통 5초 이내)
npm run seed:dart -- --no-market   # KIND 없이 corpCode 만으로 (새 종목은 market 'UNKNOWN')
npm run seed:dart -- --dry-run     # DB에 쓰지 않고 건수만 확인
npm run seed:dart -- --corp-file=C:\path\corpCode.zip   # DART 다운로드가 막힐 때 브라우저로 받은 ZIP 사용
```
- corpCode 다운로드에 성공하면 `.cache/corpCode.zip`에 보관하고, 다음에 다운로드가 막히면(ECONNRESET 등) 이 파일로 자동 진행해요.
- 외부 요청은 corpCode.xml 1번 + KIND 상장법인목록 2번(코스피·코스닥)뿐이고, 모두 15초 타임아웃이 걸려 있어요. 기업개황 API 반복 호출은 하지 않습니다.
- `custom_sector`는 upsert 컬럼에 넣지 않으므로 `seed.sql`로 지정한 섹터가 `'기타'`로 덮이지 않습니다. 새로 추가되는 종목만 기본값 `'기타'`가 됩니다.
- `stock_name`은 KIND 회사명(예: SK하이닉스)으로 맞춰집니다.
- KIND 다운로드가 실패하면 자동으로 `--no-market` 방식으로 바뀌어요. 기존 행은 원래 시장 값을 유지하고 새 종목만 `'UNKNOWN'`으로 들어가며, 이때는 `supabase/migrations/002_market_unknown.sql`을 먼저 한 번 실행해야 해요. 다음에 정상 실행하면 코스피·코스닥으로 고쳐집니다.
- 매핑을 아직 안 돌렸거나 데모 모드여도, 종목을 열 때 corpCode.xml로 고유번호를 찾아 채웁니다.

### 뉴스 읽기 모드
- [핵심 뉴스]에서 제목을 누르면 `GET /api/news/read?url=...`가 그 순간 원문을 가져와 Readability로 본문만 뽑아 패널 안에 보여줘요. 오른쪽 ↗ 버튼은 원문을 새 창으로 엽니다.
- 본문은 저장·캐시하지 않아요(no-store). 종목 이슈 요약은 뉴스 제목·언론사·시각과 DART 공시만 씁니다.
- 읽기 모드 맨 위 "요약"은 사용자가 기사를 열었을 때만 그 순간의 본문을 Gemini에 보내 2~4줄로 만들어요. 본문은 저장하지 않고 요약 문장만 서버 메모리에 6시간 기억해요 (`/api/news/summary`).
- 유료·로그인 기사처럼 본문을 못 뽑으면 "원문에서 보기" 버튼으로 대신 열어요.
- SSRF 방어: http/https·기본 포트만, 연결 시점 DNS 결과가 사설·루프백·링크로컬 IP면 차단, 리다이렉트마다 재검사(최대 5회), 8초 제한, 3MB 제한, HTML만 허용.

### 환각 방지 구조
- 부채비율·매출 증감·연속 적자·자본잠식·신호등(GREEN/YELLOW/RED)은 모두 `src/lib/analysis/financialSignal.ts` 코드로 계산합니다.
- 민감 공시(유상증자, CB, BW, 단일판매·공급계약, 조회공시, 최대주주 변경, 거래정지)의 위험도는 `disclosureKeywords.ts` 규칙이 정합니다.
- Gemini가 503·429면 2번 재시도(1초, 2.5초) 후 대체 모델로 한 번 더 시도하고, 모델이 404(종료)면 쓸 수 있는 Flash 모델을 자동으로 찾아요. 일시 오류 결과는 캐시하지 않아 새로고침하면 다시 시도해요.
- Gemini는 `responseMimeType: "application/json"` + `responseSchema`로 받고, 코드로 다시 검증합니다. 재무 해설에 코드가 준 사실에 없는 숫자가 나오면 버리고 기본 문장을 씁니다.

## 폴더 구조
```
src/
├── app/                 # page, layout, api/*
├── components/
│   ├── layout/          # AppProvider, ResponsiveShell, TopBriefingBar, SearchBox, PinModal
│   ├── main/            # MainTabs, MarketHeatmap, WatchlistView, LeadingStocksView
│   ├── detail/          # DetailPanel, DetailDrawer, IssueTab, FinancialTab, ChartTab
│   └── ui/              # Tabs, Badge, ChangeRate, PhaseNotice
├── lib/
│   ├── supabase/        # server.ts, client.ts, env.ts
│   ├── repo/            # 종목·관심종목 저장소 (Supabase ↔ 인메모리 폴백)
│   ├── client/          # 브라우저용 API 클라이언트, SHA-256, localStorage
│   ├── adapters/        # opendart, dartCommon, googleNews, gemini (Phase 2) · marketData (Phase 3)
│   ├── net/             # safeFetch (읽기 모드용 SSRF 방어 fetch)
│   ├── news/            # reader (Readability 본문 추출)
│   ├── analysis/        # financialSignal, disclosureKeywords (Phase 2) · 차트 지표 시그니처 (Phase 3)
│   ├── services/        # 이슈·재무 조립 (캐시 → 외부 수집 → 판정 → 요약)
│   └── data/            # 시드 종목, 예시 브리핑
└── types/               # 도메인 공용 타입
supabase/
├── migrations/001_init.sql
└── seed.sql
```

## Phase 3: 시장 히트맵 / 차트 분석

| GET | 경로 | 설명 |
| --- | --- | --- |
| GET | `/api/heatmap?market=ALL\|KOSPI\|KOSDAQ&force=false` | 상위 100종목 + 섹터 요약 + 거래대금 순위 (`heatmap_cache` 2분) |
| GET | `/api/stocks/005930/chart?preset=ma\|sr\|bb\|candle\|none` | 최근 6개월 일봉 + 프리셋 오버레이 + 항목별 해설 (서버 메모리 5분) |
| GET | `/api/stocks/005930/chart/ai` | AI 쉬운 해설 3줄 (버튼을 눌렀을 때만, 같은 일봉 기준 30분 보관) |

- **요청 수:** 히트맵은 네이버 금융 시장 목록만 씁니다 — 코스피·코스닥 × (시가총액 상위 100, 거래 상위 100) = **한 번에 4회**. 받은 목록으로 전체·코스피·코스닥 결과를 모두 만들어 저장하므로 필터를 바꿔도 다시 받지 않아요. `force=true`도 30초 안에는 다시 받지 않습니다. 일봉은 종목당 네이버 1회(실패 시 Yahoo `.KS`/`.KQ`).
- 모든 외부 요청은 10초 타임아웃. 시세가 실패하면 마지막 정상 결과를 "이전 시세" 안내와 함께 보여주고, 처음부터 실패하면 503 + 한국어 안내.
- 섹터는 `stock_master.custom_sector`로 붙이며 미등록·미지정 종목은 `기타`. 상위 종목의 섹터를 `seed.sql` 방식으로 지정해 두면 히트맵이 더 잘 나뉩니다.
- 이동평균·볼린저·지지저항·매물대·캔들 패턴·1줄 해설은 `src/lib/analysis/`의 TypeScript 코드로만 계산합니다(Gemini 호출 없음).
- **AI 쉬운 해설:** 4가지 프리셋의 계산 결과를 사실 문장으로 만들어 Gemini에 넘기고, 쉬운 말 3줄로 풀어 쓰게 합니다. 해설에 사실 문장에 없는 숫자가 나오면 버리고 다시 요청하며, 예측·매매 추천은 하지 않도록 지시합니다. `GEMINI_API_KEY`가 없으면 안내만 보여요.
