/** 종목 이니셜 아바타 (섹터별 은은한 배경) */
const SECTOR_TINT: Record<string, string> = {
  반도체: "bg-violet-100 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300",
  "2차전지": "bg-lime-100 text-lime-800 dark:bg-lime-500/15 dark:text-lime-300",
  바이오: "bg-teal-100 text-teal-700 dark:bg-teal-500/15 dark:text-teal-300",
  "방산·조선": "bg-slate-200 text-slate-700 dark:bg-slate-500/20 dark:text-slate-300",
  "전력·로봇": "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300",
  자동차: "bg-orange-100 text-orange-700 dark:bg-orange-500/15 dark:text-orange-300",
  "금융·지주": "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300",
  "엔터·플랫폼": "bg-pink-100 text-pink-700 dark:bg-pink-500/15 dark:text-pink-300",
  "IT·통신": "bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300",
  "철강·화학·소재": "bg-stone-200 text-stone-700 dark:bg-stone-500/20 dark:text-stone-300",
  "건설·기계": "bg-yellow-100 text-yellow-800 dark:bg-yellow-500/15 dark:text-yellow-300",
  "유통·소비재": "bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300",
};

export function StockAvatar({
  name,
  sector,
  size = "md",
}: {
  name: string;
  sector: string;
  size?: "sm" | "md" | "lg";
}) {
  const dim = size === "lg" ? "size-14 text-xl" : size === "sm" ? "size-9 text-sm" : "size-11 text-base";
  return (
    <span
      aria-hidden
      className={`flex shrink-0 items-center justify-center rounded-2xl font-bold ${dim} ${
        SECTOR_TINT[sector] ?? "bg-surface-3 text-muted"
      }`}
    >
      {name.slice(0, 1)}
    </span>
  );
}
