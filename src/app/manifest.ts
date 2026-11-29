import type { MetadataRoute } from "next";

/**
 * [Phase 4] 웹 앱 매니페스트 (/manifest.webmanifest) — 태블릿·PC 홈 화면에 추가해 독립 창으로 열기.
 * 실시간 시세가 오래된 캐시에 갇히지 않도록 Service Worker(오프라인 캐시)는 일부러 넣지 않았습니다.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "주식 브리핑",
    short_name: "주식 브리핑",
    description: "아침 1분 브리핑과 관심종목·차트를 한눈에 보는 주식 도우미",
    lang: "ko",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "any",
    background_color: "#f4f5f7",
    theme_color: "#191f28",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
