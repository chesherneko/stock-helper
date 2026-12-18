/**
 * [Phase 4] 아침 1분 브리핑 생성 (GitHub Actions 평일 08:15 KST 자동 실행, 로컬 수동 실행 가능).
 *
 *   npm run briefing:generate                # 수집 → Gemini 요약 → Supabase morning_briefings upsert
 *   npm run briefing:generate -- --dry-run   # DB 에 쓰지 않고 결과 JSON 만 출력
 *
 * 1) Yahoo Finance 로 다우·S&P500·나스닥·필라델피아 반도체·원/달러 환율의 직전 종가와 등락률 수집 (각 10초 제한)
 *    → 일부가 실패해도 나머지로 진행. 5개 모두 실패하면 아무것도 저장하지 않고 종료 코드 1.
 * 2) 구글 뉴스 RSS 로 간밤 시장 뉴스 제목 수집 (쿼리 3개 × 8건, 중복 제거)
 *    [Phase 7] 전일 상승 상위 후보(코스피·코스닥 각 30종목)의 시간외 단일가를 받아 강세 TOP 5 계산.
 *    실패해도 브리핑은 그대로 만들고 after_hours_top: [] 로 저장합니다.
 * 3) Gemini 는 분위기 등급·1줄 요약·환율 해석·테마 3개·상세 3~5줄만 JSON 으로 생성
 *    (수치는 코드 값 그대로 저장. 입력에 없는 숫자를 쓰면 버리고 다시 요청)
 *    Gemini 가 끝내 실패하면 코드 기본 문장으로 저장 (오늘 AI 브리핑이 이미 있으면 덮어쓰지 않음)
 * 4) briefing_date = 한국 시간(Asia/Seoul) 기준 날짜로 upsert
 *    예약 실행(schedule)은 오늘 브리핑이 이미 있으면 아무것도 하지 않고 끝냅니다 (늦게 돈 실행이 덮어쓰지 않도록).
 *
 * 5) [공시·테마 레이더] 브리핑 뒤에 직전 평일 DART 공시 전수 스캔 + 키워드 뉴스 1회 갱신 (실패해도 무시)
 *    npm run radar:sync 로 이 단계만 따로 돌릴 수 있어요 (--radar-only).
 *
 * 6) [테마 순위] 네이버 테마 소속표(약 270회 요청)를 새로 받아 stock_themes 교체 →
 *    장 시작 전 상승률 순위(= 지난 거래일 마감)로 테마 순위를 계산해 theme_rank_daily 에 없으면 저장 (실패해도 무시)
 *    npm run themes:sync 로 이 단계만 따로 돌릴 수 있어요 (--themes-only).
 *
 * 7) [오늘의 후보] 어제 저녁 후보에 밤사이 악재 공시가 나왔는지 다시 확인해 주의 문구를 붙임 (실패해도 무시)
 *
 * 필요한 환경 변수: NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, GEMINI_API_KEY (선택 GEMINI_MODEL, GEMINI_FALLBACK_MODEL)
 *   레이더 단계는 OPENDART_API_KEY 도 필요 (없으면 공시 스캔만 건너뜀)
 * server-only 모듈을 함께 쓰므로 package.json 에서 tsx --conditions=react-server 로 실행합니다.
 */
import { loadEnvConfig } from "@next/env";
import { createClient } from "@supabase/supabase-js";

loadEnvConfig(process.cwd());

const DRY_RUN = process.argv.includes("--dry-run");
const RADAR_ONLY = process.argv.includes("--radar-only");
const THEMES_ONLY = process.argv.includes("--themes-only");
const IN_ACTIONS = process.env.GITHUB_ACTIONS === "true";
const DB_TIMEOUT_MS = 10_000;

function warn(msg: string) {
  console.warn(IN_ACTIONS ? `::warning::${msg}` : `⚠️  ${msg}`);
}
function fail(msg: string): never {
  console.error(IN_ACTIONS ? `::error::${msg}` : `❌ ${msg}`);
  process.exit(1);
}
function envValue(name: string): string {
  const v = (process.env[name] ?? "").trim();
  return v && !v.includes("your-") ? v : "";
}

async function makeBriefing() {
  // env 를 읽은 뒤에 불러와야 GEMINI_* 값이 반영됩니다.
  const { kstDate, kstTime } = await import("../src/lib/time/kst");
  const { fetchBriefingIndices, indexFact, FX_SYMBOL, BRIEFING_SYMBOLS } = await import("../src/lib/briefing/marketIndices");
  const { fetchBriefingNews } = await import("../src/lib/briefing/briefingNews");
  const { fallbackBriefingText, assembleBriefing } = await import("../src/lib/briefing/compose");
  const { generateBriefingText } = await import("../src/lib/adapters/gemini");
  const { fetchAfterHoursTop } = await import("../src/lib/briefing/afterHours");

  const now = new Date();
  const briefingDate = kstDate(now);
  console.log(`☀️  아침 브리핑 생성 — 기준일 ${briefingDate} (KST ${kstTime(now)})${DRY_RUN ? " [dry-run]" : ""}`);

  const supabaseUrl = envValue("NEXT_PUBLIC_SUPABASE_URL");
  const serviceKey = envValue("SUPABASE_SERVICE_ROLE_KEY");
  if (!DRY_RUN && (!supabaseUrl || !serviceKey)) {
    fail("NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY 가 없어 저장할 수 없어요. (--dry-run 으로는 확인 가능)");
  }

  const fetchWithTimeout: typeof fetch = (input, init) => {
    const timeout = AbortSignal.timeout(DB_TIMEOUT_MS);
    return fetch(input, { ...init, signal: init?.signal ? AbortSignal.any([init.signal, timeout]) : timeout });
  };
  const db = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: fetchWithTimeout },
  });

  // GitHub 예약 실행(schedule)은 몇 시간씩 늦게 돌기도 하고, 예약을 여러 번 걸어 두었으므로
  // 오늘 브리핑이 이미 있으면 건너뜁니다. (오후에 늦게 돈 실행이 아침 브리핑을 덮어쓰지 않도록)
  // 수동 실행·외부 알람(workflow_dispatch)은 그대로 새로 만듭니다.
  if (!DRY_RUN && process.env.GITHUB_EVENT_NAME === "schedule") {
    const { data: existing, error: existingError } = await db
      .from("morning_briefings")
      .select("briefing_date")
      .eq("briefing_date", briefingDate)
      .maybeSingle();
    if (existingError) {
      warn(`오늘 브리핑 확인 실패: ${existingError.message} → 그대로 생성해요`);
    } else if (existing) {
      console.log(`⏭️  오늘(${briefingDate}) 브리핑이 이미 있어 예약 실행은 건너뛰어요.`);
      return;
    }
  }

  // 1) 지표 + 2) 뉴스 + 시간외 (동시에). 시간외는 어떤 오류가 나도 [] 로 폴백
  const [idx, news, afterHours] = await Promise.all([
    fetchBriefingIndices(),
    fetchBriefingNews(),
    fetchAfterHoursTop().catch((err: unknown) => ({
      items: [],
      failures: [{ market: "전체", reason: err instanceof Error ? err.message : String(err) }],
      checked: 0,
    })),
  ]);
  for (const q of idx.quotes) console.log(`  📈 ${indexFact(q)}`);
  for (const f of idx.failures) warn(`${f.name}(${f.symbol}) 수집 실패: ${f.reason} → 빼고 진행`);
  if (idx.quotes.length === 0) fail(`지표 ${BRIEFING_SYMBOLS.length}개를 모두 받지 못해 저장하지 않고 끝냅니다.`);
  for (const f of news.failures) warn(`뉴스 "${f.query}" 수집 실패: ${f.reason}`);
  console.log(`  📰 뉴스 ${news.items.length}건 (중복 제거 후)`);
  for (const f of afterHours.failures) warn(`시간외 ${f.market} 수집 실패: ${f.reason} → 빼고 진행`);
  console.log(
    `  🌙 전일 시간외 강세 ${afterHours.items.length}종목 (후보 ${afterHours.checked}개 확인)` +
      (afterHours.items.length ? `: ${afterHours.items.map((i) => `${i.stock_name} +${i.change_rate.toFixed(2)}%`).join(", ")}` : ""),
  );

  // 3) Gemini 요약
  const fx = idx.quotes.find((q) => q.symbol === FX_SYMBOL) ?? null;
  let text;
  let aiGenerated = true;
  if (!envValue("GEMINI_API_KEY")) {
    warn("GEMINI_API_KEY 가 없어 AI 해설 없이 수치만 저장해요.");
    text = fallbackBriefingText(idx.quotes);
    aiGenerated = false;
  } else {
    try {
      text = await generateBriefingText({
        briefingDate,
        indexFacts: idx.quotes.map(indexFact),
        missing: idx.failures.map((f) => f.name),
        fxClose: fx?.close ?? null,
        news: news.items.map((n) => ({ title: n.title, press: n.press, published_at: n.published_at })),
      });
    } catch (err) {
      warn(`Gemini 요약 실패: ${err instanceof Error ? err.message : String(err)} → 코드 기본 문장으로 저장`);
      text = fallbackBriefingText(idx.quotes);
      aiGenerated = false;
    }
  }

  const briefing = assembleBriefing({
    briefingDate,
    text,
    indices: idx.quotes,
    aiGenerated,
    newsCount: news.items.length,
    afterHoursTop: afterHours.items,
    generatedAt: now,
  });

  if (DRY_RUN) {
    console.log(JSON.stringify(briefing, null, 2));
    console.log("✅ dry-run: DB 에는 저장하지 않았어요.");
    return;
  }

  // 4) Supabase upsert (briefing_date = KST)
  if (!aiGenerated) {
    const { data: existing } = await db
      .from("morning_briefings")
      .select("payload")
      .eq("briefing_date", briefingDate)
      .maybeSingle();
    if ((existing?.payload as { ai_generated?: boolean } | undefined)?.ai_generated) {
      warn("오늘 AI 브리핑이 이미 저장돼 있어 기본 문장으로 덮어쓰지 않았어요.");
      return;
    }
  }

  const { error } = await db
    .from("morning_briefings")
    .upsert({ briefing_date: briefingDate, payload: briefing, created_at: now.toISOString() }, { onConflict: "briefing_date" });
  if (error) fail(`Supabase 저장 실패: ${error.message}`);

  console.log(`  ${briefing.mood_level} · ${briefing.mood_one_line}`);
  console.log(`  환율: ${briefing.fx_summary}`);
  console.log(`  테마: ${briefing.hot_themes.join(", ") || "(없음)"}`);
  console.log(`✅ morning_briefings(${briefingDate}) 저장 완료${aiGenerated ? "" : " — AI 해설 없이 수치만"}`);
}

/**
 * [공시·테마 레이더] 직전 평일 DART 공시 전수 스캔 + 키워드 뉴스. 어떤 오류가 나도 브리핑 실행을 실패로 만들지 않습니다.
 * DART 요청은 앱과 같은 속도 제한기(동시성 2, 250ms)와 차단 신호 즉시 중단 규칙을 따릅니다.
 */
async function syncRadar() {
  if (DRY_RUN) return;
  if (!envValue("NEXT_PUBLIC_SUPABASE_URL") || !envValue("SUPABASE_SERVICE_ROLE_KEY")) {
    warn("Supabase 값이 없어 레이더 동기화를 건너뛰어요.");
    return;
  }
  try {
    const { syncPrevDayDart } = await import("../src/lib/services/radarDart");
    console.log(`  📡 전일 공시 레이더: ${await syncPrevDayDart()}`);
  } catch (err) {
    warn(`전일 공시 레이더 동기화 실패(무시): ${err instanceof Error ? err.message : String(err)}`);
  }
  try {
    const { syncKeywordNews } = await import("../src/lib/services/radarNews");
    console.log(`  📰 키워드 뉴스: ${await syncKeywordNews()}`);
  } catch (err) {
    warn(`키워드 뉴스 동기화 실패(무시): ${err instanceof Error ? err.message : String(err)}`);
  }
}

/** [테마 순위] 테마 소속표 갱신 + 지난 거래일 마감 순위 저장. 어떤 오류가 나도 실행을 실패로 만들지 않습니다. */
async function syncThemes() {
  if (DRY_RUN) return;
  if (!envValue("NEXT_PUBLIC_SUPABASE_URL") || !envValue("SUPABASE_SERVICE_ROLE_KEY")) {
    warn("Supabase 값이 없어 테마 순위 준비를 건너뛰어요.");
    return;
  }
  const { syncStockThemes, ensurePrevThemeRank } = await import("../src/lib/services/themeRank");
  try {
    console.log(`  🏷️  테마 소속표: ${await syncStockThemes(THEMES_ONLY)}`);
  } catch (err) {
    warn(`테마 소속표 갱신 실패(무시, 어제 표를 그대로 써요): ${err instanceof Error ? err.message : String(err)}`);
  }
  try {
    console.log(`  🏆 테마 순위: ${await ensurePrevThemeRank()}`);
  } catch (err) {
    warn(`테마 순위 저장 실패(무시): ${err instanceof Error ? err.message : String(err)}`);
  }
}

/** [오늘의 후보] 어제 저녁 후보에 밤사이 악재 공시가 나왔는지 다시 확인 (최대 8종목, 실패해도 무시) */
async function recheckScreener() {
  if (DRY_RUN || !envValue("NEXT_PUBLIC_SUPABASE_URL") || !envValue("SUPABASE_SERVICE_ROLE_KEY")) return;
  try {
    const { recheckOvernight } = await import("../src/lib/services/screener");
    console.log(`  🎯 오늘의 후보 재확인: ${await recheckOvernight()}`);
  } catch (err) {
    warn(`오늘의 후보 재확인 실패(무시): ${err instanceof Error ? err.message : String(err)}`);
  }
}

async function main() {
  if (THEMES_ONLY) return syncThemes();
  if (!RADAR_ONLY) await makeBriefing();
  await syncRadar();
  await syncThemes();
  await recheckScreener();
}

main().catch((err) => fail(err instanceof Error ? (err.stack ?? err.message) : String(err)));
