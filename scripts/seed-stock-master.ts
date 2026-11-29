/**
 * Open DART corpCode.xml + 한국거래소 KIND 상장법인목록 → Supabase stock_master (주 1회 권장, 보통 5초 안에 끝남).
 *
 *   npm run seed:dart                  # KIND 로 시장 구분 + corpCode 조인 → 현재 상장 코스피·코스닥만 upsert
 *   npm run seed:dart -- --no-market   # KIND 없이 corpCode 만으로 (새 종목은 market 'UNKNOWN')
 *   npm run seed:dart -- --dry-run     # DB 에 쓰지 않고 건수만 확인
 *   npm run seed:dart -- --corp-file=경로\corpCode.zip   # DART 다운로드가 막힐 때 브라우저로 받은 파일 사용
 *
 * 외부 요청은 corpCode.xml 1번 + KIND 2번(코스피·코스닥)뿐입니다. 기업개황(company.json) 반복 호출은 하지 않습니다.
 * 모든 외부 요청(Supabase 포함)에 15초 타임아웃을 겁니다.
 *
 * 동작
 * 1) corpCode.xml → stock_code → corp_code 맵 (6자리 종목코드, 영문 대문자 섞인 코드 포함)
 * 2) KIND 코스피·코스닥 목록 → stock_code → market · 업종 · 주요제품 (EUC-KR 디코딩, 6자리 0 채움)
 * 3) 메모리에서 6자리 stock_code 로 조인 → 현재 상장 코스피·코스닥만 500개씩 upsert
 * 4) custom_sector 보존 규칙 (Phase 5):
 *    - 기존 행의 섹터가 '기타'가 아닌 값(직접 넣었거나 seed_sectors.sql 로 맞춘 값)이면 그대로 둠
 *    - 기존 섹터가 '기타'·비어 있음이거나 새 종목이면 KIND 업종·주요제품으로 자동 분류(mapKindIndustryToSector)
 * 5) KIND 다운로드가 실패하면 자동으로 --no-market 방식으로 전환:
 *    기존 행은 원래 market·섹터를 유지하고, 새 종목만 'UNKNOWN'·'기타' 로 넣음 (002_market_unknown.sql 필요)
 *
 * 필요한 환경 변수(.env.local): OPENDART_API_KEY, NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
 */
import { loadEnvConfig } from "@next/env";
import { createClient } from "@supabase/supabase-js";
import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { downloadCorpCodeArchive, parseCorpCodeArchive, type CorpCodeEntry } from "../src/lib/adapters/dartCommon";
import { fetchKindListings, mapKindIndustryToSector, type KindListing } from "../src/lib/adapters/krxKind";

loadEnvConfig(process.cwd());

const args = new Set(process.argv.slice(2));
const DRY_RUN = args.has("--dry-run");
const NO_MARKET = args.has("--no-market");
/** --corp-file=경로 : 브라우저로 받은 corpCode ZIP(또는 CORPCODE.xml)을 다운로드 대신 사용 */
const CORP_FILE = process.argv.find((a) => a.startsWith("--corp-file="))?.slice("--corp-file=".length);
/** 마지막으로 성공한 corpCode ZIP 보관 위치 (다운로드가 막히면 이걸로 진행) */
const CORP_CACHE = path.join(process.cwd(), ".cache", "corpCode.zip");
const TIMEOUT_MS = 15_000;
const UPSERT_CHUNK = 500;
const PAGE = 1000;

type Market = "KOSPI" | "KOSDAQ" | "UNKNOWN";
interface Row {
  stock_code: string;
  corp_code: string;
  stock_name: string;
  market: Market;
  custom_sector: string;
  updated_at: string;
}

interface Existing {
  market: Market;
  custom_sector: string | null;
}

const AUTO_SECTOR = "기타";

/** 보존 규칙: 기존 섹터가 '기타'가 아닌 값이면 그대로, 아니면 자동 분류 값 */
function pickSector(prev: Existing | undefined, auto: string): string {
  const cur = (prev?.custom_sector ?? "").trim();
  if (cur && cur !== AUTO_SECTOR) return cur;
  return auto;
}

function env(name: string): string {
  const v = (process.env[name] ?? "").trim();
  if (!v || v.includes("your-")) {
    console.error(`❌ ${name} 이(가) .env.local 에 없습니다.`);
    process.exit(1);
  }
  return v;
}

/** Supabase 요청에도 15초 타임아웃 (호출 쪽 signal 이 있으면 둘 다 적용) */
const fetchWithTimeout: typeof fetch = (input, init) => {
  const timeout = AbortSignal.timeout(TIMEOUT_MS);
  const signal = init?.signal ? AbortSignal.any([init.signal, timeout]) : timeout;
  return fetch(input, { ...init, signal });
};

/** 네트워크 오류의 실제 원인(ECONNRESET, ENOTFOUND, 인증서 오류 등)을 한 줄로 */
function describeCause(err: unknown): string {
  const parts: string[] = [];
  let cur: unknown = err instanceof Error ? err.cause : undefined;
  for (let depth = 0; cur && depth < 4; depth++) {
    if (cur instanceof Error) {
      const code = (cur as Error & { code?: string }).code;
      parts.push(code ? `${code} ${cur.message}` : `${cur.name}: ${cur.message}`);
      cur = cur.cause;
    } else {
      parts.push(String(cur));
      break;
    }
  }
  return parts.join(" ← ");
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** corpCode.xml 은 수 MB 라 가끔 끊김: 15초 타임아웃으로 최대 3번 시도 */
async function downloadCorpArchiveWithRetry(apiKey: string): Promise<Uint8Array> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await downloadCorpCodeArchive(apiKey, TIMEOUT_MS);
    } catch (err) {
      const cause = describeCause(err);
      const msg = err instanceof Error ? (err.name === "TimeoutError" ? "15초 안에 다 받지 못함" : err.message) : String(err);
      // 키 오류는 재시도해도 같음
      if (attempt >= 3 || /인증키|crtfc|missing/i.test(msg)) {
        throw Object.assign(new Error(`corpCode.xml 다운로드 실패: ${msg}${cause ? ` [원인: ${cause}]` : ""}`), { cause: err });
      }
      console.warn(`   ⚠️  corpCode.xml ${attempt}번째 시도 실패 (${msg}${cause ? ` / ${cause}` : ""}) → ${attempt * 2}초 뒤 다시 시도`);
      await sleep(attempt * 2000);
    }
  }
}

/**
 * corpCode 목록 얻기: --corp-file 지정 시 그 파일 → 아니면 다운로드(성공하면 .cache 에 보관)
 * → 다운로드가 끝내 실패하면 .cache 의 마지막 성공본으로 진행
 */
async function loadCorpCodes(apiKey: string): Promise<CorpCodeEntry[]> {
  if (CORP_FILE) {
    console.log(`📂 --corp-file: ${CORP_FILE} 를 사용합니다 (다운로드 안 함).`);
    return parseCorpCodeArchive(new Uint8Array(readFileSync(CORP_FILE)));
  }
  try {
    const buf = await downloadCorpArchiveWithRetry(apiKey);
    try {
      mkdirSync(path.dirname(CORP_CACHE), { recursive: true });
      writeFileSync(CORP_CACHE, buf);
    } catch {
      /* 캐시 저장 실패는 무시 */
    }
    return parseCorpCodeArchive(buf);
  } catch (err) {
    let cachedAt: Date | null = null;
    try {
      cachedAt = statSync(CORP_CACHE).mtime;
    } catch {
      /* 캐시 없음 */
    }
    if (!cachedAt) throw err;
    const days = Math.floor((Date.now() - cachedAt.getTime()) / 86_400_000);
    console.warn(`   ⚠️  ${err instanceof Error ? err.message : err}`);
    console.warn(`   ↪️  지난번에 받아 둔 corpCode(${days}일 전)로 진행합니다: ${CORP_CACHE}`);
    return parseCorpCodeArchive(new Uint8Array(readFileSync(CORP_CACHE)));
  }
}

const elapsed = (t0: number) => `${((Date.now() - t0) / 1000).toFixed(1)}초`;

async function loadKind(): Promise<Map<string, KindListing> | null> {
  if (NO_MARKET) {
    console.log("⏭️  --no-market: KIND 를 건너뛰고 corpCode 만으로 진행합니다.");
    return null;
  }
  try {
    // 동시에 두 개를 받으면 KIND 가 안내 페이지를 더 자주 돌려줘서 하나씩 받음 (각각 최대 4번 재시도)
    const kospi = await fetchKindListings("KOSPI", TIMEOUT_MS);
    const kosdaq = await fetchKindListings("KOSDAQ", TIMEOUT_MS);
    console.log(`   KIND 코스피 ${kospi.length.toLocaleString()}개 · 코스닥 ${kosdaq.length.toLocaleString()}개`);
    return new Map([...kospi, ...kosdaq].map((k) => [k.stock_code, k]));
  } catch (err) {
    const msg = err instanceof Error ? (err.name === "TimeoutError" ? "15초 안에 응답 없음" : err.message) : String(err);
    console.warn(`⚠️  KIND 다운로드 실패 (${msg}) → corpCode 만으로 자동 전환합니다 (새 종목 market 'UNKNOWN').`);
    return null;
  }
}

async function main() {
  const t0 = Date.now();
  const dartKey = env("OPENDART_API_KEY");
  const sb = createClient(env("NEXT_PUBLIC_SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: fetchWithTimeout },
  });

  // 1) corpCode.xml + KIND 2건 + 기존 stock_master 를 동시에
  console.log("⏬ corpCode.xml · KIND 상장법인목록 · 기존 stock_master 불러오는 중...");
  const loadExisting = async () => {
    const existing = new Map<string, Existing>();
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await sb
        .from("stock_master")
        .select("stock_code, market, custom_sector")
        .order("stock_code")
        .range(from, from + PAGE - 1);
      if (error) throw new Error(`stock_master 조회 실패: ${error.message} (001_init.sql 을 먼저 실행했나요?)`);
      for (const r of (data ?? []) as ({ stock_code: string } & Existing)[]) {
        existing.set(r.stock_code, { market: r.market, custom_sector: r.custom_sector });
      }
      if (!data || data.length < PAGE) break;
    }
    return existing;
  };
  const [corpList, kind, existing] = await Promise.all([
    loadCorpCodes(dartKey),
    loadKind(),
    loadExisting(),
  ]);
  const corpByCode = new Map(corpList.map((e) => [e.stock_code, e]));
  console.log(
    `   corpCode 상장사 ${corpByCode.size.toLocaleString()}개 · 기존 stock_master ${existing.size.toLocaleString()}개 (${elapsed(t0)})`,
  );

  // 2) 메모리 조인
  const now = new Date().toISOString();
  const rows: Row[] = [];
  let needsUnknown = false;
  if (kind) {
    // 정상 경로: KIND(현재 상장 코스피·코스닥) ∩ corpCode
    let noCorp = 0;
    for (const k of kind.values()) {
      const corp = corpByCode.get(k.stock_code);
      if (!corp) {
        noCorp++;
        continue;
      }
      const auto = mapKindIndustryToSector(k.industry, k.products);
      rows.push({
        stock_code: k.stock_code,
        corp_code: corp.corp_code,
        stock_name: k.stock_name,
        market: k.market,
        custom_sector: pickSector(existing.get(k.stock_code), auto),
        updated_at: now,
      });
    }
    if (noCorp) console.log(`   ℹ️  KIND 에는 있지만 corpCode 에 없는 종목 ${noCorp}개는 건너뜀 (DART 에 아직 등록 전인 신규 상장 등)`);
    const listed = new Set(kind.keys());
    const gone = [...existing.keys()].filter((c) => !listed.has(c));
    if (gone.length) {
      console.log(`   ⚠️  stock_master 에 있지만 현재 코스피·코스닥 목록에 없는 종목 ${gone.length}개 (상장폐지·이전 등, 지우지는 않음): ${gone.slice(0, 10).join(", ")}`);
    }
  } else {
    // 폴백: corpCode 만. 기존 행은 원래 market 유지, 새 종목만 UNKNOWN
    for (const e of corpByCode.values()) {
      const prev = existing.get(e.stock_code);
      const market = prev?.market ?? "UNKNOWN";
      if (market === "UNKNOWN") needsUnknown = true;
      // 업종 정보가 없으므로 기존 섹터는 그대로, 새 종목은 '기타'
      const custom_sector = (prev?.custom_sector ?? "").trim() || AUTO_SECTOR;
      rows.push({ stock_code: e.stock_code, corp_code: e.corp_code, stock_name: e.corp_name, market, custom_sector, updated_at: now });
    }
  }

  const inserts = rows.filter((r) => !existing.has(r.stock_code)).length;
  const marketChanged = rows.filter((r) => existing.has(r.stock_code) && existing.get(r.stock_code)!.market !== r.market).length;
  const sectorAuto = rows.filter((r) => (existing.get(r.stock_code)?.custom_sector ?? AUTO_SECTOR) !== r.custom_sector).length;
  const kept = rows.filter((r) => {
    const cur = (existing.get(r.stock_code)?.custom_sector ?? "").trim();
    return cur && cur !== AUTO_SECTOR;
  }).length;
  const stillOther = rows.filter((r) => r.custom_sector === AUTO_SECTOR).length;
  console.log(
    `📝 upsert ${rows.length.toLocaleString()}개 (갱신 ${(rows.length - inserts).toLocaleString()} · 신규 ${inserts.toLocaleString()} · 시장 구분 변경 ${marketChanged})`,
  );
  console.log(
    `🏷️  섹터: 자동 분류로 바뀜 ${sectorAuto.toLocaleString()} · 기존 값 유지 ${kept.toLocaleString()} · 여전히 '기타' ${stillOther.toLocaleString()}`,
  );

  if (DRY_RUN) {
    console.log(`🧪 --dry-run: DB 에 쓰지 않고 끝냅니다. (${elapsed(t0)})`);
    return;
  }

  // 3) 500개씩 upsert. custom_sector 는 위 보존 규칙으로 고른 값 (수동 값은 그대로 다시 씀)
  for (let i = 0; i < rows.length; i += UPSERT_CHUNK) {
    const chunk = rows.slice(i, i + UPSERT_CHUNK);
    const { error } = await sb.from("stock_master").upsert(chunk, { onConflict: "stock_code" });
    if (error) {
      if (needsUnknown && /market_check|check constraint/i.test(error.message)) {
        throw new Error(
          "market 'UNKNOWN' 이 아직 허용되지 않아요. Supabase SQL Editor 에서 supabase/migrations/002_market_unknown.sql 을 실행한 뒤 다시 돌려 주세요.",
        );
      }
      throw new Error(`stock_master upsert 실패: ${error.message}`);
    }
    console.log(`   upsert ${Math.min(i + UPSERT_CHUNK, rows.length).toLocaleString()}/${rows.length.toLocaleString()}`);
  }
  console.log(`✅ 완료 (${elapsed(t0)}). '기타'가 아닌 기존 섹터는 그대로 두었습니다.`);
}

main().catch((err) => {
  const msg = err instanceof Error ? (err.name === "TimeoutError" ? "외부 요청이 15초 안에 끝나지 않았어요." : err.message) : err;
  console.error("❌ seed:dart 실패:", msg);
  if (err instanceof Error && /corpCode/.test(err.message)) {
    console.error(
      "   👉 브라우저로 https://opendart.fss.or.kr/api/corpCode.xml?crtfc_key=<내 키> 를 열어 ZIP 을 받은 뒤\n" +
        "      npm run seed:dart -- --corp-file=C:\\경로\\corpCode.zip 으로 실행해 보세요.",
    );
  }
  if (process.env.SEED_DEBUG) console.error(err);
  else console.error("   (자세한 오류를 보려면 SEED_DEBUG=1 을 붙여 다시 실행하세요)");
  process.exit(1);
});
