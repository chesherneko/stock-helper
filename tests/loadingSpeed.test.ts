import { describe, expect, it } from "vitest";
import { prefetchResource, readResource, shareResource } from "@/lib/client/resourceCache";
import { thinkingConfigFor } from "@/lib/adapters/gemini";
import { timed, withTiming } from "@/lib/net/timing";

describe("resourceCache", () => {
  it("같은 키 요청은 한 번만 실행하고 결과를 보관", async () => {
    let calls = 0;
    const run = async () => {
      calls++;
      return "ok";
    };
    const [a, b] = await Promise.all([shareResource("t:1", run), shareResource("t:1", run)]);
    expect([a, b]).toEqual(["ok", "ok"]);
    expect(calls).toBe(1);
    expect(readResource<string>("t:1")?.data).toBe("ok");
  });

  it("중간 결과는 나중에 합류한 쪽에도 전달", async () => {
    let finish!: (v: string) => void;
    const seenA: string[] = [];
    const seenB: string[] = [];
    const job = shareResource<string>(
      "t:2",
      (emit) => {
        emit("partial");
        return new Promise((r) => (finish = r));
      },
      (p) => seenA.push(p),
    );
    const joined = shareResource<string>("t:2", async () => "never", (p) => seenB.push(p));
    finish("full");
    expect(await job).toBe("full");
    expect(await joined).toBe("full");
    expect(seenA).toEqual(["partial"]);
    expect(seenB).toEqual(["partial"]);
    expect(readResource<string>("t:2")?.data).toBe("full");
  });

  it("미리 받기는 신선한 결과가 있으면 건너뜀", async () => {
    await shareResource("t:3", async () => "first");
    let called = false;
    prefetchResource("t:3", 60_000, async () => {
      called = true;
      return "second";
    });
    expect(called).toBe(false);
  });
});

describe("thinkingConfigFor", () => {
  it("모델 계열별 생각 단계 설정", () => {
    expect(thinkingConfigFor("gemini-3.5-flash")).toEqual({ thinkingLevel: "low" });
    expect(thinkingConfigFor("models/gemini-3.5-flash-lite")).toEqual({ thinkingLevel: "low" });
    expect(thinkingConfigFor("gemini-2.5-flash")).toEqual({ thinkingBudget: 0 });
    expect(thinkingConfigFor("gemini-2.5-pro")).toBeNull();
  });
});

describe("timing", () => {
  it("단계별 시간을 Server-Timing 형식으로 모음", async () => {
    const { value, header } = await withTiming("test", async () => {
      await Promise.all([timed("a", async () => 1), timed("a", async () => 2)]);
      return timed("b", async () => "done");
    });
    expect(value).toBe("done");
    expect(header).toMatch(/^total;dur=\d+/);
    expect(header).toContain('a;dur=');
    expect(header).toContain('desc="x2"');
    expect(header).toContain("b;dur=");
  });

  it("withTiming 밖에서는 그냥 실행", async () => {
    expect(await timed("x", async () => 5)).toBe(5);
  });
});
