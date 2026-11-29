import type { Metadata, Viewport } from "next";
import "pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css";
import "./globals.css";
import { STORAGE_KEYS } from "@/lib/client/storage";

export const metadata: Metadata = {
  title: "주식 도우미",
  description: "국내 단기 매매용 3초 요약 주식 정보 대시보드",
  applicationName: "주식 브리핑",
  // [Phase 4] iPad·iPhone 홈 화면에 추가했을 때 주소창 없이 독립 창으로 열기
  appleWebApp: { capable: true, statusBarStyle: "default", title: "주식 브리핑" },
  formatDetection: { telephone: false },
  // icons 를 지정하면 app/icon.svg 자동 연결이 빠지므로 함께 적어 둡니다.
  icons: {
    icon: [
      { url: "/icon.svg", type: "image/svg+xml" },
      { url: "/icons/icon-192.png", type: "image/png", sizes: "192x192" },
    ],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180" }],
  },
  // 예전 iOS(16.3 이하)는 이 태그가 있어야 홈 화면에서 독립 창으로 열립니다.
  other: { "apple-mobile-web-app-capable": "yes" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#17191e" },
  ],
};

/** 화면이 그려지기 전에 큰 글씨·다크모드 설정을 적용해 깜빡임을 막습니다. */
const prefsScript = `(function(){try{
var d=document.documentElement,s=localStorage;
if(s.getItem(${JSON.stringify(STORAGE_KEYS.largeText)})==="1")d.classList.add("large-text");
var t=s.getItem(${JSON.stringify(STORAGE_KEYS.theme)});
if(t==="dark"||(t===null&&window.matchMedia("(prefers-color-scheme: dark)").matches))d.classList.add("dark");
}catch(e){}})();`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ko" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: prefsScript }} />
      </head>
      <body className="antialiased">{children}</body>
    </html>
  );
}
