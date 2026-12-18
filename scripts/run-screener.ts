/**
 * [오늘의 후보] 종목 감별기 저녁 작업 (GitHub Actions 평일 20:15 KST, 로컬 수동 실행 가능).
 *
 *   npm run screener:run                       # 테마·시세 수집 → 테마 순위 저장 → 감별 → 사후 수익률
 *   npm run screener:run -- --force            # 그날 결과가 있어도 다시 감별
 *   npm run screener:run -- --date=2026-12-18  # 수집 없이 저장된 그날 시세로 다시 감별 (기준·코드 바꾼 뒤 확인용)
 *
 * 1) 네이버 테마 소속표 + 소속 종목 시세(약 270회, 30~40초) → stock_themes 교체, stock_daily_quotes·theme_daily_stats·theme_flow_daily 저장
 *    애프터마켓이 끝나기 전(20:05 전)이면 시세는 저장하지 않고 감별도 하지 않습니다.
 * 2) [테마 순위] 그날 장 마감 순위 저장 (예전 "테마 순위 장 마감 저장" 작업과 같은 일)
 * 3) 감별: 신호등(지수 4회) → 지뢰 컷 → 일봉 약 40회 → DART 약 15~30회 → 뉴스 최대 8회 → Gemini 1회 → screener_runs·screener_picks
 * 4) 3·5거래일이 지난 후보의 정규장 일봉 수익률 채우기 (종목당 1회)
 *
 * 필요한 환경 변수: NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (선택 OPENDART_API_KEY, GEMINI_API_KEY)
 * server-only 모듈을 함께 쓰므로 package.json 에서 tsx --conditions=react-server 로 실행합니다.
 */
import { loadEnvConfig } from "@next/env";

loadEnvConfig(process.cwd());

const FORCE = process.argv.includes("--force");
const DATE_ARG = process.argv.find((a) => a.startsWith("--date="))?.slice("--date=".length) ?? "";
const IN_ACTIONS = process.env.GITHUB_ACTIONS === "true";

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
const errText = (err: unknown) => (err instanceof Error ? (err.stack ?? err.message) : String(err));

async function main() {
  if (!envValue("NEXT_PUBLIC_SUPABASE_URL") || !envValue("SUPABASE_SERVICE_ROLE_KEY")) {
    fail("NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY 가 없어 저장할 수 없어요.");
  }
  const { collectMarketDay, runScreener, fillPickReturns } = await import("../src/lib/services/screener");
  const { ensurePrevThemeRank } = await import("../src/lib/services/themeRank");
  const { kstDate, kstTime } = await import("../src/lib/time/kst");
  const { readRun } = await import("../src/lib/repo/screener");
  console.log(`🔎 종목 감별기 — KST ${kstTime()}${FORCE ? " [force]" : ""}${DATE_ARG ? ` [date=${DATE_ARG}]` : ""}`);

  // 받침 예약 실행: 오늘 결과가 이미 있으면 테마 수집(약 270회)부터 건너뜀
  if (!FORCE && !DATE_ARG && process.env.GITHUB_EVENT_NAME === "schedule" && (await readRun(kstDate()))) {
    console.log(`⏭️  오늘(${kstDate()}) 결과가 이미 있어 예약 실행은 건너뛰어요.`);
    return;
  }

  let tradeDate = DATE_ARG;
  let universe;
  if (!DATE_ARG) {
    const { themes, market } = await collectMarketDay();
    console.log(`  🏷️  ${themes}`);
    if (!market) {
      warn("장 마감 값이 아직 확정되지 않아(20:05 전) 시세 저장과 감별을 건너뛰어요.");
      return;
    }
    console.log(`  📊 ${market.summary}`);
    tradeDate = market.trade_date;
    universe = market.universe;
  } else if (!/^\d{4}-\d{2}-\d{2}$/.test(DATE_ARG)) {
    fail("--date 는 YYYY-MM-DD 형식이어야 해요.");
  }

  try {
    console.log(`  🏆 테마 순위: ${await ensurePrevThemeRank()}`);
  } catch (err) {
    warn(`테마 순위 저장 실패(무시): ${errText(err)}`);
  }

  try {
    console.log(`  🎯 ${await runScreener(tradeDate, { force: FORCE || !!DATE_ARG, universe })}`);
  } catch (err) {
    fail(`감별 실패: ${errText(err)}`);
  }

  try {
    console.log(`  📈 사후 검증: ${await fillPickReturns()}`);
  } catch (err) {
    warn(`사후 검증 실패(무시): ${errText(err)}`);
  }
  console.log("✅ 끝");
}

main().catch((err) => fail(errText(err)));
