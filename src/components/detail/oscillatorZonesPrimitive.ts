import type {
  IPrimitivePaneRenderer,
  IPrimitivePaneView,
  ISeriesApi,
  ISeriesPrimitive,
  SeriesAttachedParameter,
  SeriesType,
  Time,
} from "lightweight-charts";
import type { OscZone } from "@/types";

/**
 * 하단 보조지표 패널(0~100)의 배경 음영(과매수·과매도 구간)과 왼쪽 위 제목 글자를 그리는 시리즈 프리미티브.
 * 그릴 때마다 series.priceToCoordinate 로 위치를 구하므로 패널 크기가 바뀌어도 어긋나지 않습니다.
 */
export interface OscZoneColors {
  up: string;
  down: string;
  /** 제목 글자색 */
  text: string;
  /** 제목 뒤 반투명 바탕 (선과 겹쳐도 읽히게) */
  textBg: string;
  /** 제목 글자 크기(px) — 큰 글씨 모드면 함께 커짐 */
  fontSize: number;
  fontFamily: string;
}

type Target = Parameters<IPrimitivePaneRenderer["draw"]>[0];

export class OscillatorZonesPrimitive implements ISeriesPrimitive<Time> {
  private series: ISeriesApi<SeriesType, Time> | null = null;
  private requestUpdate: (() => void) | null = null;
  private readonly views: readonly IPrimitivePaneView[];

  constructor(
    private readonly zones: OscZone[],
    private readonly title: string,
    private colors: OscZoneColors,
  ) {
    // 음영은 선 아래, 제목은 선 위에 그림
    const zoneRenderer: IPrimitivePaneRenderer = { draw: (t) => this.drawZones(t) };
    const titleRenderer: IPrimitivePaneRenderer = { draw: (t) => this.drawTitle(t) };
    this.views = [
      { zOrder: () => "bottom", renderer: () => zoneRenderer },
      { zOrder: () => "top", renderer: () => titleRenderer },
    ];
  }

  attached(param: SeriesAttachedParameter<Time>): void {
    this.series = param.series;
    this.requestUpdate = param.requestUpdate;
  }

  detached(): void {
    this.series = null;
    this.requestUpdate = null;
  }

  paneViews(): readonly IPrimitivePaneView[] {
    return this.views;
  }

  setColors(colors: OscZoneColors): void {
    this.colors = colors;
    this.requestUpdate?.();
  }

  private drawZones(target: Target): void {
    const series = this.series;
    if (!series) return;
    target.useBitmapCoordinateSpace(({ context: ctx, bitmapSize, verticalPixelRatio: vpr }) => {
      for (const z of this.zones) {
        const y1 = series.priceToCoordinate(z.to);
        const y2 = series.priceToCoordinate(z.from);
        if (y1 === null || y2 === null) continue;
        const top = Math.round(Math.min(y1, y2) * vpr);
        const height = Math.round(Math.abs(y2 - y1) * vpr);
        ctx.fillStyle = z.tone === "up" ? this.colors.up : this.colors.down;
        ctx.fillRect(0, top, bitmapSize.width, height);
      }
    });
  }

  private drawTitle(target: Target): void {
    target.useBitmapCoordinateSpace(({ context: ctx, horizontalPixelRatio: hpr, verticalPixelRatio: vpr }) => {
      const { fontSize, fontFamily, text, textBg } = this.colors;
      ctx.font = `600 ${Math.round(fontSize * vpr)}px ${fontFamily}`;
      ctx.textBaseline = "top";
      const x = Math.round(6 * hpr);
      const y = Math.round(4 * vpr);
      const padX = Math.round(5 * hpr);
      const padY = Math.round(3 * vpr);
      ctx.fillStyle = textBg;
      ctx.fillRect(x, y, ctx.measureText(this.title).width + padX * 2, Math.round(fontSize * 1.25 * vpr) + padY * 2);
      ctx.fillStyle = text;
      ctx.fillText(this.title, x + padX, y + padY);
    });
  }
}
