/** [임시 진단] 11월 30일 공시 전체를 실제 스캔 엔진으로 훑어 태그별 건수를 찍음 (DB 없이 메모리). 확인 뒤 삭제 */
import { listItems } from "../src/lib/repo/radar";
import { syncPrevDayDart } from "../src/lib/services/radarDart";

async function main() {
  console.log(await syncPrevDayDart(9 * 60_000));
  const rows = await listItems("20261130");
  const by: Record<string, number> = {};
  for (const r of rows) for (const t of r.tags) by[t] = (by[t] ?? 0) + 1;
  console.log(`총 ${rows.length}건`, JSON.stringify(by));
  for (const r of rows.sort((a, b) => a.rcept_no.localeCompare(b.rcept_no))) {
    const m = r.extracted_meta;
    console.log(`  ${r.rcept_no} ${r.stock_name} | ${r.report_nm} | ${r.tags.join(",")} | 금액 ${m.amountKrw ?? "-"} 매출대비 ${m.salesRatioPct ?? "-"} 주식비율 ${m.sharesRatioPct ?? "-"} ${m.partners.join("/")}`);
  }
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
