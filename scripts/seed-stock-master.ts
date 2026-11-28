/**
 * [Phase 2] Open DART corpCode.xml → Supabase stock_master 매핑 스크립트 (주 1회 권장).
 *
 *   npm run seed:dart                 # 기존 종목 corp_code 갱신 + 새 상장사 추가
 *   npm run seed:dart -- --existing-only   # 기존 행만 갱신 (새 종목 추가 안 함, 빠름)
 *   npm run seed:dart -- --dry-run         # DB 에 쓰지 않고 건수만 확인
 *
 * 동작
 * 1) corpCode.xml ZIP 다운로드 → 압축 해제 → XML 파싱 → 6자리 stock_code 가 있는 상장사만 추출
 * 2) 이미 stock_master 에 있는 종목: corp_code, stock_name 만 갱신
 *    (custom_sector 는 upsert 컬럼에 아예 넣지 않으므로 seed.sql 로 넣은 섹터가 '기타'로 덮이지 않음)
 * 3) 새 종목: corpCode.xml 에는 시장 구분이 없어 기업개황(company.json)으로 코스피/코스닥을 확인해 추가
 *    (코넥스·기타 법인은 제외, custom_sector 는 DB 기본값 '기타')
 *
 * 필요한 환경 변수(.env.local): OPENDART_API_KEY, NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
 */
import { loadEnvConfig } from "@next/env";
import { createClient } from "@supabase/supabase-js";
import { downloadListedCorpCodes, fetchCorpMarket, type CorpCodeEntry } from "../src/lib/adapters/dartCommon";
import { UpstreamError } from "../src/lib/adapters/upstream";

loadEnvConfig(process.cwd());

const args = new Set(process.argv.slice(2));
const DRY_RUN = args.has("--dry-run");
const EXISTING_ONLY = args.has("--existing-only");
const CONCURRENCY = 4;
const UPSERT_CHUNK = 500;

type Market = "KOSPI" | "KOSDAQ";
interface Existing {
  stock_code: string;
  market: Market;
}

function env(name: string): string {
  const v = (process.env[name] ?? "").trim();
  if (!v || v.includes("your-")) {
    console.error(`❌ ${name} 이(가) .env.local 에 없습니다.`);
    process.exit(1);
  }
  return v;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T, i: number) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i], i);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

async function main() {
  const dartKey = env("OPENDART_API_KEY");
  const sbUrl = env("NEXT_PUBLIC_SUPABASE_URL");
  const sbKey = env("SUPABASE_SERVICE_ROLE_KEY");
  const sb = createClient(sbUrl, sbKey, { auth: { persistSession: false, autoRefreshToken: false } });

  // 1) corpCode.xml
  console.log("⏬ Open DART corpCode.xml 다운로드 중...");
  const listed: CorpCodeEntry[] = await downloadListedCorpCodes(dartKey);
  console.log(`   상장사(6자리 종목코드 보유) ${listed.length.toLocaleString()}개`);

  // 2) 기존 stock_master (페이지 단위로 전부)
  const existing = new Map<string, Existing>();
  for (let from = 0; ; from += 1000) {
    const { data, error } = await sb.from("stock_master").select("stock_code, market").range(from, from + 999);
    if (error) throw new Error(`stock_master 조회 실패: ${error.message} (001_init.sql 을 먼저 실행했나요?)`);
    for (const r of (data ?? []) as Existing[]) existing.set(r.stock_code, r);
    if (!data || data.length < 1000) break;
  }
  console.log(`   기존 stock_master ${existing.size.toLocaleString()}개`);

  const toUpdate = listed.filter((e) => existing.has(e.stock_code));
  const candidates = EXISTING_ONLY ? [] : listed.filter((e) => !existing.has(e.stock_code));

  // 3) 새 종목 시장 구분 확인 (company.json)
  const newRows: { entry: CorpCodeEntry; market: Market }[] = [];
  if (candidates.length) {
    console.log(`🔎 새 종목 ${candidates.length.toLocaleString()}개 시장 구분 확인 중 (기업개황 API)...`);
    let done = 0;
    let failed = 0;
    await mapLimit(candidates, CONCURRENCY, async (entry) => {
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const market = await fetchCorpMarket(dartKey, entry.corp_code);
          if (market) newRows.push({ entry, market });
          break;
        } catch (err) {
          // 키 오류·한도 초과는 즉시 중단
          if (err instanceof UpstreamError && (err.kind === "missing_key" || err.message.includes("한도"))) throw err;
          if (attempt === 2) failed++;
          else await sleep(800 * (attempt + 1));
        }
      }
      done++;
      if (done % 200 === 0 || done === candidates.length) {
        process.stdout.write(`   ${done}/${candidates.length} (코스피·코스닥 ${newRows.length}, 실패 ${failed})\n`);
      }
    });
  }

  const now = new Date().toISOString();
  // custom_sector 는 어떤 행에도 넣지 않습니다 → 기존 행은 보존, 새 행은 DB 기본값 '기타'
  const rows = [
    ...toUpdate.map((e) => ({
      stock_code: e.stock_code,
      corp_code: e.corp_code,
      stock_name: e.corp_name,
      market: existing.get(e.stock_code)!.market, // 기존 시장 값 유지 (NOT NULL 충족용)
      updated_at: now,
    })),
    ...newRows.map(({ entry, market }) => ({
      stock_code: entry.stock_code,
      corp_code: entry.corp_code,
      stock_name: entry.corp_name,
      market,
      updated_at: now,
    })),
  ];

  console.log(`📝 갱신 ${toUpdate.length.toLocaleString()}개 + 신규 ${newRows.length.toLocaleString()}개`);
  const listedCodes = new Set(listed.map((e) => e.stock_code));
  const missing = [...existing.keys()].filter((c) => !listedCodes.has(c));
  if (missing.length) console.log(`   ⚠️ corpCode.xml 에 없는 기존 종목 ${missing.length}개 (상장폐지 등): ${missing.slice(0, 10).join(", ")}`);

  if (DRY_RUN) {
    console.log("🧪 --dry-run: DB 에 쓰지 않고 끝냅니다.");
    return;
  }

  for (let i = 0; i < rows.length; i += UPSERT_CHUNK) {
    const chunk = rows.slice(i, i + UPSERT_CHUNK);
    const { error } = await sb.from("stock_master").upsert(chunk, { onConflict: "stock_code" });
    if (error) throw new Error(`stock_master upsert 실패: ${error.message}`);
    console.log(`   upsert ${Math.min(i + UPSERT_CHUNK, rows.length)}/${rows.length}`);
  }
  console.log("✅ 완료! custom_sector 는 그대로 두었습니다.");
}

main().catch((err) => {
  console.error("❌ seed:dart 실패:", err instanceof Error ? err.message : err);
  process.exit(1);
});
