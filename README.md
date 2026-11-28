# 📈 주식 도우미 (stock-helper)

국내 주식(코스피·코스닥) 단기 매매용 **3초 요약 → 클릭 시 상세** 대시보드입니다. 전체 명세는 `SPEC.md`(작업지시서)를 따릅니다.

## 현재 단계: Phase 1

| 구현됨 (Phase 1) | 자리만 준비됨 |
| --- | --- |
| Next.js(App Router, TS) + Tailwind 세팅 | 이슈·뉴스 / 재무 체크 (Phase 2) |
| Supabase 마이그레이션 + 대표 종목 30개 시드 | 시장 히트맵 / 거래대금 상위 / 차트 분석 (Phase 3) |
| 반응형 2단 분할(≥900px) / 1단 + 서랍(<900px) | 아침 브리핑 배치, PWA, 배포 (Phase 4) |
| 큰 글씨(16↔19px) · 다크모드 토글 | |
| 4자리 PIN 동기화 + 종목 검색 + 관심종목 CRUD(최대 15개) | |

Phase 2~4 API(`/api/heatmap`, `/api/briefing/today`, `/api/stocks/[code]/{issue,financials,chart}`)는 현재 `501 NOT_IMPLEMENTED`를 돌려줍니다. 타입은 `src/types/`, 어댑터 인터페이스는 `src/lib/adapters/`에 있습니다.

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

## API (Phase 1)
| 메서드 | 경로 | 설명 |
| --- | --- | --- |
| GET | `/api/stocks/search?q=삼성` | 종목명·코드 부분 일치 (최대 10건) |
| GET | `/api/watchlist` | 내 관심종목 (헤더 `x-user-pin-hash` 필수) |
| POST | `/api/watchlist` body `{ "stock_code": "005930" }` | 추가 (중복 409, 15개 초과 409) |
| DELETE | `/api/watchlist?code=005930` | 삭제 |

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
│   ├── adapters/        # [Phase 2~3] marketData, opendart, naverNews, gemini 인터페이스
│   ├── analysis/        # [Phase 2~3] 신호등·지표·지지저항·캔들 시그니처
│   └── data/            # 시드 종목, 예시 브리핑
└── types/               # 도메인 공용 타입
supabase/
├── migrations/001_init.sql
└── seed.sql
```
