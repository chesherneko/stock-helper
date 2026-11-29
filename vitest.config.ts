import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

/**
 * [Phase 7] 순수 함수 단위 테스트 (외부 네트워크 없이 결정론적으로 실행).
 * server-only 는 Next.js 밖에서 import 하면 오류를 내므로 빈 모듈로 바꿔 둡니다.
 */
export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      "server-only": fileURLToPath(new URL("./tests/serverOnlyStub.ts", import.meta.url)),
    },
  },
  test: {
    include: ["tests/**/*.test.ts"],
    environment: "node",
  },
});
