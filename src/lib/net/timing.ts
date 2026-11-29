import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";

/**
 * 요청 하나 안에서 단계별 소요 시간을 모아 Server-Timing 헤더로 내보냅니다.
 * 브라우저 개발자 도구 Network → (요청 선택) → Timing 탭에서 단계별 시간이 보이고,
 * 서버 로그에도 "[timing] /api/... 1234ms supabase=80 gemini=4100 ..." 한 줄을 남깁니다.
 *
 * 사용: route 에서 withTiming(...) 으로 감싸고, 서비스·어댑터에서 timed("gemini", () => ...) 로 잽니다.
 * withTiming 바깥(배치 스크립트 등)에서 부르면 timed 는 시간을 재지 않고 그대로 실행만 합니다.
 */

interface Mark {
  name: string;
  ms: number;
}

interface TimingStore {
  marks: Mark[];
}

const als = new AsyncLocalStorage<TimingStore>();

/** 같은 이름이 여러 번 나오면(병렬 호출 등) 합치지 않고 가장 긴 값과 횟수를 남김 */
function summarize(marks: Mark[]): { name: string; ms: number; count: number }[] {
  const by = new Map<string, { ms: number; count: number }>();
  for (const m of marks) {
    const cur = by.get(m.name);
    if (cur) {
      cur.ms = Math.max(cur.ms, m.ms);
      cur.count++;
    } else by.set(m.name, { ms: m.ms, count: 1 });
  }
  return [...by].map(([name, v]) => ({ name, ...v }));
}

export async function timed<T>(name: string, job: () => Promise<T>): Promise<T> {
  const store = als.getStore();
  if (!store) return job();
  const t0 = performance.now();
  try {
    return await job();
  } finally {
    store.marks.push({ name, ms: performance.now() - t0 });
  }
}

/** 요청 전체를 재고, 결과와 함께 Server-Timing 헤더 값을 돌려줍니다 */
export async function withTiming<T>(label: string, job: () => Promise<T>): Promise<{ value: T; header: string }> {
  const store: TimingStore = { marks: [] };
  const t0 = performance.now();
  const value = await als.run(store, job);
  const total = performance.now() - t0;
  const parts = summarize(store.marks);
  const header = [
    `total;dur=${total.toFixed(0)}`,
    ...parts.map((p) => `${p.name.replace(/[^\w-]/g, "_")};dur=${p.ms.toFixed(0)}${p.count > 1 ? `;desc="x${p.count}"` : ""}`),
  ].join(", ");
  console.info(
    `[timing] ${label} ${total.toFixed(0)}ms ${parts.map((p) => `${p.name}=${p.ms.toFixed(0)}${p.count > 1 ? `(x${p.count})` : ""}`).join(" ")}`,
  );
  return { value, header };
}
