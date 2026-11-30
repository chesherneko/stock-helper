/**
 * [임시 진단] 공시 원문을 받아 레이더 판정이 어떻게 나오는지 찍어 봅니다.
 * npx tsx --conditions=react-server scripts/debug-radar-docs.ts 20261130901220 ...
 * (공시 원문은 DART 공개 자료. 키는 출력하지 않습니다.)
 */
import { extractDocumentText, judgeDisclosure } from "../src/lib/analysis/dartRadarRules";
import { unzipSync } from "fflate";

const key = process.env.OPENDART_API_KEY ?? "";
const nos = process.argv.slice(2);

async function main() {
  if (!key) throw new Error("OPENDART_API_KEY 없음");
  for (const no of nos) {
    await new Promise((r) => setTimeout(r, 500));
    const res = await fetch(`https://opendart.fss.or.kr/api/document.xml?crtfc_key=${key}&rcept_no=${no}`);
    const buf = new Uint8Array(await res.arrayBuffer());
    console.log(`\n==================== ${no} (HTTP ${res.status}, ${buf.length} bytes)`);
    if (!(buf[0] === 0x50 && buf[1] === 0x4b)) {
      console.log(new TextDecoder().decode(buf.subarray(0, 300)));
      continue;
    }
    const files = unzipSync(buf);
    for (const [n, b] of Object.entries(files)) {
      const head = new TextDecoder("latin1").decode(b.subarray(0, 120));
      console.log(`  파일 ${n} ${b.length}B  머리: ${head.replace(/\s+/g, " ")}`);
    }
    // 원본 XML 에서 금액·비율 줄 주변을 그대로
    const main = Object.keys(files).sort((a, b) => a.length - b.length)[0];
    const rawBytes = files[main];
    const enc = new TextDecoder("latin1").decode(rawBytes.subarray(0, 200)).match(/encoding=["']([\w-]+)/i)?.[1] ?? "utf-8";
    const raw = new TextDecoder(/euc|ks_c|949/i.test(enc) ? "euc-kr" : "utf-8").decode(rawBytes);
    for (const word of ["계약금액", "매출액대비", "매출액 대비", "증자방식", "취득예정금액", "소각", "발행주식총수"]) {
      const i = raw.indexOf(word);
      if (i >= 0) console.log(`  [RAW ${word}] ${raw.slice(Math.max(0, i - 300), i + 500).replace(/\s+/g, " ")}`);
    }
    const text = extractDocumentText(buf);
    const lines = text.split("\n");
    console.log(`  --- 텍스트 줄 수 ${lines.length}, 앞 70줄`);
    console.log(lines.slice(0, 70).map((l) => `  | ${l.slice(0, 200)}`).join("\n"));
    const titleLine = lines.find((l) => /단일판매|유상증자|자기주식|투자판단|자율공시/.test(l)) ?? "";
    const reportNm = titleLine.includes("|") ? titleLine.split(" | ")[0] : titleLine;
    for (const nm of [reportNm, "단일판매ㆍ공급계약체결", "주요사항보고서(유상증자결정)", "주요사항보고서(자기주식취득결정)", "주식소각결정", "자기주식취득 신탁계약 체결 결정"]) {
      const j = judgeDisclosure({ report_nm: nm, stock_name: "", text });
      console.log(`  판정(${nm.slice(0, 30)}): ${JSON.stringify(j)}`);
    }
  }
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
