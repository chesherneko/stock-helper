# 구조 안내 (ARCHITECTURE)

이 문서는 **어디에 무엇이 있는지**, 그리고 **여러 화면이 함께 쓰는 공용 조각**을 정리한 지도예요.
새 기능을 만들거나 고칠 때는 먼저 아래 "공용 조각" 표에서 쓸 수 있는 것이 있는지 확인하고,
같은 모양·동작을 새로 만들지 말고 가져다 쓰세요. 한 곳만 고치면 모든 화면이 함께 바뀌도록 하는 것이 목적입니다.

> 규칙
> 1. 두 곳 이상에서 쓰는 화면 조각은 `src/components/ui/`(범용) 또는 `src/components/news/`(기사 보기)에 둡니다.
> 2. 한 기능 묶음 안에서만 쓰는 조각은 그 폴더의 `*Common.tsx`(`detail/DetailCommon.tsx`, `main/MarketCommon.tsx`, `main/radar/radarCommon.tsx`, `detail/stock-info/common.tsx`)에 둡니다.
> 3. 숫자·날짜 글자 만들기는 `src/lib/format/`, 한국 시간 계산은 `src/lib/time/kst.ts` 하나만 씁니다. 파일마다 같은 도우미를 다시 만들지 않습니다.
> 4. 새 공용 조각을 만들었으면 이 문서 표에 한 줄 추가합니다.

---

## 1. 큰 흐름

```
브라우저 (React, src/components)
  └─ src/lib/client/api.ts ──fetch──▶ src/app/api/**/route.ts (얇은 라우트: 입력 검사 + 서비스 호출)
                                         └─ src/lib/services/*   (조립: 캐시 → 외부 수집 → 판정 → AI 요약)
                                              ├─ src/lib/adapters/*  (외부 API: 네이버, DART, 구글 뉴스, Gemini, KRX)
                                              ├─ src/lib/analysis/*  (순수 계산·규칙: 차트 지표, 재무 신호등, 공시 규칙…)
                                              └─ src/lib/repo/*      (저장소: Supabase ↔ 인메모리 폴백)
```

- 숫자 판단(신호등, 지표, 위험도)은 모두 `lib/analysis/`의 코드가 하고, AI(Gemini)는 문장만 다듬습니다.
- `lib/analysis/`·`lib/format/`·`lib/time/`·`lib/text/`·`lib/math.ts`는 서버·브라우저·테스트 모두에서 쓰는 순수 함수입니다.
- `lib/services/`·`lib/adapters/`·`lib/repo/`는 서버 전용(`import "server-only"`)입니다.

## 2. 폴더 지도

```
src/
├── app/                    page, layout, api/* (라우트는 서비스 호출만)
├── components/
│   ├── layout/             AppProvider(전역 상태), ResponsiveShell, TopBriefingBar, SearchBox, PinModal, FeedbackModal, WhatsNewModal(새 기능 공지)
│   ├── main/               메인 탭: MainTabs, WatchlistView, LeadingStocksView, SurgeView(급등 장대양봉), ThemeRankView(테마 순위), ScreenerView(오늘의 후보), MarketCommon
│   │   └── radar/          [공시·테마 레이더]: RadarView, DartRadarPanel, KeywordNewsPanel, radarCommon
│   ├── detail/             종목 상세: DetailPanel(PC)·DetailDrawer(모바일), IssueTab, ChartTab, ChartHelpModal, HelpGuide, WatchNotesBar
│   │   ├── stock-info/     [종목 정보] 탭 카드들 + common(InfoCard 등)
│   │   └── guides/         차트 기법 큰 그림 안내 (정적 JS/CSS)
│   ├── news/               ★ 기사 본문 보기 (NewsReaderSheet, NewsReader) — 기사 목록 어디서든 공용
│   └── ui/                 ★ 범용 조각 (아래 표)
├── lib/
│   ├── client/             브라우저 전용: api, 데이터 훅, 캐시, useDialog, 저장소
│   ├── format/             ★ 표시용 글자: money.ts(원·억·%), date.ts(시각·날짜)
│   ├── time/kst.ts         ★ 한국 시간 계산 (오늘 날짜, YYYYMMDD, 장 운영 시간)
│   ├── text/html.ts        ★ HTML 태그 제거·엔티티 복원
│   ├── math.ts             ★ round1 / round2
│   ├── analysis/           순수 계산·규칙 (테스트: tests/)
│   ├── adapters/           외부 API 호출
│   ├── services/           API 라우트 뒤의 조립 로직
│   ├── repo/               DB·캐시 저장소
│   ├── briefing/           아침 브리핑 (지수, 시간외, 뉴스, 문장 조립)
│   ├── releaseNotes/       새 기능 공지: git 기록 → 새 기능·자잘한 수정 나누기 (순수 함수)
│   ├── news/               기사 본문 추출(reader)·요약(articleSummary)
│   ├── net/                safeFetch(SSRF 방어), rateLimit, timing
│   ├── supabase/           서버용 Supabase 클라이언트
│   └── stockCode.ts        종목코드 규칙
└── types/                  도메인 공용 타입 (index.ts 에서 모두 다시 내보냄)
```

---

## 3. 공용 조각 — 화면 (`src/components`)

### 기사 보기 (`components/news/`)

| 조각 | 하는 일 | 지금 쓰는 곳 |
| --- | --- | --- |
| `NewsReaderSheet` | 기사 항목을 누르면 아래에서 올라오는 본문 카드. AI 요약 + 본문 + 원문 링크. Esc·바깥 누르기·[X]로 닫고, 종목 서랍 위에 겹쳐도 시트만 닫힘 | 레이더 › 키워드 뉴스, 종목 › 뉴스·공시 › 뉴스 |
| `NewsReader` | 시트 안의 본문 내용 (직접 쓰지 말고 시트로 띄우기) | `NewsReaderSheet` 내부 |
| `NewsArticleRef` (타입) | 본문 보기에 필요한 4개 필드(title·press·published_at·url). `NewsLink`·`RadarNewsItem` 을 그대로 넘길 수 있음 | — |

새 기사 목록을 만들면:
```tsx
const [reading, setReading] = useState<NewsArticleRef | null>(null);
const close = useCallback(() => setReading(null), []);
// 항목: <button onClick={() => setReading(item)}>…</button>
<NewsReaderSheet news={reading} onClose={close} />
```

### 범용 (`components/ui/`)

| 조각 | 하는 일 | 지금 쓰는 곳 |
| --- | --- | --- |
| `ChipGroup` | 하나만 고르는 동그란 칩 줄. `layout="sticky"`(상세 탭 맨 위, 줄바꿈·고정) / `layout="scroll"`(목록 필터, 좁으면 가로 스크롤) | 종목 정보 퀵바, 뉴스·공시 항목, 레이더 공시 종류·키워드 |
| `Segmented` | 2~3개 중 하나 고르는 토글 | 시장 필터, 오늘/전일 공시, 차트 기간, 실적 연간·분기 |
| `Tabs` | 큰 탭(아이콘 + 이름). `layout="grid"` 에서 개수가 홀수면 좁은 화면의 마지막 탭이 한 줄을 다 씀 | 메인 탭, 상세 탭 |
| `RefreshButton` | [새로고침] 버튼(도는 아이콘). `busyLabel` 로 도는 중 문구 지정 | `RefreshRow`, `SyncBar`, `MarketRefresh` |
| `CloseButton` | 팝업·시트·서랍 오른쪽 위 [X] (48px) | 상세 패널, 기사 시트, 차트 도움말 |
| `ErrorBox` | 오류 문구 + [다시 시도] | 거의 모든 데이터 화면 |
| `NoticeList` | 서버가 보낸 안내 문구 목록 (키 없음·일시 오류 등) | 거의 모든 데이터 화면 |
| `EmptyBox` | 빈 목록 안내 | 레이더 |
| `HintLine` | 목록 위 한두 줄 설명 | 레이더 |
| `AutoRetryNote` | AI 자동 재시도 진행 안내 (`useAutoRetry` 와 짝) | 이슈, 차트, 재무, 기사 요약 |
| `MiniTag` / `SourceTag` / `AiMark` | 작은 회색 꼬리표 / [AI 요약]·[기본 정리] / 문장 끝 [AI] | 이슈·차트·재무, 레이더 카드, 기사 요약 |
| `LoadingBox` / `SkeletonLines` | "…모으고 있어요" + 스켈레톤 / 스켈레톤 줄만 | 이슈, 순위, 레이더, 기사 |
| `Badge` | 색 배지(호재·악재 등) | 여러 곳 |
| `ChangeRate` / `QuoteCell` | 등락률(▲▼ 색) / 현재가 + 등락률 | 목록·상세 |
| `StockAvatar` | 종목 이니셜 아바타 | 목록·상세 |
| `Card` | 기본 카드 상자 | 메인 탭 |

### 기능 묶음 안에서만 쓰는 조각

| 파일 | 내용 |
| --- | --- |
| `detail/DetailCommon.tsx` | `RefreshRow`(기준 시각 + 새로고침), `SectionTitle` |
| `detail/oscillatorZonesPrimitive.ts` | 차트 하단 0~100 보조지표 칸의 과매수·과매도 음영 + 칸 제목 (lightweight-charts 프리미티브) |
| `detail/OscillatorFigure.tsx` | 도움말 스토캐스틱·RSI 설명 그림 (SVG, 라이트/다크 자동) |
| `detail/stock-info/common.tsx` | `SECTIONS`, `InfoCard`, `CollapsedCard`, `CardSkeleton`, `Expand`, `Stat`, `KeyValue` |
| `main/MarketCommon.tsx` | `MarketFilter`(전체·코스피·코스닥), `MarketRefresh` — 돈 몰리는 곳(시장 스냅샷) |
| `main/radar/radarCommon.tsx` | `useRadarData`, `ImpactBadge`, `SyncBar` |

---

## 4. 공용 조각 — 브라우저 로직 (`src/lib/client`)

| 모듈 | 하는 일 |
| --- | --- |
| `api.ts` | 모든 `/api/*` 호출. 새 API 는 여기에 함수 하나 추가 |
| `useStockResource(key, fetcher, cache?)` | 데이터 로더 훅: 키가 바뀌면 다시 받고, 늦게 온 응답 무시, `refresh/retry/reload`, 브라우저 메모리 캐시(`resourceCache`)와 중간 결과(emit) 지원. 종목 탭이 종목코드로, 레이더가 `useRadarData` 를 통해 임의 키로 씀 |
| `resourceCache.ts` | 위 훅 뒤의 메모리 캐시 + 같은 요청 묶기 + 미리 받기(prefetch) |
| `useAutoRetry` | AI 가 붐빌 때 자동 재시도 타이머 (`AutoRetryNote` 와 짝) |
| `useDialog(open, onEscape, opts)` | 팝업 공통 동작: Esc 닫기, 첫 초점, 뒤 스크롤 막기, 닫힐 때 초점 되돌리기, 겹친 팝업의 Esc 가로채기 |
| `useMarketSnapshot`, `useQuotes` | 시장 스냅샷(돈 몰리는 곳)·관심종목 시세 (자동 갱신 tick 지원) |
| `useMediaQuery` / `WIDE_QUERY` | 900px 기준 PC/모바일 판별 |
| `chartTheme` | 차트 색 |
| `storage.ts` | localStorage 읽기·쓰기 (키 목록 `STORAGE_KEYS`) |
| `sha256.ts` | PIN 해시 |

## 5. 공용 조각 — 서버·순수 함수 (`src/lib`)

| 모듈 | 하는 일 |
| --- | --- |
| `format/money.ts` | `won`, `krw`, `eokText`, `eokCompact`, `pct`(값 없으면 "—") · `formatKrwShort`, `formatEok`, `formatPercent`, `formatShares`(값 없으면 "-") |
| `format/date.ts` | `formatKst`("11월 28일 오후 5:47"), `timeAgo`("12분 전"), `hhmm`("14:22"), `monthDay`, `dateKo`, `dateShort` |
| `time/kst.ts` | `kstDate`(YYYY-MM-DD), `kstYmd`(YYYYMMDD), `kstTime`(HH:MM), `kstClock`, `kstMarketStatus`, `shiftYmd`, `prevWeekday` — 서버가 UTC 라 날짜 계산은 꼭 이것으로 |
| `text/html.ts` | `cleanHtmlText`(기사 제목·요약), `decodeEntities`, `stripTagsLoose`(시세 표 칸) |
| `math.ts` | `round1`, `round2` |
| `async/mapLimit.ts` | 동시에 N개씩만 처리 (외부 요청 속도 조절) |
| `analysis/oscillators.ts` | 스토캐스틱 슬로우(8·2·3)·RSI(9) 계산, 골든·데드크로스·기준선 돌파 신호, 1줄 판단 문구. 차트 하단 보조지표 칸은 `ChartAnalysisResponse.oscillator` 로 내려가 같은 차트의 아래 칸(pane 1)에 그려짐 |
| `analysis/surgeCandle.ts` | [급등 장대양봉] 전 거래일 10% 이상 상승 + 장대양봉(`candlePatterns.isLongBull` 재사용) 판정, AI 에 줄 사실 문장 |
| `analysis/surgeNews.ts` | [급등 장대양봉] "왜 올랐나"에 쓸 기사 고르기: 시점(급등 당일 장중·마감 뒤 등)·주가 기사·전망/추측·다른 회사 중심 표시를 붙이고 점수순으로 정렬 |
| `services/surge.ts` | 급등 장대양봉 후보 고르기(상승률 순위 → 장 시작 전엔 전 종목, 장중엔 거래 상위·관심종목) + 찾은 종목 전부를 Gemini 1회로 "왜 올랐나" 종목별 정리(화면은 각 종목 줄 아래에 표시). 목록·정리 모두 그날 처음 한 번만 만들고 `radar_meta`(surge_list·surge_reasons)에 저장해 하루 종일 재사용. 기사·공시는 `stockIssue.collectSources` 를 함께 씀 |
| `analysis/themeRank.ts` | [테마 순위] `rankThemes`(15% 이상 → 테마별 묶기 → 종목 수 순, 1종목 테마 제외), `isFinalTradeDate`(애프터마켓이 끝난 20:05 이후면 확정 값), `guessTradeDate` |
| `services/themeRank.ts` | [테마 순위] 당일(상승률 순위 × `stock_themes`, 서버 메모리 2분) · 장 마감 값은 `theme_rank_daily` 에 한 번만 저장 · 전일은 저장된 값만 읽음 · 아침 작업용 `syncStockThemes`/`ensurePrevThemeRank`. 테마 분류는 `adapters/naverThemes.ts`(네이버 증권 테마 JSON) |
| `releaseNotes/commits.ts` | [새 기능 공지] git 기록 읽기, `feat`→새 기능·`fix`/`perf`→자잘한 수정·나머지 뺌, 모으는 기간(지난 공지 끝 ~ 오늘 08:00 KST), Gemini 없을 때 기본 정리, 저장 형식 검사. 매일 `scripts/generate-release-notes.ts` 가 쓰고 화면은 `layout/WhatsNewModal` 이 그날 처음 한 번 띄움 |
| `stockCode.ts` | `STOCK_CODE_RE`, `normalizeStockCode` |
| `types/stock.ts` | `marketLabel`(코스피/코스닥), `toStockItem`(시세 항목 → `selectStock` 용 4필드) |
| `repo/cache.ts` | Supabase 캐시 테이블 읽기·쓰기 (`readCache`/`writeCache`, 인메모리 폴백) |
| `repo/http.ts`, `repo/errors.ts` | 라우트 오류 응답(`errorResponse`), `RepoError` |
| `services/marketSnapshot.ts › readMarketSnapshot` | 마지막 시장 스냅샷을 종목코드 맵으로 (외부 요청 0회) — 관심종목 시세·동종업계 보충 |
| `services/sector.ts` | `sectorMap`(종목코드들 → 앱 업종 `stock_master.custom_sector`, 우선주는 본주 따라감), `commonStockCode` — 시장 스냅샷·테마 순위 |
| `analysis/screenerRules.ts` | [오늘의 후보] 컷 기준(`CUT`), 단계별 점수(거래 활력 25·실적 20·차트 35), 차트·공시 탈락 규칙, 후보 고르기(`selectPicks`), 근거 숫자·주의할 점 |
| `analysis/themeFlow.ts` | [오늘의 후보] 테마 하루 점수·순위, 흐름 단계(유입·확산·과열·이탈·관찰 중) 판정과 테마 점수 20 |
| `analysis/marketLight.ts` | [오늘의 후보] 코스피·코스닥 지수로 시장 신호등(초록·노랑·빨강)과 최대 후보 수 |
| `analysis/noiseNews.ts` | [오늘의 후보] 정치·거시 기사 빼고 회사 기사 우선, 7일 안 기사만 |
| `analysis/pickReturns.ts` | [오늘의 후보] 고른 뒤 3·5거래일 수익률(종가·다음 날 시가 기준)과 지수 비교 |
| `services/screener.ts` | [오늘의 후보] 장 마감 시세 저장(`recordMarketDay`) → 감별(`runScreener`) → 사후 수익률·아침 재확인 · 화면용 `getScreener` |
| `repo/screener.ts` | 감별기 테이블(일별 시세·테마 통계·흐름·실적표·결과·후보) 읽기·쓰기, 인메모리 폴백 |
| `adapters/marketIndex.ts` | 코스피·코스닥 일별 지수 (`fetchIndexDays`) |
| `adapters/marketData.ts › parseMobileStockQuotes`, `fetchTopListQuotes` | 네이버 모바일 시세 목록 파싱(테마 소속·순위 공용), 거래 상위·상승 상위 4개 목록 |
| `adapters/upstream.ts` | `fetchWithTimeout`, `UpstreamError`, `noticeOf`(외부 오류 → 한국어 안내) |
| `adapters/dartCommon.ts` | DART 공통 호출·원문 링크·고유번호 목록 |
| `adapters/env.ts` | API 키 읽기(`cleanEnv`, `dartApiKey`, `geminiApiKeys`…) |
| `net/safeFetch.ts` | 외부 기사 HTML 안전하게 받기 (SSRF 방어) |
| `net/rateLimit.ts` | AI 요청 속도 제한 (`guardAiRequest`) |
| `net/timing.ts` | `timed`/`withTiming` (Server-Timing 헤더) |

---

## 6. 확인 방법

```bash
npm run lint   # ESLint
npm test       # Vitest (tests/*.test.ts — lib/analysis 등 순수 함수)
npm run build  # Next.js 빌드 (타입 검사 포함)
```
