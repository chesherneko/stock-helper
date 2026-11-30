/** [임시 진단] 특정 공시가 목록·후보·판정 어디서 빠지는지 확인. 확인 뒤 삭제 */
import { extractDocumentText, isRadarCandidate } from "../src/lib/analysis/dartRadarRules";
import { radarDartLimiter } from "../src/lib/adapters/dartRateLimiter";
import { judgeWithShares } from "../src/lib/services/radarDart";

const key = process.env.OPENDART_API_KEY ?? "";
const nos = ["20261130900592", "20261130900528", "20261130900378", "20261130900839", "20261130901061", "20261130901140", "20261127002030"];

type Row = { rcept_no: string; corp_code: string; corp_cls: string; stock_code: string; report_nm: string; rcept_dt: string };

async function listAll(): Promise<Map<string, Row>> {
  const out = new Map<string, Row>();
  for (let page = 1; page <= 30; page++) {
    const r = await fetch(`https://opendart.fss.or.kr/api/list.json?crtfc_key=${key}&bgn_de=20261130&end_de=20261130&page_no=${page}&page_count=100`);
    const j = (await r.json()) as { list?: Row[]; total_page?: number };
    for (const x of j.list ?? []) out.set(x.rcept_no, x);
    if (!j.list?.length || page >= (j.total_page ?? 1)) break;
    await new Promise((res) => setTimeout(res, 400));
  }
  return out;
}

async function main() {
  if (!key) throw new Error("OPENDART_API_KEY 없음");
  const all = await listAll();
  console.log(`목록 ${all.size}건`);
  const limiter = radarDartLimiter();
  for (const no of nos) {
    const row = all.get(no);
    console.log(`\n== ${no} 목록에 ${row ? "있음" : "없음"} ${row ? JSON.stringify({ cls: row.corp_cls, sc: row.stock_code, nm: row.report_nm, dt: row.rcept_dt, cand: isRadarCandidate(row) }) : ""}`);
    await new Promise((r) => setTimeout(r, 500));
    const res = await fetch(`https://opendart.fss.or.kr/api/document.xml?crtfc_key=${key}&rcept_no=${no}`);
    const buf = new Uint8Array(await res.arrayBuffer());
    if (!(buf[0] === 0x50 && buf[1] === 0x4b)) {
      console.log(`ZIP 아님: ${new TextDecoder().decode(buf.subarray(0, 200))}`);
      continue;
    }
    const text = extractDocumentText(buf);
    const j = await judgeWithShares(limiter, key, row?.corp_code ?? "", { report_nm: row?.report_nm ?? "단일판매ㆍ공급계약체결", stock_name: "", text });
    console.log(`→ ${JSON.stringify({ tags: j.tags, amt: j.meta.amountKrw, ratio: j.meta.salesRatioPct })}`);
    const hits = text.split("\n").filter((l) => /계약금액|매출액|확정|예정|계약상대/.test(l.replace(/\s/g, "")));
    console.log(hits.slice(0, 14).map((l) => `    · ${l.slice(0, 200)}`).join("\n"));
  }
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
