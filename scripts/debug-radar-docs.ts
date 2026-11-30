/**
 * [임시 진단] 공시 원문을 받아 레이더 판정이 어떻게 나오는지 찍어 봅니다.
 * npx tsx --conditions=react-server scripts/debug-radar-docs.ts 20261130901220 ...
 * (공시 원문은 DART 공개 자료. 키는 출력하지 않습니다.)
 */
import { extractDocumentText } from "../src/lib/analysis/dartRadarRules";
import { radarDartLimiter } from "../src/lib/adapters/dartRateLimiter";
import { judgeWithShares } from "../src/lib/services/radarDart";

const key = process.env.OPENDART_API_KEY ?? "";
const nos = process.argv.slice(2);

async function corpCodes(): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  for (const ty of ["B", "I"]) {
    for (let page = 1; page <= 30; page++) {
      const r = await fetch(`https://opendart.fss.or.kr/api/list.json?crtfc_key=${key}&bgn_de=20261130&end_de=20261130&pblntf_ty=${ty}&page_no=${page}&page_count=100`);
      const j = (await r.json()) as { list?: { rcept_no: string; corp_code: string }[]; total_page?: number };
      for (const x of j.list ?? []) out.set(x.rcept_no, x.corp_code);
      if (!j.list?.length || page >= (j.total_page ?? 1)) break;
      await new Promise((res) => setTimeout(res, 400));
    }
  }
  return out;
}

async function main() {
  if (!key) throw new Error("OPENDART_API_KEY 없음");
  const corps = await corpCodes();
  const limiter = radarDartLimiter();
  for (const arg of nos) {
    const [no, title] = arg.split("=");
    await new Promise((r) => setTimeout(r, 500));
    const res = await fetch(`https://opendart.fss.or.kr/api/document.xml?crtfc_key=${key}&rcept_no=${no}`);
    const buf = new Uint8Array(await res.arrayBuffer());
    if (!(buf[0] === 0x50 && buf[1] === 0x4b)) {
      console.log(`${no} ZIP 아님: ${new TextDecoder().decode(buf.subarray(0, 200))}`);
      continue;
    }
    const text = extractDocumentText(buf);
    const j = await judgeWithShares(limiter, key, corps.get(no) ?? "", { report_nm: title, stock_name: "", text });
    console.log(`${no} ${title} → ${JSON.stringify({ tags: j.tags, amt: j.meta.amountKrw, ratio: j.meta.salesRatioPct, shares: j.meta.sharesRatioPct, allot: j.meta.allotmentType, cp: j.meta.counterparty, partners: j.meta.partners })}`);
    if (!j.tags.length || j.meta.amountKrw === null) {
      const hits = text.split("\n").filter((l) => /계약금액|매출액|취득예정|소각|발행주식총수|증자방식|계약상대/.test(l.replace(/\s/g, "")));
      console.log(hits.slice(0, 12).map((l) => `    · ${l.slice(0, 160)}`).join("\n"));
    }
  }
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
