"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ChevronRight, PlayCircle, TriangleAlert } from "lucide-react";
import type { ChartPreset } from "@/types";
import { CHART_PRESETS } from "@/types";
import Image, { type StaticImageData } from "next/image";
import { useDialog } from "@/lib/client/useDialog";
import imgMaCrossLight from "./help-images/light/ma-cross.webp";
import imgMaCrossDark from "./help-images/dark/ma-cross.webp";
import imgMaOrderLight from "./help-images/light/ma-order.webp";
import imgMaOrderDark from "./help-images/dark/ma-order.webp";
import imgSrLight from "./help-images/light/sr.webp";
import imgSrDark from "./help-images/dark/sr.webp";
import imgBbLight from "./help-images/light/bb.webp";
import imgBbDark from "./help-images/dark/bb.webp";
import imgCandleAnatomyLight from "./help-images/light/candle-anatomy.webp";
import imgCandleAnatomyDark from "./help-images/dark/candle-anatomy.webp";
import imgHammerLight from "./help-images/light/candle-hammer.webp";
import imgHammerDark from "./help-images/dark/candle-hammer.webp";
import imgLongBullLight from "./help-images/light/candle-long-bull.webp";
import imgLongBullDark from "./help-images/dark/candle-long-bull.webp";
import imgBullEngulfLight from "./help-images/light/candle-bull-engulf.webp";
import imgBullEngulfDark from "./help-images/dark/candle-bull-engulf.webp";
import imgBearEngulfLight from "./help-images/light/candle-bear-engulf.webp";
import imgBearEngulfDark from "./help-images/dark/candle-bear-engulf.webp";
import imgComboUpGoldenLight from "./help-images/light/combo-up-golden.webp";
import imgComboUpGoldenDark from "./help-images/dark/combo-up-golden.webp";
import imgComboDownGoldenLight from "./help-images/light/combo-down-golden.webp";
import imgComboDownGoldenDark from "./help-images/dark/combo-down-golden.webp";
import imgComboUpDeadLight from "./help-images/light/combo-up-dead.webp";
import imgComboUpDeadDark from "./help-images/dark/combo-up-dead.webp";
import imgComboDownDeadLight from "./help-images/light/combo-down-dead.webp";
import imgComboDownDeadDark from "./help-images/dark/combo-down-dead.webp";
import { HelpGuide, type HelpGuideKey } from "./HelpGuide";
import { RsiFigure, StochFigure } from "./OscillatorFigure";
import { CloseButton } from "@/components/ui/CloseButton";

/**
 * [차트 분석] 기법 도움말 팝업.
 * 그림은 실제 시세가 아닌 설명용 이미지이고, 문장은 짧고 쉽게 씁니다.
 */
type HelpKey = Exclude<ChartPreset, "none">;

// ─────────────────────────────────────────────────────────────
// 그림 (제미나이로 만든 설명용 이미지. 실제 시세 아님)
// ─────────────────────────────────────────────────────────────

/** 라이트·다크 그림 한 쌍. 바탕이 투명해서 카드 색이 그대로 비친다. 보이는 쪽만 내려받는다(lazy). */
type ThemedImage = { light: StaticImageData; dark: StaticImageData };

function ThemedImg({ src, alt, sizes }: { src: ThemedImage; alt: string; sizes: string }) {
  return (
    <>
      <Image src={src.light} alt={alt} sizes={sizes} className="block h-auto w-full dark:hidden" />
      <Image src={src.dark} alt={alt} sizes={sizes} className="hidden h-auto w-full dark:block" />
    </>
  );
}

function Figure({ src, alt, caption }: { src: ThemedImage; alt: string; caption: string }) {
  return (
    <figure className="overflow-hidden rounded-2xl border border-line bg-surface">
      <ThemedImg src={src} alt={alt} sizes="(max-width: 700px) 100vw, 640px" />
      <figcaption className="border-t border-line bg-surface-2 px-4 py-2 text-[0.9375rem] text-muted">{caption}</figcaption>
    </figure>
  );
}

const MaCrossFigure = () => (
  <Figure src={{ light: imgMaCrossLight, dark: imgMaCrossDark }} alt="골든크로스와 데드크로스 예시" caption="주황 = 짧은 평균선(5일), 초록 = 긴 평균선(20일)" />
);
const MaOrderFigure = () => (
  <Figure src={{ light: imgMaOrderLight, dark: imgMaOrderDark }} alt="정배열과 역배열 예시" caption="왼쪽 정배열: 위에서부터 5·20·60·120일선 / 오른쪽 역배열: 반대 순서" />
);
const SrFigure = () => (
  <Figure src={{ light: imgSrLight, dark: imgSrDark }} alt="지지선, 저항선, 매물대 예시" caption="빨간 점선 = 저항선, 파란 점선 = 지지선, 오른쪽 막대 = 매물대(주황이 가장 많이 거래된 곳)" />
);
const BbFigure = () => (
  <Figure src={{ light: imgBbLight, dark: imgBbDark }} alt="볼린저 밴드 돌파와 이탈 예시" caption="보라 = 위·아래 띠, 주황 점선 = 가운데(20일 평균), 검은 선 = 주가" />
);
const CandleAnatomyFigure = () => (
  <Figure src={{ light: imgCandleAnatomyLight, dark: imgCandleAnatomyDark }} alt="양봉과 음봉 읽는 법" caption="빨강 = 시작보다 올라서 끝난 날(양봉), 파랑 = 내려서 끝난 날(음봉)" />
);

function PatternCard({ title, tone, src, desc }: { title: string; tone: "up" | "down"; src: ThemedImage; desc: string }) {
  return (
    <div className="flex flex-col overflow-hidden rounded-2xl border border-line">
      <div className="bg-surface">
        <ThemedImg src={src} alt={`${title} 예시`} sizes="(max-width: 700px) 50vw, 320px" />
      </div>
      <div className="flex-1 border-t border-line bg-surface-2 px-3 py-2.5">
        <p className={`text-[1.0625rem] font-bold ${tone === "up" ? "text-up" : "text-down"}`}>{title}</p>
        <p className="mt-0.5 text-[0.9375rem] leading-snug">{desc}</p>
      </div>
    </div>
  );
}

function CandlePatternsFigure() {
  return (
    <div className="grid grid-cols-2 gap-2.5">
      <PatternCard title="망치형" tone="up" src={{ light: imgHammerLight, dark: imgHammerDark }} desc="내리던 중 아래로 긴 꼬리. 많이 빠졌다가 다시 올라왔어요." />
      <PatternCard title="장대양봉" tone="up" src={{ light: imgLongBullLight, dark: imgLongBullDark }} desc="몸통이 5% 넘게 긴 빨간 봉, 거래량도 평소의 1.5배 이상." />
      <PatternCard title="상승 장악형" tone="up" src={{ light: imgBullEngulfLight, dark: imgBullEngulfDark }} desc="어제 파란 봉을 오늘 빨간 봉이 통째로 덮었어요." />
      <PatternCard title="하락 장악형" tone="down" src={{ light: imgBearEngulfLight, dark: imgBearEngulfDark }} desc="어제 빨간 봉을 오늘 파란 봉이 통째로 덮었어요." />
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// 내용
// ─────────────────────────────────────────────────────────────

function Points({ items }: { items: ReactNode[] }) {
  return (
    <ul className="space-y-2.5">
      {items.map((t, i) => (
        <li key={i} className="flex gap-3 text-[1.0625rem] leading-relaxed">
          <span aria-hidden className="mt-[0.6rem] size-2 shrink-0 rounded-full bg-ink/60" />
          <span className="break-keep">{t}</span>
        </li>
      ))}
    </ul>
  );
}

/** 주의 상자: "주의" 꼬리표를 따로 한 줄로 두어 본문과 섞여 읽히지 않게 한다 */
function Caution({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-2xl border border-amber-300/70 bg-amber-50 px-4 py-3 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100">
      <p className="flex items-center gap-1.5 text-[0.9375rem] font-bold">
        <TriangleAlert className="size-[1.1em] shrink-0" aria-hidden />
        주의하세요
      </p>
      <p className="mt-1 text-base leading-relaxed break-keep">{children}</p>
    </div>
  );
}

function Lead({ children }: { children: ReactNode }) {
  return <p className="text-xl font-bold leading-snug tracking-tight break-keep">{children}</p>;
}

const B = ({ children, c }: { children: ReactNode; c?: "up" | "down" }) => (
  <strong className={`font-bold ${c === "up" ? "text-up" : c === "down" ? "text-down" : ""}`}>{children}</strong>
);

/** 설정값 한눈에: 숫자 칩 + 뜻 */
function Settings({ items }: { items: { value: string; meaning: ReactNode }[] }) {
  return (
    <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2">
      {items.map((it) => (
        <div key={it.value} className="flex items-start gap-3 rounded-xl bg-surface-2 px-3 py-2.5">
          <dt className="shrink-0 rounded-lg bg-surface px-2 py-0.5 text-base font-bold tabular-nums shadow-card">{it.value}</dt>
          <dd className="text-[0.9375rem] leading-snug break-keep">{it.meaning}</dd>
        </div>
      ))}
    </dl>
  );
}

function OscFigure({ children, caption }: { children: ReactNode; caption: string }) {
  return (
    <figure className="overflow-hidden rounded-2xl border border-line bg-surface">
      <div className="px-2 pt-2">{children}</div>
      <figcaption className="border-t border-line bg-surface-2 px-4 py-2 text-[0.9375rem] text-muted">{caption}</figcaption>
    </figure>
  );
}

const STOCH_CONTENT = (
  <>
    <Lead>최근 8일 동안 주가가 움직인 폭에서, 지금 가격이 위쪽인지 아래쪽인지 0~100 점수로 보여줘요.</Lead>
    <Points
      items={[
        "100에 가까우면 최근 8일 중 가장 높은 쪽, 0에 가까우면 가장 낮은 쪽에서 끝났다는 뜻이에요.",
        <>
          차트 <B>거래량 아래 칸</B>에 따로 그려요. <B>주황 실선</B>이 Slow %K(빠른 선), <B>보라 점선</B>이 Slow %D(느린 선)예요.
        </>,
      ]}
    />
    <Settings
      items={[
        { value: "8", meaning: "최근 8일(주봉은 8주)의 가장 높은 값·낮은 값과 비교해요." },
        { value: "2", meaning: "그 점수를 2일 평균 내서 흔들림을 줄인 게 주황 선(%K)이에요." },
        { value: "3", meaning: "주황 선을 다시 3일 평균 낸 게 보라 선(%D)이에요." },
        { value: "80 / 20", meaning: <>80 위는 <B c="up">과매수</B>(많이 올라 숨찬 상태), 20 아래는 <B c="down">과매도</B>(많이 내려 지친 상태)예요.</> },
      ]}
    />
    <OscFigure caption="주황 = Slow %K, 보라 점선 = Slow %D, 위 빨간 칸 = 80 이상, 아래 파란 칸 = 20 이하">
      <StochFigure />
    </OscFigure>
    <Points
      items={[
        <>
          <B c="up">골든크로스(▲)</B>: 20 근처 아래에서 주황 선이 보라 선을 위로 뚫으면, 지친 주가가 다시 힘을 내는 <B c="up">반등 신호</B>로 봐요.
        </>,
        <>
          <B c="down">데드크로스(▼)</B>: 80 근처 위에서 주황 선이 보라 선을 아래로 뚫으면, 오르던 힘이 빠지는 <B c="down">주의 신호</B>로 봐요.
        </>,
        "20~80 사이에서 두 선이 엇갈리는 건 자주 생겨서 표시하지 않아요.",
      ]}
    />
    <Caution>
      강하게 오르는 때에는 80 위에 오래 머물기도 해요. 과매수라고 바로 내린다는 뜻은 아니니, 이동평균선 같은 큰 흐름과 함께 보세요.
    </Caution>
  </>
);

const RSI_CONTENT = (
  <>
    <Lead>최근 9일 동안 오른 힘과 내린 힘 중 어느 쪽이 셌는지 0~100 점수로 보여줘요.</Lead>
    <Points
      items={[
        "50보다 높으면 오른 힘이, 낮으면 내린 힘이 더 셌다는 뜻이에요.",
        <>
          차트 <B>거래량 아래 칸</B>에 <B>청록색 선</B> 하나로 그려요.
        </>,
      ]}
    />
    <Settings
      items={[
        { value: "9", meaning: "최근 9일(주봉은 9주) 동안의 오르내림으로 계산해요. 짧게 사고파는 데 많이 쓰는 값이에요." },
        { value: "70", meaning: <>위는 <B c="up">과매수</B>. 짧은 기간에 많이 올라 숨찬 상태예요.</> },
        { value: "50", meaning: "가운데 선. 위면 강한 편, 아래면 약한 편이에요." },
        { value: "30", meaning: <>아래는 <B c="down">과매도</B>. 많이 내려 지친 상태예요.</> },
      ]}
    />
    <OscFigure caption="청록 = RSI(9), 위 빨간 칸 = 70 이상, 아래 파란 칸 = 30 이하, 회색 점선 = 50">
      <RsiFigure />
    </OscFigure>
    <Points
      items={[
        <>
          <B c="up">30 돌파(▲)</B>: 30 아래에 있다가 다시 위로 올라오면, 바닥에서 사는 사람이 들어오는 <B c="up">반등 신호</B>로 봐요.
        </>,
        <>
          <B c="up">과열(●)</B>: 70을 위로 뚫으면 단기 과열이에요. 서둘러 따라 사지 않는 게 좋아요.
        </>,
        <>
          <B c="down">70 이탈(▼)</B>: 70 위에 있다가 아래로 꺾이면, 이익을 챙기려는 매도가 나올 수 있다는 <B c="down">주의 신호</B>예요.
        </>,
      ]}
    />
    <Caution>
      강하게 오르는 때에는 RSI가 70 위에 오래 머물 수 있어요. 70을 넘었다고 바로 팔 신호는 아니니, 꺾여 내려오는지를 함께 보세요.
    </Caution>
  </>
);

const CONTENT: Record<Exclude<HelpKey, "ma">, ReactNode> & { ma: null } = {
  ma: null, // MaContent 에서 따로 그림 (가이드 버튼이 섹션 안에 들어가야 해서)
  sr: (
    <>
      <Lead>주가가 자꾸 멈추거나 되돌아온 가격에 가로선을 그은 거예요.</Lead>
      <SrFigure />
      <Points
        items={[
          <>
            <B c="up">저항선</B>: 올라가다가 여러 번 막힌 가격이에요. 이 선을 뚫고 올라가면 더 오를 수도 있어요.
          </>,
          <>
            <B c="down">지지선</B>: 내려가다가 여러 번 버틴 가격이에요. 이 선이 깨지면 더 내릴 수도 있어요.
          </>,
          <>
            <B>1차</B>는 지금 가격에서 가장 가까운 선, <B>2차</B>는 그다음 선이에요. 괄호 안 %는 지금 가격에서 얼마나 떨어져 있는지예요.
          </>,
          <>
            <B>매물대</B>: 차트 오른쪽 가로 막대예요. 막대가 길수록 그 가격에서 많이 사고팔았어요. <B>주황 막대</B>가 가장 많이 거래된 가격대예요.
          </>,
          "그 가격에 산 사람이 많아서, 주가가 다시 그 근처에 오면 멈칫하기 쉬워요.",
        ]}
      />
      <Caution>선은 &quot;지금까지 자주 멈춘 곳&quot;일 뿐이에요. 다음에도 꼭 멈춘다는 뜻은 아니에요.</Caution>
    </>
  ),
  bb: (
    <>
      <Lead>주가가 평소에 움직이는 폭을 위아래 띠로 보여줘요.</Lead>
      <BbFigure />
      <Points
        items={[
          "가운데 점선은 20일 평균이에요. 주가는 대부분 위아래 선 사이에서 움직여요.",
          <>
            위 선을 넘으면 <B c="up">상단 돌파</B>. 짧은 기간에 너무 빨리 올랐다는 뜻(단기 과열)이에요.
          </>,
          <>
            아래 선 밑으로 가면 <B c="down">하단 이탈</B>. 너무 빨리 내렸다는 뜻(단기 과매도)이에요.
          </>,
          <>
            <B>밴드폭</B>은 띠의 넓이예요. 띠가 좁아지면 곧 크게 움직일 수 있어요. 다만 위로 갈지 아래로 갈지는 알 수 없어요.
          </>,
        ]}
      />
      <Caution>힘이 아주 셀 때는 위 선을 타고 계속 오르기도 해요. 돌파했다고 바로 내린다는 뜻은 아니에요.</Caution>
    </>
  ),
  candle: (
    <>
      <Lead>하루 동안의 가격을 막대 하나로 그린 게 캔들(봉)이에요.</Lead>
      <CandleAnatomyFigure />
      <Points
        items={[
          "몸통은 시작한 값과 끝난 값 사이, 위아래 가는 선(꼬리)은 그날 가장 높았던 값과 낮았던 값이에요.",
          "차트에서 아래 네 가지 모양을 찾으면 화살표(빨강 ▲, 파랑 ▼)나 동그라미로 표시해 드려요.",
        ]}
      />
      <CandlePatternsFigure />
      <Caution>캔들 모양은 하루 이틀의 모습이에요. 이동평균선이나 지지·저항선과 함께 보세요.</Caution>
    </>
  ),
  stoch: STOCH_CONTENT,
  rsi: RSI_CONTENT,
};

// ─────────────────────────────────────────────────────────────
// 이동평균선 탭: 같은 평균선으로 보는 두 가지(크로스 = 순간, 배열 = 상태)를 나눠 보여 준다
// ─────────────────────────────────────────────────────────────

function Section({ no, title, sub, children }: { no: number; title: string; sub: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-4 rounded-2xl border border-line bg-surface-2/40 p-4">
      <div className="flex items-start gap-3">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-base font-bold text-on-primary">
          {no}
        </span>
        <div>
          <h3 className="text-lg font-bold leading-snug break-keep">{title}</h3>
          <p className="text-[0.9375rem] text-muted break-keep">{sub}</p>
        </div>
      </div>
      {children}
    </section>
  );
}

function GuideButton({ title, sub, onClick }: { title: string; sub: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-14 items-center gap-3 rounded-2xl border-2 border-up/40 bg-up/5 px-4 py-3 text-left hover:bg-up/10"
    >
      <PlayCircle className="size-7 shrink-0 text-up" aria-hidden />
      <span className="flex-1">
        <span className="block text-base font-bold">{title}</span>
        <span className="block text-sm text-muted break-keep">{sub}</span>
      </span>
      <ChevronRight className="size-5 shrink-0 text-muted" aria-hidden />
    </button>
  );
}

function ComboCard({
  tone,
  order,
  cross,
  verdict,
  desc,
  img,
}: {
  img: ThemedImage;
  tone: "up" | "down" | "flat";
  order: "정배열" | "역배열";
  cross: "골든크로스" | "데드크로스";
  verdict: string;
  desc: string;
}) {
  const box =
    tone === "up"
      ? "border-up/40 bg-up/5"
      : tone === "down"
        ? "border-down/40 bg-down/5"
        : "border-line bg-surface";
  const head = tone === "up" ? "text-up" : tone === "down" ? "text-down" : "text-ink";
  return (
    <div className={`overflow-hidden rounded-2xl border-2 ${box}`}>
      <div className="border-b border-line bg-surface">
        <ThemedImg src={img} alt={`${order}에서 ${cross}가 나온 모습`} sizes="(max-width: 700px) 50vw, 320px" />
      </div>
      <div className="px-3.5 py-3">
        <p className="text-[0.9375rem] font-semibold">
          <span className={order === "정배열" ? "text-up" : "text-down"}>{order}</span>
          <span className="text-muted"> + </span>
          <span className={cross === "골든크로스" ? "text-up" : "text-down"}>{cross}</span>
        </p>
        <p className={`mt-1 text-lg font-bold break-keep ${head}`}>{verdict}</p>
        <p className="mt-0.5 text-[0.9375rem] leading-snug break-keep">{desc}</p>
      </div>
    </div>
  );
}

function MaContent({ onGuide }: { onGuide: (key: HelpGuideKey) => void }) {
  return (
    <>
      <Lead>며칠 동안의 평균 가격을 이어 그린 선이에요.</Lead>
      <Points
        items={[
          <>
            <B>5일선</B>은 최근 1주, <B>20일선</B>은 약 한 달, <B>60일선</B>은 석 달, <B>120일선</B>은 여섯 달 평균이에요.
          </>,
          "주가가 선 위에 있으면 평균보다 비싸게, 아래면 싸게 거래되는 중이에요.",
          <>
            이 선들로 두 가지를 봐요. <B>① 두 선이 엇갈리는 순간</B>과 <B>② 선들이 놓인 순서</B>예요.
          </>,
        ]}
      />
      <Section no={1} title="골든크로스 · 데드크로스" sub="두 선이 엇갈리는 '그날'을 봐요. 흐름이 바뀌는 신호예요.">
        <MaCrossFigure />
        <Points
          items={[
            <>
              짧은 선이 긴 선을 <B c="up">아래에서 위로</B> 뚫으면 <B c="up">골든크로스</B>예요. 오르는 힘이 생겼다는 신호로 봐요.
            </>,
            <>
              <B c="down">위에서 아래로</B> 뚫으면 <B c="down">데드크로스</B>예요. 힘이 약해졌다는 신호로 봐요.
            </>,
          ]}
        />
        <GuideButton title="6단계로 자세히 보기" sub="움직이는 그림과 퀴즈로 차근차근 알려드려요" onClick={() => onGuide("ma-cross")} />
      </Section>
      <Section no={2} title="정배열 · 역배열" sub="선 4개가 놓인 '지금 상태'를 봐요. 흐름이 얼마나 탄탄한지 알려줘요.">
        <MaOrderFigure />
        <Points
          items={[
            <>
              <B c="up">정배열</B>: 위에서부터 5·20·60·120일선 순서. 꾸준히 오르는 중이에요.
            </>,
            <>
              <B c="down">역배열</B>: 순서가 반대. 꾸준히 내리는 중이에요.
            </>,
            <>
              <B>혼조</B>: 선이 섞여 있어요. 방향이 아직 정해지지 않았어요.
            </>,
          ]}
        />
        <GuideButton title="6단계로 자세히 보기" sub="선의 순서로 흐름 읽는 법, 눌림목과 함정까지" onClick={() => onGuide("ma-order")} />
      </Section>
      <Section no={3} title="둘을 함께 보는 법" sub="배열은 '큰 흐름', 크로스는 '타이밍'이에요. 둘을 겹쳐 보면 신호를 얼마나 믿을지 정할 수 있어요.">
        <Points
          items={[
            <>
              먼저 <B>배열</B>로 지금 오르는 판인지 내리는 판인지 봐요. 날씨를 먼저 보는 것과 같아요.
            </>,
            <>
              그다음 <B>크로스</B>가 나오면, 그 흐름과 <B>같은 방향</B>인지 확인해요. 같은 방향이면 믿을 만하고, 반대면 조심해요.
            </>,
          ]}
        />
        <div className="grid grid-cols-2 gap-2.5">
          <ComboCard tone="up" order="정배열" cross="골든크로스"
            img={{ light: imgComboUpGoldenLight, dark: imgComboUpGoldenDark }} verdict="가장 힘 있는 신호" desc="오르는 흐름에 올라타는 순간이에요. 넷 중 가장 믿을 만해요." />
          <ComboCard tone="flat" order="역배열" cross="골든크로스"
            img={{ light: imgComboDownGoldenLight, dark: imgComboDownGoldenDark }} verdict="잠깐 반등일 수 있어요" desc="위에 60·120일선이 천장처럼 눌러요. 그 선들을 넘는지 지켜봐요." />
          <ComboCard tone="flat" order="정배열" cross="데드크로스"
            img={{ light: imgComboUpDeadLight, dark: imgComboUpDeadDark }} verdict="잠시 쉬어가는 중일 수 있어요" desc="20·60일선 근처에서 버티면 다시 오르기도 해요. 깨지면 조심해요." />
          <ComboCard tone="down" order="역배열" cross="데드크로스"
            img={{ light: imgComboDownDeadLight, dark: imgComboDownDeadDark }} verdict="내리는 힘이 강해요" desc="흐름과 신호가 모두 아래쪽이에요. 서두르지 말고 피하는 게 좋아요." />
        </div>
        <Points
          items={[
            <>
              골든크로스 뒤에 선들이 차례로 <B c="up">정배열로 풀리면</B> 진짜 흐름이 바뀐 거예요. 크로스 하나만 보고 서두르지 마세요.
            </>,
          ]}
        />
        <GuideButton title="6단계로 자세히 보기" sub="네 가지 조합 비교, 진짜 흐름이 바뀌는 순간, 퀴즈까지" onClick={() => onGuide("ma-combo")} />
      </Section>
      <Caution>평균선은 지난 가격으로 만들어서 늘 조금 늦게 따라와요. 신호가 나와도 이미 많이 움직인 뒤일 수 있어요.</Caution>
    </>
  );
}

// ─────────────────────────────────────────────────────────────
// 팝업
// ─────────────────────────────────────────────────────────────

export function ChartHelpModal({ open, initial, onClose }: { open: boolean; initial: ChartPreset; onClose: () => void }) {
  const [tab, setTab] = useState<HelpKey>(initial === "none" ? "ma" : initial);
  const [guide, setGuide] = useState<HelpGuideKey | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const guideRef = useRef<HelpGuideKey | null>(null);
  guideRef.current = guide;

  useEffect(() => {
    if (open) setTab(initial === "none" ? "ma" : initial);
    if (!open) setGuide(null);
  }, [open, initial]);

  // Esc: 큰 그림 안내가 열려 있으면 그것만 닫고, 아니면 팝업을 닫음
  useDialog(open, () => (guideRef.current ? setGuide(null) : onClose()), { focusRef: panelRef, restoreFocus: true, capture: true });

  useEffect(() => {
    bodyRef.current?.scrollTo({ top: 0 });
    // 탭이 6개라 좁은 화면에서는 고른 탭이 가려질 수 있음 → 보이게 가로로 밀어 줌
    panelRef.current?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [tab, open]);

  if (!open || typeof document === "undefined") return null;

  if (guide) {
    return createPortal(
      <div
        data-guide-scroll
        className="fixed inset-0 z-[60] overflow-y-auto bg-black/45 backdrop-blur-sm"
        onClick={() => setGuide(null)}
      >
        <div className="flex min-h-full items-center justify-center p-2 sm:p-4">
          <HelpGuide guide={guide} onClose={() => setGuide(null)} />
        </div>
      </div>,
      document.body,
    );
  }

  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/45 backdrop-blur-sm sm:items-center sm:p-4" onClick={onClose}>
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="chart-help-title"
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl bg-surface text-ink shadow-pop outline-none sm:rounded-3xl"
      >
        <div className="flex shrink-0 items-center gap-3 border-b border-line px-5 pb-3 pt-4">
          <h2 id="chart-help-title" className="flex-1 text-xl font-bold">
            차트 기법 쉽게 보기
          </h2>
          <CloseButton label="설명 닫기" onClick={onClose} />
        </div>
        <div role="tablist" aria-label="기법" className="flex shrink-0 gap-1.5 overflow-x-auto border-b border-line px-4 py-2.5">
          {CHART_PRESETS.map((p) => {
            const on = p.value === tab;
            return (
              <button
                key={p.value}
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => setTab(p.value)}
                className={`min-h-12 shrink-0 rounded-xl px-3.5 text-[0.9375rem] font-semibold transition-colors ${
                  on ? "bg-primary text-on-primary" : "bg-surface-2 text-muted hover:text-ink"
                }`}
              >
                {p.label}
              </button>
            );
          })}
        </div>
        <div ref={bodyRef} role="tabpanel" className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 py-5 [&>*]:shrink-0">
          {tab === "sr" && (
            <GuideButton
              title="지지·저항 & 매물대 6단계로 보기"
              sub="막히고 버티는 자리, 역할 바뀜, 속임수까지 차근차근"
              onClick={() => setGuide("sr")}
            />
          )}
          {tab === "bb" && (
            <GuideButton
              title="볼린저 밴드 6단계로 보기"
              sub="띠 안과 밖, 좁아졌다 터지는 순간, 속기 쉬운 함정까지"
              onClick={() => setGuide("bb")}
            />
          )}
          {tab === "candle" && (
            <GuideButton
              title="캔들 패턴 6단계로 보기"
              sub="캔들 읽는 법부터 망치형, 장대양봉, 장악형, 퀴즈까지"
              onClick={() => setGuide("candle")}
            />
          )}
          {tab === "ma" ? <MaContent onGuide={setGuide} /> : CONTENT[tab]}
          <p className="text-sm text-muted">그림은 설명을 위한 예시이며 실제 시세가 아니에요. 모든 신호는 참고용이에요.</p>
        </div>
        <div className="shrink-0 border-t border-line p-3">
          <button
            type="button"
            onClick={onClose}
            className="min-h-12 w-full rounded-xl bg-surface-2 text-base font-semibold hover:bg-surface-3"
          >
            닫기
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
