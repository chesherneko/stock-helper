# 📈 주식 도우미 (stock-helper)

국내 주식(코스피·코스닥) 단기 매매용 **3초 요약 → 클릭 시 상세** 대시보드입니다. 전체 명세는 `SPEC.md`(Phase 1~4)와 `SPEC_EXTENSION.md`(Phase 5~7 확장)를 따릅니다.

## 현재 단계: Phase 5 (확장 1단계)

| 단계 | 구현 내용 |
| --- | --- |
| **Phase 1** | Next.js + Tailwind, Supabase 스키마·시드, 반응형 2단/서랍, 큰 글씨·다크모드, PIN 관심종목 |
| **Phase 2** | DART corpCode 매핑(`npm run seed:dart`), `[이슈·뉴스]`(구글 뉴스 RSS + DART 7일 공시 + Gemini 요약, 10분 캐시, 기사 읽기 모드), `[재무 체크]`(CFS→OFS 폴백 + 코드 신호등 + Gemini 2줄 해설, 14일 캐시) |
| **Phase 3** | `[오늘 돈 몰리는 곳]`, `[차트 분석]`(Lightweight Charts v5 + 4종 프리셋 + 1줄 해설, LLM 미사용) |
| **Phase 4** | 아침 1분 브리핑 배치(GitHub Actions 평일 08:15 KST), 상단 브리핑 바 실데이터, PWA(홈 화면 추가), Vercel 배포 |
| **Phase 5** | 관심종목·상세 헤더 현재가, KIND 업종 기반 섹터 자동 분류 + `seed_sectors.sql`, AI 라우트 PIN 확인·요청 제한, `/api/health/keys` 관리자 잠금, 영문 섞인 종목코드(예: `0004V0`) 지원 |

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
| GET | `/api/stocks/quotes?codes=005930,000660` | 현재가·등락률 (최대 15개, 시장 스냅샷 → 없으면 네이버 개별 시세 90초 캐시) |
| GET | `/api/stocks/005930/issue?force=false` | 뉴스·공시 요약 (10분 캐시, `force=true`로 새로고침 — PIN 헤더 필요) |
| GET | `/api/stocks/005930/financials?force=false` | 재무 신호등·표·2줄 해설 (14일 캐시, `force=true`는 PIN 헤더 필요) |
| GET | `/api/news/read?url=기사주소` | 읽기 모드 본문 추출 (저장·캐시 안 함) |
| GET | `/api/briefing/today` | 가장 최근 아침 브리핑 1건 + `briefing_date`·`is_today` (비어 있으면 빈 상태 안내) |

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
- `custom_sector` 보존 규칙(Phase 5): 기존 값이 `'기타'`가 아니면(직접 넣었거나 `seed.sql`·`seed_sectors.sql`로 맞춘 값) 그대로 둡니다. `'기타'`이거나 새 종목일 때만 KIND **업종·주요제품**으로 자동 분류해 넣습니다(`mapKindIndustryToSector`, 13개 섹터).
- `stock_name`은 KIND 회사명(예: SK하이닉스)으로 맞춰집니다.
- KIND 다운로드가 실패하면 자동으로 `--no-market` 방식으로 바뀌어요. 기존 행은 원래 시장 값을 유지하고 새 종목만 `'UNKNOWN'`으로 들어가며, 이때는 `supabase/migrations/002_market_unknown.sql`을 먼저 한 번 실행해야 해요. 다음에 정상 실행하면 코스피·코스닥으로 고쳐집니다.
- 매핑을 아직 안 돌렸거나 데모 모드여도, 종목을 열 때 corpCode.xml로 고유번호를 찾아 채웁니다.

### 뉴스 읽기 모드
- [핵심 뉴스]에서 제목을 누르면 `GET /api/news/read?url=...`가 그 순간 원문을 가져와 Readability로 본문만 뽑아 아래에서 올라오는 기사 카드(`NewsReaderSheet`)에 보여줘요. [공시·테마 레이더 › 키워드 뉴스]도 같은 카드를 씁니다. 오른쪽 ↗ 버튼은 원문을 새 창으로 엽니다.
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
폴더별 역할과 **여러 곳에서 다시 쓰는 공용 컴포넌트·모듈 목록**은 [ARCHITECTURE.md](./ARCHITECTURE.md)에 정리해 두었어요. 새 기능을 만들 때는 먼저 그 문서에서 쓸 수 있는 조각이 있는지 확인하세요.

## Phase 3: 시장 스냅샷 / 차트 분석

| GET | 경로 | 설명 |
| --- | --- | --- |
| GET | `/api/market?market=ALL\|KOSPI\|KOSDAQ&force=false` | 상위 100종목 + 거래대금 순위 (`heatmap_cache` 2분, 테이블 이름은 예전 그대로) |
| GET | `/api/stocks/005930/chart?preset=ma\|sr\|bb\|candle\|none` | 최근 6개월 일봉 + 프리셋 오버레이 + 항목별 해설 (서버 메모리 5분) |
| GET | `/api/stocks/005930/chart/ai` | AI 쉬운 해설 3줄 (같은 일봉 기준 30분 보관, PIN 헤더 필요) |

- **요청 수:** 시장 스냅샷은 네이버 금융 시장 목록만 씁니다 — 코스피·코스닥 × (시가총액 상위 100, 거래량 상위 100 — 모두 `m.stock.naver.com` 순위 목록) = **한 번에 4회**. 받은 목록으로 전체·코스피·코스닥 결과를 모두 만들어 저장하므로 필터를 바꿔도 다시 받지 않아요. `force=true`도 30초 안에는 다시 받지 않습니다. 일봉은 종목당 네이버 1회(실패 시 Yahoo `.KS`/`.KQ`).
- 모든 외부 요청은 10초 타임아웃. 시세가 실패하면 마지막 정상 결과를 "이전 시세" 안내와 함께 보여주고, 처음부터 실패하면 503 + 한국어 안내.
- 섹터는 `stock_master.custom_sector`로 붙이며 미등록 종목은 `기타`. `npm run seed:dart`가 KIND 업종으로 자동 분류하고, 거래대금 상위 대표 종목은 `supabase/seed_sectors.sql`로 정확히 맞춥니다.
- 이동평균·볼린저·지지저항·매물대·캔들 패턴·1줄 해설은 `src/lib/analysis/`의 TypeScript 코드로만 계산합니다(Gemini 호출 없음).
- **AI 쉬운 해설:** 4가지 프리셋의 계산 결과를 사실 문장으로 만들어 Gemini에 넘기고, 쉬운 말 3줄로 풀어 쓰게 합니다. 해설에 사실 문장에 없는 숫자가 나오면 버리고 다시 요청하며, 예측·매매 추천은 하지 않도록 지시합니다. `GEMINI_API_KEY`가 없으면 안내만 보여요.

## Phase 4: 아침 1분 브리핑 / PWA / 배포

### 아침 브리핑이 만들어지는 방식
- `npm run briefing:generate` (`scripts/generate-morning-briefing.ts`)
  1. **지표(코드 수집):** Yahoo Finance 차트 API로 다우(`^DJI`)·S&P500(`^GSPC`)·나스닥(`^IXIC`)·필라델피아 반도체(`^SOX`)·원/달러(`KRW=X`)의 직전 종가와 전일 대비 등락률을 받습니다. 요청마다 10초 제한, 일부가 실패하면 빼고 진행하고 5개 모두 실패하면 저장하지 않고 끝냅니다.
  2. **뉴스:** 구글 뉴스 RSS로 `뉴욕증시 마감`·`국내증시 개장 전망`·`반도체 환율`(최근 1일, 각 8건)을 받아 제목 중복을 없앱니다. 명세의 네이버 뉴스 API는 약관상 결과를 AI에 넣을 수 없어 쓰지 않으며, 네이버 키도 필요 없습니다.
  3. **Gemini:** 분위기 등급(`POSITIVE`/`NEUTRAL`/`CAUTION`), 45자 1줄 요약, 환율 한 줄, 테마 3개, 상세 3~5줄만 JSON으로 씁니다. 지표·뉴스 제목에 없는 숫자를 쓰거나 환율 수치가 빠지면 버리고 다시 요청합니다. 끝내 실패하면 코드가 수치만으로 기본 문장을 만들어 저장합니다(그날 AI 브리핑이 이미 있으면 덮어쓰지 않음).
  4. `briefing_date`는 **한국 시간(Asia/Seoul)** 날짜로 계산해 `morning_briefings`에 upsert합니다. 화면의 지수·환율 숫자는 1번에서 받은 값 그대로입니다.
- `npm run briefing:generate -- --dry-run` 은 DB에 쓰지 않고 결과 JSON만 출력합니다.
- 상단 바는 `/api/briefing/today`로 가장 최근 1건을 보여 주므로, 주말이나 08:15 전에도 직전 브리핑이 `MM/DD 기준`으로 표시됩니다.

### ① 로컬 실행
```bash
npm install
cp .env.example .env.local      # Supabase·Gemini 값 입력
npm run dev                     # http://localhost:3000
npm run briefing:generate -- --dry-run   # 브리핑 미리보기 (DB 저장 안 함)
npm run briefing:generate                # 실제 저장 → 새로고침하면 상단 바에 표시
```

### ② GitHub Actions Secrets (저장소 → Settings → Secrets and variables → Actions)
| 이름 | 필수 | 설명 |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | ✅ | Supabase 프로젝트 주소 |
| `SUPABASE_SERVICE_ROLE_KEY` | ✅ | Supabase service_role 키 (DB 쓰기용) |
| `GEMINI_API_KEY` | ✅ | Gemini API 키 (없으면 수치만 저장) |
| `GEMINI_API_KEY_2` | 선택 | 예비 키 |
| `GEMINI_MODEL` / `GEMINI_FALLBACK_MODEL` | 선택 | 비우면 `gemini-3.5-flash` → `gemini-3.5-flash-lite` |

- 워크플로: `.github/workflows/morning-briefing.yml`, cron `15 23 * * 0-4`(UTC) = 평일 08:15 KST. GitHub 스케줄은 혼잡하면 몇 분~수십 분 늦게 시작될 수 있습니다.
- 처음 한 번은 Actions 탭 → **아침 1분 브리핑** → **Run workflow**로 수동 실행해 확인하세요. 스케줄 실행은 기본 브랜치(main)의 워크플로만 동작합니다.

### ③ Vercel 배포
1. [vercel.com](https://vercel.com) → **Add New → Project** → 이 GitHub 저장소 Import (Framework: Next.js, 설정 그대로)
2. **Environment Variables**에 `.env.local`과 같은 값 등록: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `OPENDART_API_KEY`, `GEMINI_API_KEY`(선택 `GEMINI_API_KEY_2`, `GEMINI_MODEL`, `GEMINI_FALLBACK_MODEL`), `ADMIN_HEALTH_SECRET`(키 확인 페이지용)
3. **Deploy** → 이후 main에 push할 때마다 자동 배포. 환경 변수를 바꾸면 Deployments에서 **Redeploy** 해야 반영됩니다.
- 모든 API Route는 `dynamic = "force-dynamic"` + `Cache-Control: no-store`라 빌드 때 미리 렌더링되지 않고, Gemini를 부르는 Route는 `maxDuration` 60초입니다(Vercel Hobby 한도 안).
- 함수 지역은 `vercel.json`의 `"regions": ["icn1"]`(서울)이에요. 네이버·DART·Supabase가 모두 한국에 있어 왕복 시간이 줄어요. Supabase 프로젝트도 서울(ap-northeast-2) 지역이면 가장 빨라요.

### 종목 상세 로딩 속도
- **단계별 시간 보기:** 상세 API(`issue`·`overview`·`financials`·`chart`) 응답에 `Server-Timing` 헤더가 붙어요. 브라우저 개발자 도구 → Network → 요청 선택 → Timing 탭에서 `db_stock`·`google_news`·`gemini` 같은 단계별 시간이 보이고, 서버 로그에도 `[timing] issue 005930 4210ms ...` 한 줄이 남아요.
- **뉴스·공시 2단계:** 화면은 먼저 `?stage=quick`으로 기사·공시 목록과 기본 정리를 받아 그리고, 이어서 AI 요약을 받아 바꿔 끼워요. 뉴스·공시 원자료는 서버 메모리에 2분 보관해 두 번째 요청이 다시 받지 않아요.
- **Gemini 생각 단계:** 재무 2줄 해설만 낮춰요(Gemini 3 계열 `thinkingLevel: low`, 2.5 Flash `thinkingBudget: 0`). 뉴스·공시 요약은 기사별 판정이 들어가 모델 기본값 그대로예요. 재무도 기본값으로 두려면 `GEMINI_THINKING=default`.
- **종목표 서버 보관:** 종목 한 건 조회(`stock_master`)는 서버 메모리에 6시간 보관하고, 동시에 온 같은 종목 조회는 1번으로 합쳐요. Supabase가 서울이 아닌 지역(예: ap-south-1 뭄바이)이면 특히 도움이 돼요.
- **브라우저 캐시:** 시세 정보 1분, 뉴스·공시 5분, 재무 30분 동안 다시 묻지 않고 바로 보여 줘요(지나면 보여 주면서 뒤에서 새로 받음). 종목을 고르면 [종목 정보] 탭의 재무도 뒤에서 미리 받아 둬요.

### ④ 태블릿·PC 홈 화면에 추가
- **iPad / iPhone (Safari):** 공유 버튼 → **홈 화면에 추가** → 아이콘을 누르면 주소창 없는 독립 창으로 열립니다.
- **안드로이드 태블릿 (Chrome):** 오른쪽 위 ⋮ → **홈 화면에 추가** 또는 **앱 설치**.
- **PC (Chrome·Edge):** 주소창 오른쪽의 **앱 설치** 아이콘(⊕) 또는 ⋮ → **앱 설치** → 작업 표시줄에 고정.
- 오프라인 캐시(Service Worker)는 일부러 넣지 않았습니다. 시세가 오래된 캐시에 갇히지 않고, 열 때마다 최신 값을 받습니다.

## 새 기능 공지 (매일 08:00)

전날 08:00 ~ 오늘 08:00(KST)에 main 에 합쳐진 변경을 모아, 그날 처음 들어왔을 때 **[새로 추가된 기능]** 창을 한 번 띄워요.

- `npm run notes:generate` (`scripts/generate-release-notes.ts`, 워크플로 **새 기능 공지**)
  1. 커밋 제목 접두어로 코드가 나눠요: `feat` → 새 기능, `fix`·`perf` → 맨 아래 "자잘한 수정"에 한데 모음, `refactor`·`ci`·`docs` 등 → 화면에서 달라지는 게 없어 뺌.
  2. Gemini 가 사용자용 짧은 문장으로 다듬어요(같은 기능을 이어서 손본 건 하나로 합침). 실패하면 커밋 제목 그대로 저장.
  3. `release_notes` 에 날짜별 1행 저장. **새 기능이 없던 날은 공지가 뜨지 않아요** (기록만 남겨 다음 날 시작 시각으로 씀).
- 화면은 `/api/notices`(최근 7일)에서 이 기기가 아직 안 본 공지만 보여 주고, [확인했어요]를 누르면 다시 뜨지 않아요. 며칠 안 들어오셨으면 안 본 날 것을 모아서 한 번에 보여 줘요. "봤음"은 기기(브라우저)마다 따로 기억해요.
- `npm run notes:generate -- --dry-run` 은 DB 에 쓰지 않고 결과만 출력해요.

처음 한 번 설정:
1. Supabase SQL Editor 에서 `supabase/migrations/007_release_notes.sql` 실행
2. cron-job.org 에 아침 브리핑과 같은 방식으로 **매일 08:00 (Asia/Seoul)** 작업을 하나 더 추가: `POST https://api.github.com/repos/<소유자>/<저장소>/actions/workflows/release-notes.yml/dispatches`, 본문 `{"ref":"main"}` (헤더는 브리핑 작업과 같음). GitHub 자체 예약(08:05·08:30)은 받침이라, 외부 예약이 이미 돌았으면 건너뛰어요.
   GitHub Secrets 는 브리핑과 같은 값(`NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`)을 그대로 써요.

## 문의 버튼
상단 **문의** 버튼으로 쓴 글을 관리자 메일로 보내고, Supabase `feedback` 테이블에도 남깁니다(메일이 실패해도 글은 남음).
1. Supabase SQL Editor에서 `supabase/migrations/003_feedback.sql` 실행
2. [resend.com](https://resend.com) 가입 → API Keys → 키 발급
3. Vercel 환경 변수에 `RESEND_API_KEY`, `FEEDBACK_TO_EMAIL`(Resend 가입 이메일) 추가 → Redeploy
- 받는 주소는 공개 저장소에 남지 않도록 환경 변수로만 둡니다. 같은 IP는 10분에 5번까지 보낼 수 있어요.

## Phase 5: 현재가 / 섹터 정리 / 최소 보안
### 현재가
- `[내 관심종목]` 각 줄 오른쪽과 상세 화면 종목명 옆에 현재가(콤마)와 등락률이 나옵니다.
- 시장 스냅샷(`heatmap_cache`, 2분)에 있는 종목은 외부 요청 없이 그 값을 쓰고, 없는 종목만 네이버 모바일 시세로 보충합니다(동시에 5건, 10초 타임아웃, 서버 메모리 90초). 받지 못한 종목은 "시세 없음"으로만 표시돼요.

### 섹터 정리
1. `npm run seed:dart` → KIND 업종·주요제품으로 `'기타'`인 종목을 자동 분류
2. Supabase SQL Editor에서 `supabase/seed_sectors.sql` 실행 → 대표 종목(HBM 장비, 변압기·전선, 협동로봇, 방산, 2차전지 소재, 플랫폼 등) 섹터를 손으로 확인한 값으로 고정
- 섹터 13개: 반도체, 2차전지, 바이오, 방산·조선, 전력·로봇, 자동차, 금융·지주, 엔터·플랫폼, IT·통신, 철강·화학·소재, 건설·기계, 유통·소비재, 기타

### 최소 보안
- Gemini를 부르는 요청(`/api/news/summary`, `/api/stocks/[code]/chart/ai`, `issue?force=true`, `financials?force=true`)은 올바른 형식의 `x-user-pin-hash` 헤더가 있어야 하고, 같은 IP는 10분에 30번까지만 받습니다(`src/lib/net/rateLimit.ts`, 문의 버튼 제한도 같은 유틸).
- `/api/health/keys`는 관리자 전용입니다. 헤더 `x-admin-secret`이 `ADMIN_HEALTH_SECRET`과 같을 때만 열리고, 아니면 404예요. 개발 서버에서 `localhost`로 열 때는 헤더 없이 열립니다. 응답에는 키 값·앞부분·길이 없이 들어 있는지와 Google 확인 결과만 나옵니다.

```powershell
curl.exe -H "x-admin-secret: 내비밀값" https://내도메인/api/health/keys
```

### 영문 섞인 종목코드
2024년 이후 신규 상장 종목은 `0004V0`처럼 영문이 섞인 코드를 받습니다. 종목코드 검사는 모두 `/^[0-9A-Z]{6}$/`(대문자로 맞춘 뒤)로 통일했어요(`src/lib/stockCode.ts`).

## 오늘의 후보 (2번째 메인 탭, 종목 감별기)

추천기가 아니라 **지뢰를 거르는 1차 감별기**예요. 장 마감 뒤 테마 종목 전체(약 2,400개)를 코드 규칙으로 걸러, 남은 종목 몇 개와 "주의할 점"을 보여 줘요.
숫자 판단은 모두 `src/lib/analysis/`(screenerRules·themeFlow·marketLight)가 하고, Gemini 는 코드가 고른 종목의 설명 문장만 만들어요 (숫자는 근거에 있는 것만 통과).

1. 시장 신호등(코스피·코스닥 지수) → 후보 수 상한 초록 8 · 노랑 5 · 빨강 3
2. 1단계 컷: 거래대금 100억↑, 시총 1,000억↑, 오늘 −3%~+20%, 거래정지·우선주·스팩 제외 → 거래 활력 25 + 테마 20 + 실적 20 로 40개
3. 2단계 차트(일봉 80일): 거래량·이격도·윗꼬리·정배열 35점, 과열(이격 30%↑, 5일 40%↑) 탈락
4. 3단계 공시(DART 180일): 유상증자·CB/BW·리픽싱·전환청구 등 물량 부담, 위험 공시 탈락 · 분기 적자 확인
5. 최종 60점↑, 테마당 2종목, 후발주 칸 1~2개

| GET | 경로 | 설명 |
| --- | --- | --- |
| GET | `/api/screener` | 마지막 감별 결과 (외부 요청 0회) |

1. Supabase SQL Editor 에서 `supabase/migrations/009_screener.sql` 실행
2. Actions → **3년 고성장주 스크리닝** → Run workflow 한 번 (실적표 `stock_fundamentals` 첫 채우기. 로컬은 `npm run radar:growth`)
3. Actions → **오늘의 후보 (장 마감 정리)** 가 평일 20:15·21:30 KST 에 돌아요 (그날 결과가 있으면 두 번째는 건너뜀). 수동: `npm run screener:run -- --force`
4. 테마 흐름은 5거래일이 쌓이기 전까지 "관찰 중"(테마 점수 10점)으로 보여요. 아침 브리핑이 밤사이 공시를 다시 확인해 후보에 주의 문구를 붙여요.

## 테마 순위 (메인 탭)

15% 넘게 오른 종목을 네이버 증권 테마(`m.stock.naver.com/api/stocks/theme`, 약 265개)로 묶어, 종목이 많은 테마부터 보여 줘요 (2종목 이상, 상위 10개 + 더 보기). 한 종목이 여러 테마에 있으면 테마마다 한 번씩 셉니다. Gemini 는 쓰지 않아요.

| GET | 경로 | 설명 |
| --- | --- | --- |
| GET | `/api/themes/rank?day=today\|prev&force=false` | today: 상승률 순위 × 테마 소속표 (2분 캐시) · prev: 저장된 지난 거래일 장 마감 순위 (외부 요청 0회) |

1. Supabase SQL Editor 에서 `supabase/migrations/008_theme_rank.sql` 실행
2. Actions → **아침 1분 브리핑** → Run workflow 한 번 (테마 소속표 `stock_themes` 첫 채우기). 이후 평일 아침마다 자동 갱신
3. 로컬에서는 `npm run themes:sync` 로 소속표 갱신 + 전일 순위 저장만 따로 돌릴 수 있어요

전일 순위는 장중에는 네이버에서 다시 받을 수 없어서 미리 저장해 둬요. 네이버 시세는 정규장 뒤에도 넥스트레이드 애프터마켓(~20:00)으로 바뀌므로, 20:05 이후 값만 확정으로 보고 `theme_rank_daily` 에 저장해요 (확정 전 값은 덮어씀, 30일 보관). 평일 20:15 Actions **오늘의 후보 (장 마감 정리)** 가 매일 한 번 확실히 저장합니다.

## 공시·테마 레이더 (메인 탭)

`SPEC_RADAR.md` 기준. DART 공시 레이더(칩: 3년 고성장주 · 조 단위 계약 등) · 키워드 뉴스(이재명·트럼프·젠슨황·애플·아마존·빅파마 + 단독·데이터센터·조단위 계약·기술이전·비만).
주제 키워드 5개는 제목에 상장 종목 이름이 있어야 보여 주고, 키워드별 검색어·인정/제외 규칙은 `src/lib/analysis/keywordNews.ts` 에 있어요.
[3년 고성장주] 칩은 오늘/전일 레이더 공시 가운데 월 배치로 고른 고성장주의 공시만 골라 보여 줘요 (추가 DART 호출 없음).

1. Supabase SQL Editor 에서 `supabase/migrations/005_radar.sql`, `006_keyword_news_more.sql` 차례로 실행
2. GitHub Secrets 에 `OPENDART_API_KEY` 가 있는지 확인 (아침 브리핑 워크플로가 전일 공시 스캔에도 씀)
3. Actions → **3년 고성장주 스크리닝** → Run workflow (이후 매월 1일·실적 시즌 자동)
4. 필요하면 로컬에서 `npm run radar:sync` (전일 공시 + 키워드 뉴스만), `npm run radar:growth -- --dry-run`

Open DART IP 차단 방지: 모든 레이더 DART 요청은 `src/lib/adapters/dartRateLimiter.ts`(동시성 2·250ms, 배치는 1·400ms)를 거치고,
status 020·HTTP 429/403 이 오면 즉시 멈춘 뒤 1시간 쉽니다(`radar_meta.dart_breaker`). 화면 요청 1번에 원문은 최대 15건·20초,
오늘 공시는 3분 쿨다운, 스캔 커서·락은 모두 DB(`dart_radar_scans`)에 둡니다.
AI 해설(Gemini)은 그날 대기열을 다 훑은 뒤에만, 해설 없는 공시를 최대 20건씩 묶어 1번 보내고 같은 날짜는 10분에 한 번만 부릅니다.
