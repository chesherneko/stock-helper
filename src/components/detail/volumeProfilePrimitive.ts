import type {
  IPrimitivePaneRenderer,
  IPrimitivePaneView,
  ISeriesApi,
  ISeriesPrimitive,
  SeriesAttachedParameter,
  SeriesType,
  Time,
} from "lightweight-charts";
import type { VolumeProfile } from "@/types";

/**
 * 매물대(가격대별 거래량) 가로 막대를 캔들 차트 오른쪽 가장자리에 그리는 lightweight-charts v5 시리즈 프리미티브.
 * 그릴 때마다 series.priceToCoordinate 로 위치를 다시 구하므로 확대·이동·크기 변경에도 가격 축과 어긋나지 않습니다.
 */
export interface VolumeProfileColors {
  bar: string;
  poc: string;
}

type Target = Parameters<IPrimitivePaneRenderer["draw"]>[0];

export class VolumeProfilePrimitive implements ISeriesPrimitive<Time> {
  private series: ISeriesApi<SeriesType, Time> | null = null;
  private requestUpdate: (() => void) | null = null;
  private readonly views: readonly IPrimitivePaneView[];

  constructor(
    private profile: VolumeProfile,
    private colors: VolumeProfileColors,
    /** 차트 폭 대비 가장 긴 막대 비율 */
    private readonly maxWidthRatio = 0.3,
  ) {
    const renderer: IPrimitivePaneRenderer = { draw: (t) => this.draw(t) };
    this.views = [{ zOrder: () => "bottom", renderer: () => renderer }];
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

  setColors(colors: VolumeProfileColors): void {
    this.colors = colors;
    this.requestUpdate?.();
  }

  private draw(target: Target): void {
    const series = this.series;
    if (!series) return;
    const { buckets, max_index } = this.profile;
    const maxVol = Math.max(1, ...buckets.map((b) => b.volume));
    target.useBitmapCoordinateSpace(({ context: ctx, bitmapSize, horizontalPixelRatio: hpr, verticalPixelRatio: vpr }) => {
      const maxW = bitmapSize.width * this.maxWidthRatio;
      buckets.forEach((b, i) => {
        const yTop = series.priceToCoordinate(b.price_to);
        const yBottom = series.priceToCoordinate(b.price_from);
        if (yTop === null || yBottom === null || b.volume <= 0) return;
        const top = Math.round(Math.min(yTop, yBottom) * vpr);
        const height = Math.max(1, Math.round(Math.abs(yBottom - yTop) * vpr) - Math.round(1 * vpr));
        const width = Math.max(1, Math.round((b.volume / maxVol) * maxW));
        ctx.fillStyle = i === max_index ? this.colors.poc : this.colors.bar;
        ctx.fillRect(bitmapSize.width - width - Math.round(2 * hpr), top, width, height);
      });
    });
  }
}
