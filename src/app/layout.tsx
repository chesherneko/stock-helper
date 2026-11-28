import type { Metadata, Viewport } from "next";
import "pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css";
import "./globals.css";
import { STORAGE_KEYS } from "@/lib/client/storage";

export const metadata: Metadata = {
  title: "주식 도우미",
  description: "국내 단기 매매용 3초 요약 주식 정보 대시보드",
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
