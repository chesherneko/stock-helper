/**
 * [공시·테마 레이더] 3년 연속 영업이익 +25% 고성장주 스크리닝 (SPEC_RADAR 3.3).
 *
 *   npm run radar:growth                 # 전 상장사 스크리닝 → Supabase high_growth_stocks 교체
 *   npm run radar:growth -- --dry-run    # DB 에 쓰지 않고 결과만 출력
 *   npm run radar:growth -- --year=2025  # 기준 사업연도 직접 지정
 *
 * Open DART IP 차단 방지
 *  - stock_master 코스피·코스닥 종목(corp_code 있는 것)을 10개씩 묶어 fnlttMultiAcnt.json 호출
 *    (2026-12 부터 DART 가 20개 남짓 넘는 묶음에 빈 응답만 보내서 100개 → 10개로 줄임)
 *  - 기준연도 묶음 ≈ 270회 + (최근 3개년으로 아직 후보인 회사만) 기준연도-1 묶음,
 *    동시성 2 + 요청 시작 간격 400ms. DART 가 느린 날(요청당 ~10초)엔 약 25분
 *  - status 020 · HTTP 429/403 이 오면 즉시 멈추고 DB 는 건드리지 않음 (지난번 결과 유지)
 *  - 점검 안내 HTML·빈 응답·5xx·시간 초과 같은 일시 오류는 묶음마다 최대 3번 다시 시도,
 *    그래도 안 되면 묶음을 반씩 쪼개 다시 묻고 끝내 안 되는 작은 묶음만 건너뜀 (전체 5% 넘으면 멈춤)
 *
 * 판정 (100% 코드, src/lib/analysis/highGrowth.ts)
 *  1) 연결(CFS) 우선, 없으면 개별(OFS) — 두 보고서는 같은 구분만 섞음
 *  2) 최근 4개 사업연도 영업이익이 모두 0 초과
 *  3) 3개 구간 성장률이 모두 +25% 이상
 * 통과 종목만 네이버 시가총액을 1건씩(200ms 간격) 받아 [시가총액순] 정렬에 씁니다.
 * [오늘의 후보] 같은 응답으로 전 종목의 최근 연도 영업이익·증가율·적자 여부를 stock_fundamentals 에도 저장합니다 (추가 호출 없음).
 *
 * 필요한 환경 변수: OPENDART_API_KEY, NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
 */
import { loadEnvConfig } from "@next/env";
import { createClient } from "@supabase/supabase-js";

loadEnvConfig(process.cwd());

const DRY_RUN = process.argv.includes("--dry-run");
const YEAR_ARG = Number(process.argv.find((a) => a.startsWith("--year="))?.slice("--year=".length));
const IN_ACTIONS = process.env.GITHUB_ACTIONS === "true";
const CHUNK = 10;
const DB_TIMEOUT_MS = 15_000;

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

interface StockRow {
  stock_code: string;
  corp_code: string;
  stock_name: string;
  market: string;
  custom_sector: string | null;
}

async function main() {
  const { DartRateLimiter, DartCircuitOpenError, dartLimitedJson, fetchSplittingOnError } = await import("../src/lib/adapters/dartRateLimiter");
  const { opProfitsByCorp, buildOpSeries, evaluateGrowth, defaultBaseYear, latestFundamental, needsEarlierYear } = await import("../src/lib/analysis/highGrowth");
  const { fetchNaverMarketCaps } = await import("../src/lib/adapters/marketData");
  type MultiAcntRow = import("../src/lib/analysis/highGrowth").MultiAcntRow;

  const dartKey = envValue("OPENDART_API_KEY");
  const url = envValue("NEXT_PUBLIC_SUPABASE_URL");
  const serviceKey = envValue("SUPABASE_SERVICE_ROLE_KEY");
  if (!dartKey) fail("OPENDART_API_KEY 가 없어요.");
  if (!url || !serviceKey) fail("NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY 가 없어 종목 목록을 읽을 수 없어요.");

  const fetchWithTimeout: typeof fetch = (input, init) => {
    const timeout = AbortSignal.timeout(DB_TIMEOUT_MS);
    return fetch(input, { ...init, signal: init?.signal ? AbortSignal.any([init.signal, timeout]) : timeout });
  };
  const db = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: fetchWithTimeout },
  });

  // 1) 상장사 목록
  const stocks: StockRow[] = [];
  for (let from = 0; from < 10_000; from += 1000) {
    const { data, error } = await db
      .from("stock_master")
      .select("stock_code, corp_code, stock_name, market, custom_sector")
      .in("market", ["KOSPI", "KOSDAQ"])
      .not("corp_code", "is", null)
      .order("stock_code")
      .range(from, from + 999);
    if (error) fail(`stock_master 조회 실패: ${error.message}`);
    stocks.push(...((data ?? []) as StockRow[]));
    if (!data || data.length < 1000) break;
  }
  const byCorp = new Map(stocks.filter((s) => /^\d{8}$/.test(s.corp_code)).map((s) => [s.corp_code, s]));
  const corpCodes = [...byCorp.keys()];
  if (!corpCodes.length) fail("corp_code 가 있는 종목이 없어요. 먼저 npm run seed:dart 를 실행해 주세요.");

  const kstNow = new Date(Date.now() + 9 * 3600_000);
  let baseYear = Number.isInteger(YEAR_ARG) && YEAR_ARG > 2000 ? YEAR_ARG : defaultBaseYear(kstNow.getUTCFullYear(), kstNow.getUTCMonth() + 1);
  const chunksOf = (codes: string[]) => {
    const out: string[][] = [];
    for (let i = 0; i < codes.length; i += CHUNK) out.push(codes.slice(i, i + CHUNK));
    return out;
  };
  console.log(`📈 고성장주 스크리닝 — 종목 ${corpCodes.length}개, 묶음 ${chunksOf(corpCodes).length}개, 기준 사업연도 ${baseYear}${DRY_RUN ? " [dry-run]" : ""}`);

  // 2) DART 다중회사 주요계정 (동시성 2, 요청 시작 간격 400ms)
  // 2026-12 부터 DART 가 10개 묶음에도 10초 가까이 걸려서, 2건씩 동시에 보내고 한 건 시간 제한을 30초로 늘림
  const limiter = new DartRateLimiter({ concurrency: 2, minIntervalMs: 400 });
  // 다시 시도해도 안 되는 묶음은 반으로 쪼개 다시 묻고(최소 3개), 그래도 안 되는 작은 묶음만 건너뜀.
  // 건너뛴 종목이 전체의 5%를 넘으면 DART 자체 문제로 보고 멈춤 (DB 는 그대로).
  const maxSkipped = Math.floor(corpCodes.length * 0.05);
  const fetchYear = async (year: number, codes: string[]): Promise<MultiAcntRow[]> => {
    const chunks = chunksOf(codes);
    const rows: MultiAcntRow[] = [];
    const skipped: string[] = [];
    let next = 0;
    let done = 0;
    const startedAt = Date.now();
    const worker = async () => {
      while (next < chunks.length) {
        const i = next++;
        const chunk = chunks[i];
        const label = `${year}년 ${i + 1}/${chunks.length} 묶음`;
        const got = await fetchSplittingOnError<MultiAcntRow>(
          chunk,
          async (part, depth) => {
            const json = await dartLimitedJson(limiter, dartKey, "fnlttMultiAcnt.json", {
              corp_code: part.join(","),
              bsns_year: String(year),
              reprt_code: "11011",
            }, {
              timeoutMs: 30_000,
              // 점검·과부하로 가끔 엉뚱한 응답이 오면 10초 → 30초 → 60초 뒤 다시 (쪼갠 묶음은 10초 뒤 1번만)
              // 요청 제한 신호는 재시도 없이 멈춤
              retries: depth === 0 ? 3 : 1,
              onRetry: (n, err) => {
                const why = err.cause instanceof Error ? err.cause.message : err.message;
                warn(`${label}${depth ? `(${part.length}개로 쪼갠 묶음)` : ""} — ${why} → ${n}번째 다시 시도`);
              },
            });
            return (json.list ?? []) as MultiAcntRow[];
          },
          {
            minSize: 3,
            maxSkipped: Math.max(0, maxSkipped - skipped.length),
            onSplit: (part) => warn(`${label} — ${part.length}개 묶음을 반으로 나눠 다시 물어봐요.`),
            onSkip: (part) => {
              const names = part.map((c) => byCorp.get(c)?.stock_name ?? c).join(", ");
              warn(`${label} — ${part.length}개 종목은 이번에 건너뛰어요: ${names}`);
            },
          },
        );
        rows.push(...got.rows);
        skipped.push(...got.skipped);
        done++;
        if (done % 50 === 0) console.log(`  · ${year}년 ${done}/${chunks.length} 묶음 (${Math.round((Date.now() - startedAt) / 1000)}초)`);
      }
    };
    await Promise.all([worker(), worker()]);
    if (skipped.length) warn(`${year}년 — DART 가 끝내 답하지 않은 ${skipped.length}개 종목은 빼고 판정했어요.`);
    return rows;
  };

  let latestRows: MultiAcntRow[];
  let previousRows: MultiAcntRow[];
  try {
    latestRows = await fetchYear(baseYear, corpCodes);
    const coverage = opProfitsByCorp(latestRows, baseYear).size / corpCodes.length;
    // 사업보고서가 아직 대부분 안 나왔으면(예: 4월 초) 한 해 앞을 기준으로 (연도를 직접 지정하면 그대로)
    if (coverage < 0.3 && !(Number.isInteger(YEAR_ARG) && YEAR_ARG > 2000)) {
      warn(`${baseYear}년 사업보고서가 ${Math.round(coverage * 100)}%만 있어 ${baseYear - 1}년을 기준으로 다시 봐요.`);
      baseYear -= 1;
      latestRows = await fetchYear(baseYear, corpCodes);
    }
    // 한 해 앞 보고서는 최근 3개년으로 이미 탈락이 확정되지 않은 회사만 물어봄 (호출 수를 크게 줄임)
    const latestByCorp = opProfitsByCorp(latestRows, baseYear);
    const needEarlier = corpCodes.filter((c) => needsEarlierYear(latestByCorp.get(c), baseYear));
    console.log(`  · ${baseYear - 1}년 보고서는 후보 ${needEarlier.length}개만 물어봐요.`);
    previousRows = needEarlier.length ? await fetchYear(baseYear - 1, needEarlier) : [];
  } catch (err) {
    if (err instanceof DartCircuitOpenError) {
      fail(`Open DART 가 요청 제한 신호(${err.reason})를 보내 바로 멈췄어요. DB 는 바꾸지 않았어요. 몇 시간 뒤 다시 실행해 주세요.`);
    }
    if (err instanceof Error && err.cause instanceof Error) {
      // 무엇이 왔는지 로그에 남김 (예: 점검 안내 HTML 앞부분)
      fail(`${err.message} (${err.cause.message}) DB 는 바꾸지 않았어요. 잠시 뒤 Actions 에서 다시 실행해 주세요.`);
    }
    throw err;
  }
  console.log(`  DART 요청 ${limiter.sent}회`);

  // 3) 판정
  const latest = opProfitsByCorp(latestRows, baseYear);
  const previous = opProfitsByCorp(previousRows, baseYear - 1);
  const now = new Date().toISOString();
  const qualified: Record<string, unknown>[] = [];
  /** [오늘의 후보] 전 종목 최근 연도 실적 (같은 응답, 추가 호출 없음) */
  const fundamentals: Record<string, unknown>[] = [];
  let withSeries = 0;
  for (const [corp, stock] of byCorp) {
    const fund = latestFundamental(latest.get(corp), previous.get(corp), baseYear);
    if (fund) fundamentals.push({ stock_code: stock.stock_code, base_year: baseYear, ...fund, updated_at: now });
    const series = buildOpSeries(corp, latest.get(corp), previous.get(corp), baseYear);
    if (!series) continue;
    withSeries++;
    const v = evaluateGrowth(series.op_profits);
    if (!v.qualified || v.cagr_pct === null) continue;
    qualified.push({
      stock_code: stock.stock_code,
      stock_name: stock.stock_name,
      market: stock.market,
      custom_sector: stock.custom_sector || "기타",
      base_year: baseYear,
      fs_div: series.fs_div,
      op_profits: series.op_profits,
      growth_rates: v.growth_rates,
      cagr_pct: v.cagr_pct,
      market_cap: null,
      updated_at: now,
    });
  }
  console.log(`  4개년 영업이익이 있는 종목 ${withSeries}개 → 통과 ${qualified.length}개`);

  // 4) 시가총액 (통과 종목만: 시가총액 순위 목록을 넘기며 찾고, 없는 것만 종목별 조회)
  let capOk = 0;
  try {
    const { caps, errors } = await fetchNaverMarketCaps(qualified.map((r) => String(r.stock_code)));
    for (const row of qualified) {
      const cap = caps.get(String(row.stock_code));
      if (cap) {
        row.market_cap = Math.round(cap);
        capOk++;
      }
    }
    if (errors.length) console.log(`  시가총액 받기 오류 (일부): ${errors.slice(0, 3).join(" / ")}`);
  } catch (err) {
    /* 시가총액은 덤: 실패하면 비워 둠 */
    console.log(`  시가총액 받기 실패: ${err instanceof Error ? err.message : String(err)}`);
  }
  console.log(`  시가총액 ${capOk}/${qualified.length}개 받음`);

  const top = [...qualified].sort((a, b) => Number(b.cagr_pct) - Number(a.cagr_pct)).slice(0, 10);
  for (const r of top) console.log(`   ${r.stock_name} (${r.stock_code}) 연평균 +${r.cagr_pct}% [${(r.growth_rates as number[]).join("% → ")}%]`);

  if (DRY_RUN) {
    console.log("✅ dry-run: DB 에는 저장하지 않았어요.");
    return;
  }
  if (!qualified.length && withSeries < corpCodes.length * 0.3) {
    fail("재무 데이터를 충분히 받지 못해 지난번 결과를 그대로 둡니다.");
  }

  // 5) 저장: 이번 결과 upsert → 이번에 빠진 옛 종목 삭제
  for (let i = 0; i < qualified.length; i += 500) {
    const { error } = await db.from("high_growth_stocks").upsert(qualified.slice(i, i + 500), { onConflict: "stock_code" });
    if (error) fail(`high_growth_stocks 저장 실패: ${error.message} (005_radar.sql 을 실행했는지 확인해 주세요)`);
  }
  const { error: delError } = await db.from("high_growth_stocks").delete().lt("updated_at", now);
  if (delError) warn(`이번에 빠진 종목 정리 실패: ${delError.message}`);
  console.log(`✅ high_growth_stocks 갱신 완료 (기준 ${baseYear}년, ${qualified.length}종목)`);

  // 6) [오늘의 후보] 전 종목 실적표 (009_screener.sql 이 없으면 경고만)
  if (fundamentals.length < corpCodes.length * 0.3) {
    warn(`실적이 있는 종목이 ${fundamentals.length}개뿐이라 stock_fundamentals 는 지난번 값을 그대로 둡니다.`);
    return;
  }
  for (let i = 0; i < fundamentals.length; i += 500) {
    const { error } = await db.from("stock_fundamentals").upsert(fundamentals.slice(i, i + 500), { onConflict: "stock_code" });
    if (error) {
      warn(`stock_fundamentals 저장 실패: ${error.message} (009_screener.sql 을 실행했는지 확인해 주세요)`);
      return;
    }
  }
  console.log(`✅ stock_fundamentals 갱신 완료 (${fundamentals.length}종목, 적자 ${fundamentals.filter((f) => f.loss_latest).length}종목)`);
}

main().catch((err) => fail(err instanceof Error ? (err.stack ?? err.message) : String(err)));
