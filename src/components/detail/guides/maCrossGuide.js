/* eslint-disable */
// 원본: 제미나이가 만든 「골든크로스 · 데드크로스」 6단계 가이드(HTML)를 앱 팝업 안에서 돌도록 옮긴 것.
// 그림·문구는 원본 그대로. 바꾼 점: root 안에서만 DOM 을 찾고, 자체 밝게/어둡게 버튼 대신 앱의
// <html class="dark"> 를 따르며(바뀌면 그림도 다시 그림), 닫으면 애니메이션·이벤트를 모두 정리한다.

/**
 * @param {HTMLElement} root
 * @param {{ onClose: () => void }} opts
 * @returns {() => void} 정리 함수
 */
export function mountMaCrossGuide(root, { onClose }) {
  root.innerHTML = `<div
    id="app-modal"
    class="modal-shell theme-surface relative w-full max-w-[540px] rounded-[28px] border overflow-hidden flex flex-col"
    role="dialog"
    aria-labelledby="modal-main-title"
  >
    <!-- 닫기 / 테마 안내 토스트 (alert 미사용) -->
    <div
      id="toast-banner"
      class="toast-style pointer-events-none opacity-0 transition-opacity duration-200 absolute top-4 left-1/2 -translate-x-1/2 z-40 text-[14px] font-bold px-4 py-2.5 rounded-full shadow-lg whitespace-nowrap"
      aria-live="polite"
    >
      실제 앱에서는 도움말 창이 닫혀요
    </div>

    <!-- ================================================================
         1. 팝업 상단 헤더 + 다크모드 수동 전환 토글 + 6단계 필 내비게이션
         ================================================================ -->
    <header class="theme-surface border-b border-theme">
      <div class="px-4 sm:px-5 pt-4 sm:pt-5 pb-3 flex items-start justify-between gap-2">
        <div class="min-w-0 flex-1">
          <div class="flex items-center gap-2 mb-1">
            <span class="btn-primary inline-flex items-center justify-center w-5 h-5 rounded-full text-[12px] font-black shrink-0">?</span>
            <span id="page-counter-badge" class="surface-muted text-sub inline-flex items-center px-2.5 py-0.5 rounded-full text-[13px] font-extrabold tracking-tight">
              1 / 6
            </span>
          </div>
          <h1 id="modal-main-title" class="text-main text-[18.5px] sm:text-[20.5px] font-extrabold tracking-tight leading-snug">
            골든크로스 · 데드크로스
          </h1>
        </div>

        <!-- 우측: 어르신 친화 다크모드 토글 버튼 + 닫기 버튼 -->
        <div class="flex items-center gap-1.5 shrink-0">

          <button
            id="btn-close-modal"
            type="button"
            aria-label="도움말 닫기"
            class="text-muted hover:text-main surface-muted w-11 h-11 flex items-center justify-center rounded-2xl active:scale-95 transition shrink-0"
          >
            <svg class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round">
              <path d="M18 6L6 18M6 6l12 12" />
            </svg>
          </button>
        </div>
      </div>

      <!-- 가로 스크롤 가능한 6단계 필 내비게이션 -->
      <nav aria-label="6단계 학습 페이지 이동" class="px-4 pb-3.5">
        <div id="pill-nav" class="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
          <!-- JS로 6개 필 생성 -->
        </div>
      </nav>
    </header>

    <!-- ================================================================
         2. 본문 동적 콘텐츠 영역 (좌우 스와이프 지원)
         ================================================================ -->
    <section id="page-viewport" class="px-4 sm:px-5 pt-4 pb-4 flex-1">
      <!-- 현재 페이지 내용이 여기에 렌더링됨 -->
    </section>

    <!-- ================================================================
         3. 하단 큰 이전 / 다음 내비게이션 바
         ================================================================ -->
    <footer class="surface-footer theme-surface px-4 sm:px-5 py-3.5 border-t">
      <div class="flex items-center gap-2.5">
        <button
          id="btn-prev"
          type="button"
          class="btn-secondary theme-surface flex-1 min-h-[52px] px-4 rounded-2xl border-2 active:scale-[0.98] disabled:opacity-35 disabled:pointer-events-none text-[16px] sm:text-[17px] font-extrabold flex items-center justify-center gap-1.5 transition"
        >
          <svg class="w-5 h-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">
            <path d="M15 18l-6-6 6-6" />
          </svg>
          <span>이전</span>
        </button>

        <button
          id="btn-next"
          type="button"
          class="btn-primary theme-surface flex-[1.35] min-h-[52px] px-4 rounded-2xl active:scale-[0.98] text-[16px] sm:text-[17px] font-extrabold flex items-center justify-center gap-1.5 shadow-sm transition"
        >
          <span id="btn-next-label">다음</span>
          <svg id="btn-next-icon" class="w-5 h-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linejoin="round">
            <path d="M9 18l6-6-6-6" />
          </svg>
        </button>
      </div>
      <p class="text-muted text-center text-[12.5px] font-medium mt-2">
        좌우로 밀거나 키보드 화살표(← →)로도 넘길 수 있어요
      </p>
    </footer>
  </div>`;
  const $id = (id) => root.querySelector('#' + id);
  const cleanups = [];
  const on = (target, type, fn, opts) => {
    target.addEventListener(type, fn, opts);
    cleanups.push(() => target.removeEventListener(type, fn, opts));
  };

    /**
     * ============================================================================
     * 1. 한국 주식 고정 색상 상수 (라이트/다크 모든 테마에서 절대 변하지 않음)
     *    - 상승·양봉·골든크로스 강조: #E53935 (빨강)
     *    - 하락·음봉·데드크로스 강조: #1E88E5 (파랑)
     *    - 보합 회색: #6B7280
     *    - 5일 이동평균선(빠른 선): #F59E0B (주황)
     *    - 20일 이동평균선(느린 선): #10B981 (초록)
     * ============================================================================
     */
    const COLORS = {
      up: '#E53935',
      down: '#1E88E5',
      flat: '#6B7280',
      ma5: '#F59E0B',
      ma20: '#10B981'
    };

    const THEME_STORAGE_KEY = 'chart_guide_theme';

    const PAGES_META = [
      { id: 1, pill: '1. 기본 개념' },
      { id: 2, pill: '2. 진짜 vs 가짜' },
      { id: 3, pill: '3. 분할 대응' },
      { id: 4, pill: '4. 늦는 신호' },
      { id: 5, pill: '5. 횡보 함정' },
      { id: 6, pill: '6. 퀴즈·정리' }
    ];

    /**
     * 현재 테마(라이트/다크)에 맞춘 Canvas 실시간 드로잉 팔레트 반환
     * - 테마 전환 시 애니메이션 끊김 없이 즉시 새 팔레트로 다시 그려짐
     */
    function isDarkMode() {
      return document.documentElement.classList.contains('dark');
    }

    function getCanvasTheme() {
      const dark = isDarkMode();
      return {
        dark,
        bg: dark ? '#0F172A' : '#FFFFFF',
        grid: dark ? 'rgba(148, 163, 184, 0.16)' : '#ECEFF3',
        divider: dark ? '#2D3B52' : '#E5E7EB',
        labelMuted: dark ? '#94A3B8' : '#6B7280',
        ma5Label: dark ? '#FCD34D' : '#D97706',
        ma20Label: dark ? '#6EE7B7' : '#059669',
        dotStroke: dark ? '#0F172A' : '#FFFFFF',
        candleActiveAlpha: dark ? 0.56 : 0.36,
        candleFutureAlpha: dark ? 0.18 : 0.12,
        volFuture: dark ? 'rgba(148, 163, 184, 0.18)' : '#E5E7EB',
        volUpSoft: dark ? 'rgba(229, 57, 53, 0.58)' : '#FCA5A5',
        volDownSoft: dark ? 'rgba(30, 136, 229, 0.58)' : '#93C5FD',
        volWeak: dark ? '#64748B' : '#9CA3AF',
        boxFill: dark ? 'rgba(148, 163, 184, 0.11)' : 'rgba(107, 114, 128, 0.08)',
        boxStroke: dark ? 'rgba(148, 163, 184, 0.42)' : 'rgba(107, 114, 128, 0.32)',
        boxLabel: dark ? '#CBD5E1' : '#6B7280',
        extremeBg: dark ? '#F8FAFC' : '#111827',
        extremeText: dark ? '#0F172A' : '#FFFFFF',
        lagBadgeBg: dark ? '#1E293B' : '#FFFFFF',
        lagUpText: dark ? '#FCA5A5' : '#E53935',
        lagDownText: dark ? '#93C5FD' : '#1E88E5',
        lagUpShade: dark ? 'rgba(229, 57, 53, 0.19)' : 'rgba(229, 57, 53, 0.10)',
        lagDownShade: dark ? 'rgba(30, 136, 229, 0.21)' : 'rgba(30, 136, 229, 0.10)',
        neutralBadgeBg: dark ? '#334155' : '#374151',
        badgeShadow: dark ? 'rgba(0, 0, 0, 0.45)' : 'rgba(15, 23, 42, 0.15)'
      };
    }

    /**
     * ============================================================================
     * 2. 실제 단순이동평균(5일·20일 SMA) 기반 합성 OHLC + 거래량 생성기
     *    - 앞 20봉 워밍업으로 가시 구간 전체의 진짜 SMA5 / SMA20 계산
     *    - 교차점은 수학적 선형 보간으로 정확히 일치시킴
     *    - 가격 숫자·날짜·종목명은 화면에 절대 출력하지 않음
     * ============================================================================
     */
    function computeSmaDataset({ warmup, visible, volumes, wickSeed = 1, customLows = {}, customHighs = {} }) {
      const allCloses = [...warmup, ...visible];
      const sma5All = [];
      const sma20All = [];

      for (let i = 0; i < allCloses.length; i++) {
        if (i >= 4) {
          let s5 = 0;
          for (let k = i - 4; k <= i; k++) s5 += allCloses[k];
          sma5All.push(s5 / 5);
        } else {
          sma5All.push(null);
        }

        if (i >= 19) {
          let s20 = 0;
          for (let k = i - 19; k <= i; k++) s20 += allCloses[k];
          sma20All.push(s20 / 20);
        } else {
          sma20All.push(null);
        }
      }

      const startIdx = warmup.length;
      const count = visible.length;
      const candles = [];
      const ma5 = [];
      const ma20 = [];
      const vols = [];

      const upperPattern = [1.8, 1.3, 2.2, 1.4, 1.9, 1.5, 2.4, 1.6, 1.2, 2.0, 1.7, 1.4];
      const lowerPattern = [1.4, 2.1, 1.3, 1.9, 1.5, 2.3, 1.8, 1.4, 2.0, 1.6, 1.3, 1.7];

      for (let i = 0; i < count; i++) {
        const idx = startIdx + i;
        const prevClose = allCloses[idx - 1];
        const close = allCloses[idx];
        const diff = close - prevClose;

        let open = prevClose + (diff > 0 ? -0.35 : diff < 0 ? 0.35 : 0);
        if (Math.abs(close - open) < 0.7) {
          open = close + (diff >= 0 ? -0.8 : 0.8);
        }
        const isUp = close >= open;
        const bodyTop = Math.max(open, close);
        const bodyBot = Math.min(open, close);

        const uWick = upperPattern[(i + wickSeed) % upperPattern.length];
        const lWick = lowerPattern[(i + wickSeed * 2) % lowerPattern.length];

        const high = customHighs[i] !== undefined ? customHighs[i] : bodyTop + uWick;
        const low = customLows[i] !== undefined ? customLows[i] : bodyBot - lWick;

        candles.push({ index: i, open, close, high, low, isUp });
        ma5.push(sma5All[idx]);
        ma20.push(sma20All[idx]);
        vols.push(volumes && volumes[i] !== undefined ? volumes[i] : 28 + ((i * 7 + wickSeed * 5) % 16));
      }

      const crosses = [];
      for (let i = 0; i < count - 1; i++) {
        const dA = ma5[i] - ma20[i];
        const dB = ma5[i + 1] - ma20[i + 1];
        if ((dA <= 0 && dB > 0) || (dA >= 0 && dB < 0)) {
          const denom = dB - dA;
          if (Math.abs(denom) > 1e-6) {
            const t = (0 - dA) / denom;
            const cIdx = i + t;
            const cVal = ma5[i] + t * (ma5[i + 1] - ma5[i]);
            const type = dB > dA ? 'golden' : 'dead';
            crosses.push({ index: cIdx, value: cVal, type });
          }
        }
      }

      let minV = Infinity;
      let maxV = -Infinity;
      for (let i = 0; i < count; i++) {
        minV = Math.min(minV, candles[i].low, ma5[i], ma20[i]);
        maxV = Math.max(maxV, candles[i].high, ma5[i], ma20[i]);
      }

      return { count, candles, ma5, ma20, vols, crosses, minV, maxV };
    }

    const DATASETS = (() => {
      // [Page 1] 기본 골든크로스 & 데드크로스 (정확한 대칭)
      const p1GoldenWarmup = [
        84, 83, 81, 80, 78, 76, 74, 72, 70, 68,
        66, 64, 62, 60, 58, 56, 54, 52, 50, 48
      ];
      const p1GoldenVisible = [
        45, 42, 38, 34, 30, 26, 23, 25, 29, 35,
        42, 49, 55, 60, 64, 68, 71, 74, 77, 80,
        82, 85, 87, 89
      ];
      const p1Golden = computeSmaDataset({
        warmup: p1GoldenWarmup,
        visible: p1GoldenVisible,
        wickSeed: 1
      });
      const p1Dead = computeSmaDataset({
        warmup: p1GoldenWarmup.map((v) => 112 - v),
        visible: p1GoldenVisible.map((v) => 112 - v),
        wickSeed: 3
      });

      // [Page 2A] 힘 있는 진짜 신호: 20일선 완만/상향 + 거래량 폭발
      const p2Real = computeSmaDataset({
        warmup: [
          62, 59, 56, 53, 50, 47, 45, 43, 41, 39,
          38, 37, 37, 36, 36, 36, 36, 36, 36, 36
        ],
        visible: [
          36, 35, 34, 34, 35, 36, 35, 36, 37, 41,
          46, 52, 58, 63, 67, 70, 73, 75, 78, 80,
          82, 84, 86, 87
        ],
        volumes: [
          22, 20, 18, 19, 21, 20, 18, 22, 26, 64,
          90, 98, 86, 68, 56, 50, 46, 48, 52, 44,
          42, 46, 44, 42
        ],
        wickSeed: 2
      });

      // [Page 2B] 힘 없는 가짜 신호: 20일선 급하락 + 거래량 부족 -> 다시 급락
      const p2Fake = computeSmaDataset({
        warmup: [
          90, 89, 88, 86, 84, 82, 80, 78, 76, 74,
          72, 70, 68, 66, 64, 62, 60, 58, 56, 54
        ],
        visible: [
          51, 48, 45, 42, 39, 36, 35, 41, 48, 54,
          56, 55, 54, 49, 44, 39, 35, 32, 29, 27,
          25, 23, 21, 20
        ],
        volumes: [
          36, 34, 38, 35, 32, 30, 24, 22, 20, 19,
          17, 16, 18, 26, 34, 40, 38, 34, 32, 30,
          28, 30, 29, 27
        ],
        wickSeed: 4
      });

      // [Page 3] 실전 분할 대응: ① 골든크로스 -> ② 20일선 눌림목 버팀 -> ③ 데드크로스
      const p3Timing = computeSmaDataset({
        warmup: [
          58, 57, 56, 55, 54, 52, 50, 48, 46, 44,
          42, 40, 38, 36, 34, 33, 32, 31, 30, 29
        ],
        visible: [
          28, 26, 25, 27, 30, 34, 39, 44, 48, 52,
          55, 56, 52, 47, 43, 42, 47, 53, 60, 67,
          73, 78, 82, 85, 86, 84, 80, 74, 67, 60,
          54, 49, 45, 42, 39, 36
        ],
        customLows: { 14: 40.5, 15: 39.2 },
        wickSeed: 5
      });

      // [Page 4] 후행성: 진짜 바닥(5번 봉)과 골든크로스 시점 사이 간격
      const p4BottomWarmup = [
        86, 84, 82, 80, 78, 76, 74, 72, 70, 68,
        66, 64, 62, 60, 58, 56, 54, 52, 50, 48
      ];
      const p4BottomVisible = [
        45, 40, 35, 30, 24, 20, 25, 32, 39, 46,
        52, 57, 61, 65, 68, 71, 74, 76, 78, 80,
        82, 84, 85, 86, 87, 88
      ];
      const p4Bottom = computeSmaDataset({
        warmup: p4BottomWarmup,
        visible: p4BottomVisible,
        customLows: { 5: 17.8 },
        wickSeed: 2
      });
      const p4Top = computeSmaDataset({
        warmup: p4BottomWarmup.map((v) => 108 - v),
        visible: p4BottomVisible.map((v) => 108 - v),
        customHighs: { 5: 90.2 },
        wickSeed: 4
      });

      // [Page 5] 횡보장 속임수: 좁은 박스권 안에서 정확히 4번 연달아 꼬임
      const p5Sideways = computeSmaDataset({
        warmup: [
          52, 53, 52, 51, 52, 53, 54, 53, 52, 51,
          52, 53, 52, 51, 52, 53, 52, 51, 50, 49
        ],
        visible: [
          47, 45, 46, 50, 55, 59, 58, 55, 50, 46,
          44, 46, 49, 54, 59, 60, 57, 52, 47, 45,
          46, 48, 50, 51, 49, 48
        ],
        wickSeed: 6
      });

      return { p1Golden, p1Dead, p2Real, p2Fake, p3Timing, p4Bottom, p4Top, p5Sideways };
    })();

    /**
     * ============================================================================
     * 3. Canvas 드로잉 공용 유틸리티 (다크모드 발광 효과 + 경계 클램핑 말풍선)
     * ============================================================================
     */
    function easeOutCubic(t) {
      return 1 - Math.pow(1 - Math.max(0, Math.min(1, t)), 3);
    }

    function easeInOutQuad(t) {
      const x = Math.max(0, Math.min(1, t));
      return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
    }

    function drawRoundRect(ctx, x, y, w, h, r) {
      const radius = Math.min(r, w / 2, h / 2);
      ctx.beginPath();
      ctx.moveTo(x + radius, y);
      ctx.arcTo(x + w, y, x + w, y + h, radius);
      ctx.arcTo(x + w, y + h, x, y + h, radius);
      ctx.arcTo(x, y + h, x, y, radius);
      ctx.arcTo(x, y, x + w, y, radius);
      ctx.closePath();
    }

    function syncCanvasSize(canvas) {
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      const rect = canvas.getBoundingClientRect();
      const cssW = Math.max(220, Math.round(rect.width));
      const cssH = Math.max(140, Math.round(rect.height));
      const targetW = Math.round(cssW * dpr);
      const targetH = Math.round(cssH * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      const ctx = canvas.getContext('2d');
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      return { ctx, w: cssW, h: cssH };
    }

    // 캔버스 배경을 현재 테마 차트 패널 색으로 채우기
    function fillChartBg(ctx, w, h, theme) {
      ctx.fillStyle = theme.bg;
      ctx.fillRect(0, 0, w, h);
    }

    // Catmull-Rom 부드러운 이동평균선 렌더링 (다크모드에서 은은한 발광감 부여)
    function strokeSmoothLine(ctx, pts, color, lineWidth, clipX, w, h, theme) {
      if (pts.length < 2) return;
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, Math.max(0, clipX), h);
      ctx.clip();

      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 0; i < pts.length - 1; i++) {
        const p0 = pts[i === 0 ? i : i - 1];
        const p1 = pts[i];
        const p2 = pts[i + 1];
        const p3 = pts[i + 2 < pts.length ? i + 2 : i + 1];

        const cp1x = p1.x + (p2.x - p0.x) / 6;
        const cp1y = p1.y + (p2.y - p0.y) / 6;
        const cp2x = p2.x - (p3.x - p1.x) / 6;
        const cp2y = p2.y - (p3.y - p1.y) / 6;
        ctx.bezierCurveTo(cp1x, cp1y, cp2x, cp2y, p2.x, p2.y);
      }

      ctx.strokeStyle = color;
      ctx.lineWidth = lineWidth;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      if (theme && theme.dark) {
        ctx.shadowColor = color;
        ctx.shadowBlur = 7;
      }
      ctx.stroke();
      ctx.restore();
    }

    function getYAtX(pts, targetX) {
      if (targetX <= pts[0].x) return pts[0].y;
      if (targetX >= pts[pts.length - 1].x) return pts[pts.length - 1].y;
      for (let i = 0; i < pts.length - 1; i++) {
        if (targetX >= pts[i].x && targetX <= pts[i + 1].x) {
          const r = (targetX - pts[i].x) / (pts[i + 1].x - pts[i].x || 1);
          return pts[i].y + r * (pts[i + 1].y - pts[i].y);
        }
      }
      return pts[pts.length - 1].y;
    }

    function drawSoftGrid(ctx, padL, padR, padT, plotH, w, theme, rows = 3) {
      ctx.save();
      ctx.strokeStyle = theme.grid;
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 4]);
      for (let i = 1; i <= rows; i++) {
        const y = padT + (plotH * i) / (rows + 1);
        ctx.beginPath();
        ctx.moveTo(padL, y);
        ctx.lineTo(w - padR, y);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 한국식 배경 캔들 (양봉 #E53935 / 음봉 #1E88E5)
    function drawCandles(ctx, dataset, xForIdx, yForVal, currentX, candleW, theme, alphaOverride = null) {
      const activeA = alphaOverride !== null ? alphaOverride : theme.candleActiveAlpha;
      const futureA = theme.candleFutureAlpha;
      ctx.save();
      for (let i = 0; i < dataset.count; i++) {
        const c = dataset.candles[i];
        const x = xForIdx(i);
        const yH = yForVal(c.high);
        const yL = yForVal(c.low);
        const yO = yForVal(c.open);
        const yC = yForVal(c.close);
        const top = Math.min(yO, yC);
        const bodyH = Math.max(2.5, Math.abs(yC - yO));
        const col = c.isUp ? COLORS.up : COLORS.down;

        ctx.globalAlpha = x <= currentX + 3 ? activeA : futureA;
        ctx.strokeStyle = col;
        ctx.fillStyle = col;
        ctx.lineWidth = 1.4;

        ctx.beginPath();
        ctx.moveTo(x, yH);
        ctx.lineTo(x, yL);
        ctx.stroke();

        drawRoundRect(ctx, x - candleW / 2, top, candleW, bodyH, 1.5);
        ctx.fill();
      }
      ctx.restore();
    }

    // 교차점 동심원 펄스 + 중심점
    function drawCrossMarker(ctx, cx, cy, color, pulseTimeSec, theme, scale = 1) {
      ctx.save();
      for (let k = 0; k < 2; k++) {
        const phase = ((pulseTimeSec + k * 0.5) % 1.4) / 1.4;
        const r = (9 + phase * 18) * scale;
        const alpha = (1 - phase) * (theme.dark ? 0.85 : 0.7);
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.strokeStyle = color;
        ctx.globalAlpha = alpha;
        ctx.lineWidth = 2.5;
        ctx.stroke();
      }
      ctx.globalAlpha = theme.dark ? 0.25 : 0.16;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(cx, cy, 13 * scale, 0, Math.PI * 2);
      ctx.fill();

      ctx.globalAlpha = 1;
      ctx.fillStyle = color;
      ctx.strokeStyle = theme.dotStroke;
      ctx.lineWidth = 2.6;
      if (theme.dark) {
        ctx.shadowColor = color;
        ctx.shadowBlur = 10;
      }
      ctx.beginPath();
      ctx.arc(cx, cy, 6.2 * scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    function drawThickArrow(ctx, x1, y1, x2, y2, color, theme, progress = 1, width = 4.6) {
      if (progress <= 0.02) return;
      const curX = x1 + (x2 - x1) * progress;
      const curY = y1 + (y2 - y1) * progress;
      const angle = Math.atan2(y2 - y1, x2 - x1);
      const headLen = 12;

      ctx.save();
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = width;
      ctx.lineCap = 'round';
      if (theme && theme.dark) {
        ctx.shadowColor = color;
        ctx.shadowBlur = 8;
      }

      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(curX, curY);
      ctx.stroke();

      if (progress > 0.65) {
        ctx.globalAlpha = Math.min(1, (progress - 0.65) / 0.25);
        ctx.beginPath();
        ctx.moveTo(curX, curY);
        ctx.lineTo(curX - headLen * Math.cos(angle - 0.52), curY - headLen * Math.sin(angle - 0.52));
        ctx.lineTo(curX - headLen * Math.cos(angle + 0.52), curY - headLen * Math.sin(angle + 0.52));
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    // 경계 클램핑 말풍선 배지 (테마 그림자/테두리 대응)
    function drawCalloutBadge(ctx, text, anchorX, anchorY, direction, bgColor, canvasW, canvasH, theme, options = {}) {
      const fontSize = options.fontSize || 12.5;
      const padX = options.padX || 10;
      const badgeH = options.height || 26;
      const offset = options.offset !== undefined ? options.offset : 22;
      const textColor = options.textColor || '#FFFFFF';
      const borderColor = options.borderColor || (theme.dark ? 'rgba(255,255,255,0.14)' : null);
      const alpha = options.alpha !== undefined ? options.alpha : 1;

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = `800 ${fontSize}px 'Noto Sans KR', sans-serif`;
      const textW = ctx.measureText(text).width;
      const badgeW = textW + padX * 2;

      let bx = anchorX - badgeW / 2;
      bx = Math.max(6, Math.min(canvasW - badgeW - 6, bx));

      let by;
      if (direction === 'above') {
        by = Math.max(6, anchorY - offset - badgeH);
      } else {
        by = Math.min(canvasH - badgeH - 6, anchorY + offset);
      }

      if (!options.noPointer) {
        const tipX = Math.max(bx + 10, Math.min(bx + badgeW - 10, anchorX));
        ctx.fillStyle = bgColor;
        ctx.beginPath();
        if (direction === 'above') {
          const baseY = by + badgeH - 1;
          ctx.moveTo(tipX - 5, baseY);
          ctx.lineTo(tipX + 5, baseY);
          ctx.lineTo(tipX, Math.min(anchorY - 6, baseY + 7));
        } else {
          const baseY = by + 1;
          ctx.moveTo(tipX - 5, baseY);
          ctx.lineTo(tipX + 5, baseY);
          ctx.lineTo(tipX, Math.max(anchorY + 6, baseY - 7));
        }
        ctx.closePath();
        ctx.fill();
      }

      ctx.shadowColor = theme.badgeShadow;
      ctx.shadowBlur = 10;
      ctx.shadowOffsetY = 2;
      drawRoundRect(ctx, bx, by, badgeW, badgeH, badgeH / 2);
      ctx.fillStyle = bgColor;
      ctx.fill();

      ctx.shadowColor = 'transparent';
      if (borderColor) {
        ctx.strokeStyle = borderColor;
        ctx.lineWidth = options.borderColor ? 1.7 : 1;
        ctx.stroke();
      }

      ctx.fillStyle = textColor;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, bx + badgeW / 2, by + badgeH / 2 + 0.5);
      ctx.restore();
    }

    function drawEndLineLabels(ctx, xEnd, y5, y20, theme, alpha = 1) {
      if (alpha <= 0.02) return;
      let ly5 = y5;
      let ly20 = y20;
      if (Math.abs(ly5 - ly20) < 15) {
        if (ly5 <= ly20) { ly5 -= 7; ly20 += 7; }
        else { ly5 += 7; ly20 -= 7; }
      }
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = `800 12px 'Noto Sans KR', sans-serif`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = theme.ma5Label;
      ctx.fillText('5일', xEnd + 6, ly5);
      ctx.fillStyle = theme.ma20Label;
      ctx.fillText('20일', xEnd + 6, ly20);
      ctx.restore();
    }

    function drawMovingTips(ctx, curX, y5, y20, theme, visible = true) {
      if (!visible) return;
      ctx.save();
      [
        { y: y20, c: COLORS.ma20, r: 4.5 },
        { y: y5, c: COLORS.ma5, r: 5 }
      ].forEach((dot) => {
        ctx.beginPath();
        ctx.arc(curX, dot.y, dot.r, 0, Math.PI * 2);
        ctx.fillStyle = dot.c;
        ctx.strokeStyle = theme.dotStroke;
        ctx.lineWidth = 2;
        ctx.fill();
        ctx.stroke();
      });
      ctx.restore();
    }

    /**
     * ============================================================================
     * 4. 전역 앱 상태 및 애니메이션 / 테마 동기화 엔진
     * ============================================================================
     */
    const appState = {
      currentPage: 1,
      isPaused: false,
      animStartTime: 0,
      pausedElapsed: 0,
      rafId: null,
      activeRenderers: [],

      // 페이지별 세부 상태
      p1Mode: 'compare',      // 'compare' | 'golden' | 'dead'
      p1Step: 0,              // 0(자동) | 1 | 2 | 3
      p2Scenario: 'real',     // 'real' | 'fake' | 'both'
      p3Step: 0,              // 0(자동) | 1 | 2 | 3
      p4Mode: 'bottom',       // 'bottom' | 'top'
      quizAnswers: { q1: null, q2: null }
    };

    const pageViewport = $id('page-viewport');
    const pillNav = $id('pill-nav');
    const pageCounterBadge = $id('page-counter-badge');
    const btnPrev = $id('btn-prev');
    const btnNext = $id('btn-next');
    const btnNextLabel = $id('btn-next-label');
    const btnNextIcon = $id('btn-next-icon');
    const btnCloseModal = $id('btn-close-modal');
    const toastBanner = $id('toast-banner');

    let toastTimer = null;
    function showToast(msg) {
      toastBanner.textContent = msg;
      toastBanner.classList.remove('opacity-0');
      toastBanner.classList.add('opacity-100');
      if (toastTimer) clearTimeout(toastTimer);
      toastTimer = setTimeout(() => {
        toastBanner.classList.remove('opacity-100');
        toastBanner.classList.add('opacity-0');
      }, 2000);
    }

    /* ---------------------- 다크모드: 앱의 <html class="dark"> 를 그대로 따른다 ---------------------- */
    function rerenderForTheme() {
      if (appState.activeRenderers.length > 0) {
        const t = appState.isPaused ? appState.pausedElapsed : (performance.now() - appState.animStartTime);
        appState.activeRenderers.forEach((fn) => fn(t));
      }
    }
    const themeObserver = new MutationObserver(rerenderForTheme);
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    cleanups.push(() => themeObserver.disconnect());

    /* ---------------------- 애니메이션 루프 제어 ---------------------- */
    function stopAnimation() {
      if (appState.rafId) {
        cancelAnimationFrame(appState.rafId);
        appState.rafId = null;
      }
    }

    function startAnimation(initialElapsed = 0) {
      stopAnimation();
      appState.isPaused = false;
      appState.pausedElapsed = initialElapsed;
      appState.animStartTime = performance.now() - initialElapsed;
      updatePlaybackControlsUI();

      const tick = (now) => {
        if (appState.isPaused) return;
        const elapsed = now - appState.animStartTime;
        appState.pausedElapsed = elapsed;
        for (let i = 0; i < appState.activeRenderers.length; i++) {
          appState.activeRenderers[i](elapsed);
        }
        appState.rafId = requestAnimationFrame(tick);
      };

      for (let i = 0; i < appState.activeRenderers.length; i++) {
        appState.activeRenderers[i](initialElapsed);
      }
      appState.rafId = requestAnimationFrame(tick);
    }

    function pauseAt(targetElapsed) {
      stopAnimation();
      appState.isPaused = true;
      appState.pausedElapsed = targetElapsed;
      updatePlaybackControlsUI();
      appState.activeRenderers.forEach((fn) => fn(targetElapsed));
    }

    function togglePausePlay() {
      if (appState.activeRenderers.length === 0) return;
      if (appState.isPaused) {
        startAnimation(appState.pausedElapsed);
      } else {
        stopAnimation();
        appState.isPaused = true;
        updatePlaybackControlsUI();
      }
    }

    function replayAnimation() {
      if (appState.activeRenderers.length === 0) return;
      if (appState.currentPage === 1) {
        appState.p1Step = 0;
        highlightP1StepButtons(0);
      }
      if (appState.currentPage === 3) {
        appState.p3Step = 0;
        highlightP3StepButtons(0);
      }
      startAnimation(0);
    }

    function updatePlaybackControlsUI() {
      const pauseBtn = $id('btn-pause-play');
      if (!pauseBtn) return;
      if (appState.isPaused) {
        pauseBtn.innerHTML = `
          <svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.14v14l11-7-11-7z"/></svg>
          <span>계속 보기</span>
        `;
        pauseBtn.classList.remove('btn-secondary');
        pauseBtn.classList.add('tint-up');
      } else {
        pauseBtn.innerHTML = `
          <svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="5" width="4.5" height="14" rx="1.2"/><rect x="13.5" y="5" width="4.5" height="14" rx="1.2"/></svg>
          <span>일시정지</span>
        `;
        pauseBtn.classList.add('btn-secondary');
        pauseBtn.classList.remove('tint-up');
      }
    }

    // 공용 차트 상단 범례
    function renderLegendHtml(extraHtml = '') {
      return `
        <div class="surface-sub theme-surface flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 py-2 px-3 rounded-2xl border mb-3">
          <div class="flex items-center gap-1.5">
            <span class="inline-block w-5 h-[4px] rounded-full bg-[#F59E0B]"></span>
            <span class="text-main text-[13.5px] font-bold">5일선<span class="text-muted font-medium">(빠른 선)</span></span>
          </div>
          <div class="flex items-center gap-1.5">
            <span class="inline-block w-5 h-[4px] rounded-full bg-[#10B981]"></span>
            <span class="text-main text-[13.5px] font-bold">20일선<span class="text-muted font-medium">(느린 선)</span></span>
          </div>
          ${extraHtml}
        </div>
      `;
    }

    // 공용 하단 재생 컨트롤 바 (1페이지는 '핵심 순간 멈추기' 포함 3버튼 지원)
    function renderPlaybackBarHtml(includeFreezeCross = false) {
      if (includeFreezeCross) {
        return `
          <div class="grid grid-cols-3 gap-1.5 mt-3">
            <button
              id="btn-replay"
              type="button"
              class="btn-primary theme-surface min-h-[44px] px-2 rounded-xl active:scale-[0.98] text-[13.5px] sm:text-[14px] font-extrabold flex items-center justify-center gap-1 transition"
            >
              <svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                <path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5" />
              </svg>
              <span>다시 보기</span>
            </button>
            <button
              id="btn-freeze-cross"
              type="button"
              class="tint-warn theme-surface min-h-[44px] px-2 rounded-xl border active:scale-[0.98] text-[13px] sm:text-[14px] font-extrabold flex items-center justify-center gap-1 transition"
            >
              <span>핵심 멈춤</span>
            </button>
            <button
              id="btn-pause-play"
              type="button"
              class="btn-secondary theme-surface min-h-[44px] px-2 rounded-xl border-2 active:scale-[0.98] text-[13.5px] sm:text-[14px] font-extrabold flex items-center justify-center gap-1 transition"
            >
              <svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="5" width="4.5" height="14" rx="1.2"/><rect x="13.5" y="5" width="4.5" height="14" rx="1.2"/></svg>
              <span>일시정지</span>
            </button>
          </div>
        `;
      }
      return `
        <div class="grid grid-cols-2 gap-2 mt-3">
          <button
            id="btn-replay"
            type="button"
            class="btn-primary theme-surface min-h-[44px] px-3 rounded-xl active:scale-[0.98] text-[14.5px] font-extrabold flex items-center justify-center gap-1.5 transition"
          >
            <svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
              <path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5" />
            </svg>
            <span>다시 보기</span>
          </button>
          <button
            id="btn-pause-play"
            type="button"
            class="btn-secondary theme-surface min-h-[44px] px-3 rounded-xl border-2 active:scale-[0.98] text-[14.5px] font-extrabold flex items-center justify-center gap-1.5 transition"
          >
            <svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="5" width="4.5" height="14" rx="1.2"/><rect x="13.5" y="5" width="4.5" height="14" rx="1.2"/></svg>
            <span>일시정지</span>
          </button>
        </div>
      `;
    }

    function bindPlaybackBarEvents(freezeElapsedMs = null) {
      const replayBtn = $id('btn-replay');
      const pauseBtn = $id('btn-pause-play');
      const freezeBtn = $id('btn-freeze-cross');
      if (replayBtn) replayBtn.addEventListener('click', replayAnimation);
      if (pauseBtn) pauseBtn.addEventListener('click', togglePausePlay);
      if (freezeBtn && freezeElapsedMs !== null) {
        freezeBtn.addEventListener('click', () => {
          if (appState.currentPage === 1) {
            appState.p1Step = 2;
            highlightP1StepButtons(2);
          }
          pauseAt(freezeElapsedMs);
          showToast('두 선이 뚫고 지나가는 핵심 순간에 멈췄어요');
        });
      }
    }

    /**
     * ============================================================================
     * 5. 6페이지별 UI 및 절차적 Canvas 렌더러 (Page 1 ~ Page 6)
     * ============================================================================
     */

    /* ------------------------- PAGE 1: 기본 개념 ------------------------- */
    function highlightP1StepButtons(activeStep) {
      const isGolden = appState.p1Mode === 'golden';
      pageViewport.querySelectorAll('.p1-step-btn').forEach((btn) => {
        const s = parseInt(btn.dataset.step, 10);
        btn.classList.remove('tint-up', 'tint-down', 'btn-secondary', 'shadow-sm');
        if (s === activeStep) {
          btn.classList.add(isGolden ? 'tint-up' : 'tint-down', 'shadow-sm');
        } else {
          btn.classList.add('btn-secondary');
        }
      });
    }

    function renderPage1() {
      const mode = appState.p1Mode;
      const isCompare = mode === 'compare';
      const isGoldenSingle = mode === 'golden';

      // Page 1 타임라인 (교차 순간 1.3초 멈칫)
      const T_CROSS = 1700;
      const T_PAUSE = 3000; // 1.3초 멈칫
      const T_END = 4800;
      const T_CYCLE = 7200;

      pageViewport.innerHTML = `
        <div class="page-enter">
          <div class="mb-3">
            <span class="tint-up inline-block px-2.5 py-0.5 rounded-lg border text-[12.5px] font-extrabold mb-1">1단계 · 기본 개념</span>
            <h2 class="text-main text-[20px] sm:text-[21px] font-extrabold leading-snug">골든크로스 · 데드크로스 한눈에 보기</h2>
            <p class="text-sub text-[15.5px] sm:text-[16px] font-medium mt-1 leading-relaxed">
              빠른 선(5일)이 느린 선(20일)을 <strong class="text-up-accent">위로 뚫으면 오름</strong>, <strong class="text-down-accent">아래로 뚫으면 내림</strong> 신호예요.
            </p>
          </div>

          <!-- 3가지 보기 전환 탭 -->
          <div class="surface-muted theme-surface grid grid-cols-3 p-1 rounded-2xl gap-1 mb-3">
            <button type="button" data-p1-mode="compare" class="p1-tab min-h-[44px] rounded-xl text-[13.5px] sm:text-[14.5px] font-extrabold transition ${mode === 'compare' ? 'tab-pill-active text-main' : 'text-sub'}">한눈에 비교</button>
            <button type="button" data-p1-mode="golden" class="p1-tab min-h-[44px] rounded-xl text-[13.5px] sm:text-[14.5px] font-extrabold transition ${mode === 'golden' ? 'tab-pill-active text-up-accent' : 'text-sub'}">골든크로스 ▲</button>
            <button type="button" data-p1-mode="dead" class="p1-tab min-h-[44px] rounded-xl text-[13.5px] sm:text-[14.5px] font-extrabold transition ${mode === 'dead' ? 'tab-pill-active text-down-accent' : 'text-sub'}">데드크로스 ▼</button>
          </div>

          <!-- 개별 보기일 때 ① → ② → ③ 단계별 점프 버튼 제공 -->
          ${!isCompare ? `
            <div class="grid grid-cols-3 gap-1.5 mb-3">
              <button type="button" data-step="1" class="p1-step-btn btn-secondary min-h-[44px] px-2 rounded-xl border text-[13px] sm:text-[13.5px] font-extrabold transition">① 교차 전</button>
              <button type="button" data-step="2" class="p1-step-btn btn-secondary min-h-[44px] px-2 rounded-xl border text-[13px] sm:text-[13.5px] font-extrabold transition">② 돌파 순간!</button>
              <button type="button" data-step="3" class="p1-step-btn btn-secondary min-h-[44px] px-2 rounded-xl border text-[13px] sm:text-[13.5px] font-extrabold transition">③ ${isGoldenSingle ? '오름 흐름' : '내림 흐름'}</button>
            </div>
          ` : ''}

          ${renderLegendHtml()}

          <!-- 차트 영역 -->
          <div class="${isCompare ? 'space-y-2.5' : ''}">
            ${(isCompare || mode === 'golden') ? `
              <div class="surface-chart theme-surface rounded-2xl border overflow-hidden">
                <div class="flex items-center justify-between px-3.5 py-2 border-b border-theme-soft">
                  <div class="flex items-center gap-2">
                    <span class="w-2.5 h-2.5 rounded-full bg-[#E53935]"></span>
                    <span class="text-main text-[15.5px] font-extrabold">골든크로스</span>
                  </div>
                  <span class="tint-up px-2.5 py-0.5 rounded-full border text-[12.5px] font-extrabold">오름 신호 ▲</span>
                </div>
                <div class="w-full ${isCompare ? 'h-[174px]' : 'h-[258px]'}">
                  <canvas id="canvas-p1-golden" class="chart-canvas" aria-label="골든크로스 애니메이션 차트"></canvas>
                </div>
              </div>
            ` : ''}

            ${(isCompare || mode === 'dead') ? `
              <div class="surface-chart theme-surface rounded-2xl border overflow-hidden">
                <div class="flex items-center justify-between px-3.5 py-2 border-b border-theme-soft">
                  <div class="flex items-center gap-2">
                    <span class="w-2.5 h-2.5 rounded-full bg-[#1E88E5]"></span>
                    <span class="text-main text-[15.5px] font-extrabold">데드크로스</span>
                  </div>
                  <span class="tint-down px-2.5 py-0.5 rounded-full border text-[12.5px] font-extrabold">내림 신호 ▼</span>
                </div>
                <div class="w-full ${isCompare ? 'h-[174px]' : 'h-[258px]'}">
                  <canvas id="canvas-p1-dead" class="chart-canvas" aria-label="데드크로스 애니메이션 차트"></canvas>
                </div>
              </div>
            ` : ''}
          </div>

          ${renderPlaybackBarHtml(true)}

          <div class="surface-sub theme-surface mt-3.5 p-3.5 rounded-2xl border text-[15px] sm:text-[15.5px] leading-[1.6] text-sub">
            <p><strong class="text-up-accent">● 골든크로스:</strong> 주가가 돌아설 때 주황선(5일)이 초록선(20일)을 <strong class="text-main">아래→위로</strong> 뚫어요.</p>
            <p class="mt-1"><strong class="text-down-accent">● 데드크로스:</strong> 꼭대기에서 꺾일 때 주황선(5일)이 초록선(20일)을 <strong class="text-main">위→아래로</strong> 뚫어요.</p>
          </div>
        </div>
      `;

      pageViewport.querySelectorAll('.p1-tab').forEach((btn) => {
        btn.addEventListener('click', () => {
          appState.p1Mode = btn.dataset.p1Mode;
          appState.p1Step = 0;
          mountCurrentPage();
        });
      });

      // 개별 보기 ① → ② → ③ 점프 이벤트
      pageViewport.querySelectorAll('.p1-step-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const step = parseInt(btn.dataset.step, 10);
          appState.p1Step = step;
          highlightP1StepButtons(step);
          const jumpMap = { 1: 1150, 2: T_CROSS + 700, 3: T_END };
          pauseAt(jumpMap[step]);
        });
      });

      bindPlaybackBarEvents(T_CROSS + 700);
      if (!isCompare) highlightP1StepButtons(appState.p1Step || 1);

      let lastAutoP1Step = -1;

      const makeP1Renderer = (canvasId, dataset, type) => {
        const canvas = $id(canvasId);
        if (!canvas) return null;
        const isGolden = type === 'golden';
        const accent = isGolden ? COLORS.up : COLORS.down;
        const cross = dataset.crosses[0];

        return (rawElapsed) => {
          const elapsed = rawElapsed % T_CYCLE;
          const theme = getCanvasTheme();
          const { ctx, w, h } = syncCanvasSize(canvas);
          fillChartBg(ctx, w, h, theme);

          const padL = 16, padR = 42, padT = 16, padB = 16;
          const plotW = w - padL - padR;
          const plotH = h - padT - padB;
          const minV = dataset.minV - 5;
          const maxV = dataset.maxV + 5;

          const xForIdx = (i) => padL + (i / (dataset.count - 1)) * plotW;
          const yForVal = (v) => padT + ((maxV - v) / (maxV - minV)) * plotH;

          const ma5Pts = dataset.ma5.map((v, i) => ({ x: xForIdx(i), y: yForVal(v) }));
          const ma20Pts = dataset.ma20.map((v, i) => ({ x: xForIdx(i), y: yForVal(v) }));
          const cx = xForIdx(cross.index);
          const cy = yForVal(cross.value);

          let currentX;
          let crossReached = false;
          let arrowProg = 0;
          let endLabelAlpha = 0;
          let autoStep = 1;

          if (elapsed < T_CROSS) {
            currentX = padL + (cx - padL) * easeOutCubic(elapsed / T_CROSS);
            autoStep = 1;
          } else if (elapsed < T_PAUSE) {
            currentX = cx;
            crossReached = true;
            arrowProg = easeOutCubic((elapsed - T_CROSS) / 620);
            autoStep = 2;
          } else {
            crossReached = true;
            arrowProg = 1;
            const pAfter = easeInOutQuad(Math.min(1, (elapsed - T_PAUSE) / (T_END - T_PAUSE)));
            currentX = cx + (padL + plotW - cx) * pAfter;
            endLabelAlpha = pAfter > 0.85 ? (pAfter - 0.85) / 0.15 : 0;
            autoStep = 3;
          }

          if (!isCompare && !appState.isPaused && autoStep !== lastAutoP1Step) {
            lastAutoP1Step = autoStep;
            highlightP1StepButtons(autoStep);
          }

          drawSoftGrid(ctx, padL, padR - 8, padT, plotH, w, theme, 3);
          drawCandles(ctx, dataset, xForIdx, yForVal, currentX, Math.max(5.5, plotW / dataset.count * 0.52), theme);

          strokeSmoothLine(ctx, ma20Pts, COLORS.ma20, isCompare ? 3.5 : 4.3, currentX + 1, w, h, theme);
          strokeSmoothLine(ctx, ma5Pts, COLORS.ma5, isCompare ? 3.9 : 4.7, currentX + 1, w, h, theme);
          drawMovingTips(ctx, currentX, getYAtX(ma5Pts, currentX), getYAtX(ma20Pts, currentX), theme, elapsed < T_END - 80);

          if (crossReached) {
            drawCrossMarker(ctx, cx, cy, accent, (elapsed - T_CROSS) / 1000, theme, isCompare ? 0.92 : 1.08);
            const arrowDx = Math.min(72, plotW * 0.22);
            const arrowDy = isGolden ? -Math.min(54, plotH * 0.34) : Math.min(54, plotH * 0.34);
            drawThickArrow(ctx, cx + 10, cy + (isGolden ? -7 : 7), cx + 10 + arrowDx, cy + (isGolden ? -7 : 7) + arrowDy, accent, theme, arrowProg, isCompare ? 4.2 : 5);

            const label = isGolden ? '위로 돌파!' : '아래로 돌파!';
            drawCalloutBadge(ctx, label, cx, cy, isGolden ? 'above' : 'below', accent, w, h, theme, {
              fontSize: isCompare ? 12.5 : 14,
              height: isCompare ? 26 : 30,
              offset: isCompare ? 18 : 22,
              alpha: Math.min(1, arrowProg * 1.4)
            });
          }

          drawEndLineLabels(ctx, padL + plotW, ma5Pts[ma5Pts.length - 1].y, ma20Pts[ma20Pts.length - 1].y, theme, endLabelAlpha);
        };
      };

      appState.activeRenderers = [];
      if (isCompare || mode === 'golden') {
        const rG = makeP1Renderer('canvas-p1-golden', DATASETS.p1Golden, 'golden');
        if (rG) appState.activeRenderers.push(rG);
      }
      if (isCompare || mode === 'dead') {
        const rD = makeP1Renderer('canvas-p1-dead', DATASETS.p1Dead, 'dead');
        if (rD) appState.activeRenderers.push(rD);
      }
    }

    /* ------------------------- PAGE 2: 진짜 vs 가짜 신호 ------------------------- */
    function renderPage2() {
      const scen = appState.p2Scenario; // 'real' | 'fake' | 'both'
      const isBoth = scen === 'both';
      const isReal = scen === 'real';

      pageViewport.innerHTML = `
        <div class="page-enter">
          <div class="mb-3">
            <span class="tint-up inline-block px-2.5 py-0.5 rounded-lg border text-[12.5px] font-extrabold mb-1">2단계 · 실전 응용 ①</span>
            <h2 class="text-main text-[20px] sm:text-[21px] font-extrabold leading-snug">진짜 신호 vs 가짜 신호 구별하기</h2>
            <p class="text-sub text-[15.5px] sm:text-[16px] font-medium mt-1 leading-relaxed">
              교차하는 날 <strong class="text-main">'거래량'</strong>과 <strong class="text-ok-accent">'초록선(20일) 방향'</strong>을 같이 봐야 속지 않아요.
            </p>
          </div>

          <!-- 진짜 / 가짜 / 나란히 비교 3탭 -->
          <div class="surface-muted theme-surface grid grid-cols-3 p-1 rounded-2xl gap-1 mb-3">
            <button type="button" data-p2-scen="real" class="p2-tab min-h-[44px] px-1 rounded-xl text-[13.5px] sm:text-[14.5px] font-extrabold transition ${scen === 'real' ? 'tab-pill-active text-up-accent' : 'text-sub'}">✓ 진짜 신호</button>
            <button type="button" data-p2-scen="fake" class="p2-tab min-h-[44px] px-1 rounded-xl text-[13.5px] sm:text-[14.5px] font-extrabold transition ${scen === 'fake' ? 'tab-pill-active text-down-accent' : 'text-sub'}">⚠ 가짜 신호</button>
            <button type="button" data-p2-scen="both" class="p2-tab min-h-[44px] px-1 rounded-xl text-[13.5px] sm:text-[14.5px] font-extrabold transition ${scen === 'both' ? 'tab-pill-active text-main' : 'text-sub'}">위아래 비교</button>
          </div>

          ${renderLegendHtml(`
            <div class="flex items-center gap-1.5">
              <span class="inline-block w-3 h-3 rounded-[3px] bg-[#E53935]"></span>
              <span class="text-main text-[13.5px] font-bold">아래 막대 = 거래량</span>
            </div>
          `)}

          <div class="${isBoth ? 'space-y-2.5' : ''}">
            ${(isBoth || isReal) ? `
              <div class="surface-chart theme-surface rounded-2xl border overflow-hidden">
                <div class="tint-up flex items-center justify-between px-3.5 py-2 border-b">
                  <span class="text-[14.5px] font-extrabold">✓ 진짜 · 초록선 완만 + 거래량 폭발</span>
                  <span class="text-[12.5px] font-bold opacity-90">오름 유지</span>
                </div>
                <div class="w-full ${isBoth ? 'h-[205px]' : 'h-[295px] sm:h-[310px]'}">
                  <canvas id="canvas-p2-real" class="chart-canvas" aria-label="힘 있는 진짜 골든크로스 거래량 차트"></canvas>
                </div>
              </div>
            ` : ''}

            ${(isBoth || scen === 'fake') ? `
              <div class="surface-chart theme-surface rounded-2xl border overflow-hidden">
                <div class="tint-down flex items-center justify-between px-3.5 py-2 border-b">
                  <span class="text-[14.5px] font-extrabold">⚠ 가짜 · 초록선 급하락 + 거래량 부족</span>
                  <span class="text-[12.5px] font-bold opacity-90">다시 꺾임</span>
                </div>
                <div class="w-full ${isBoth ? 'h-[205px]' : 'h-[295px] sm:h-[310px]'}">
                  <canvas id="canvas-p2-fake" class="chart-canvas" aria-label="힘 없는 가짜 골든크로스 거래량 차트"></canvas>
                </div>
              </div>
            ` : ''}
          </div>

          ${renderPlaybackBarHtml(false)}

          <!-- 체크포인트 안내 박스 -->
          <div class="mt-3.5 p-3.5 rounded-2xl border text-[15px] leading-[1.6] ${isBoth ? 'surface-sub text-sub' : (isReal ? 'tint-up' : 'tint-down')}">
            ${isBoth ? `
              <p><strong class="text-up-accent">✔ 진짜 신호:</strong> 초록선(20일)이 평평해지고 <strong class="text-main">빨간 거래량이 확 늘며</strong> 돌파해요.</p>
              <p class="mt-1"><strong class="text-down-accent">⚠ 가짜 신호:</strong> 초록선(20일)이 급히 내리는 중 <strong class="text-main">거래량 없이 반짝</strong> 뚫었다가 다시 꺾여요.</p>
            ` : isReal ? `
              <p class="font-extrabold mb-1">✔ 진짜 신호 체크포인트</p>
              <p class="text-sub">• 초록선(20일)이 더 이상 떨어지지 않고 <strong class="text-main">평평해지거나 고개를 들 때</strong> 나오는 돌파가 힘 있어요.</p>
              <p class="text-sub mt-1">• 돌파하는 날 아래 <strong class="text-main">빨간 거래량 막대가 평소보다 2~3배 솟아오르면</strong> 믿음이 커져요.</p>
            ` : `
              <p class="font-extrabold mb-1">⚠ 가짜(약한) 신호 주의사항</p>
              <p class="text-sub">• 초록선(20일)이 아직 <strong class="text-main">가파르게 내려가는 중</strong>이면 잠깐 뚫어도 다시 꺾이기 쉬워요.</p>
              <p class="text-sub mt-1">• 거래량 막대가 작고 조용하다면 <strong class="text-main">사려는 힘이 부족한 속임수</strong>일 수 있어요.</p>
            `}
          </div>
        </div>
      `;

      pageViewport.querySelectorAll('.p2-tab').forEach((btn) => {
        btn.addEventListener('click', () => {
          appState.p2Scenario = btn.dataset.p2Scen;
          mountCurrentPage();
        });
      });

      bindPlaybackBarEvents();

      const makeP2Renderer = (canvasId, dataset, realMode) => {
        const canvas = $id(canvasId);
        if (!canvas) return null;
        const firstCross = dataset.crosses[0];
        const secondCross = !realMode && dataset.crosses.length > 1 ? dataset.crosses[1] : null;

        const T_CROSS = 1750;
        const T_PAUSE = 2900;
        const T_END = 4900;
        const T_CYCLE = 7600;

        return (rawElapsed) => {
          const elapsed = rawElapsed % T_CYCLE;
          const theme = getCanvasTheme();
          const { ctx, w, h } = syncCanvasSize(canvas);
          fillChartBg(ctx, w, h, theme);

          const padL = 14, padR = 40, padT = 16;
          const splitY = Math.round(h * 0.68);
          const volTop = splitY + 17;
          const volH = h - volTop - 8;
          const plotW = w - padL - padR;
          const plotH = splitY - padT - 6;

          const minV = dataset.minV - 5;
          const maxV = dataset.maxV + 6;
          const xForIdx = (i) => padL + (i / (dataset.count - 1)) * plotW;
          const yForVal = (v) => padT + ((maxV - v) / (maxV - minV)) * plotH;

          const ma5Pts = dataset.ma5.map((v, i) => ({ x: xForIdx(i), y: yForVal(v) }));
          const ma20Pts = dataset.ma20.map((v, i) => ({ x: xForIdx(i), y: yForVal(v) }));
          const cx = xForIdx(firstCross.index);
          const cy = yForVal(firstCross.value);

          let currentX;
          let crossReached = false;
          let postProgress = 0;

          if (elapsed < T_CROSS) {
            currentX = padL + (cx - padL) * easeOutCubic(elapsed / T_CROSS);
          } else if (elapsed < T_PAUSE) {
            currentX = cx;
            crossReached = true;
          } else {
            crossReached = true;
            postProgress = easeInOutQuad(Math.min(1, (elapsed - T_PAUSE) / (T_END - T_PAUSE)));
            currentX = cx + (padL + plotW - cx) * postProgress;
          }

          drawSoftGrid(ctx, padL, padR - 8, padT, plotH, w, theme, isBoth ? 2 : 3);
          drawCandles(ctx, dataset, xForIdx, yForVal, currentX, Math.max(5.2, plotW / dataset.count * 0.5), theme);

          strokeSmoothLine(ctx, ma20Pts, COLORS.ma20, isBoth ? 3.5 : 4.1, currentX + 1, w, splitY, theme);
          strokeSmoothLine(ctx, ma5Pts, COLORS.ma5, isBoth ? 3.8 : 4.3, currentX + 1, w, splitY, theme);
          drawMovingTips(ctx, currentX, getYAtX(ma5Pts, currentX), getYAtX(ma20Pts, currentX), theme, elapsed < T_END - 80);

          // 거래량 구분선 + 라벨
          ctx.save();
          ctx.strokeStyle = theme.divider;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(padL, splitY);
          ctx.lineTo(w - padR + 28, splitY);
          ctx.stroke();

          ctx.font = `700 11.5px 'Noto Sans KR', sans-serif`;
          ctx.fillStyle = theme.labelMuted;
          ctx.textAlign = 'left';
          ctx.fillText('거래량', padL, splitY + 13);
          ctx.restore();

          // 거래량 막대
          const barW = Math.max(5, (plotW / dataset.count) * 0.58);
          for (let i = 0; i < dataset.count; i++) {
            const x = xForIdx(i);
            const barH = (dataset.vols[i] / 100) * volH;
            const isDrawn = x <= currentX + 3;
            const isSurge = realMode && i >= 9 && i <= 13;

            ctx.save();
            if (!isDrawn) {
              ctx.fillStyle = theme.volFuture;
            } else if (isSurge) {
              ctx.fillStyle = COLORS.up;
              ctx.globalAlpha = 0.95;
            } else if (!realMode && i >= 9 && i <= 12) {
              ctx.fillStyle = theme.volWeak;
              ctx.globalAlpha = 0.7;
            } else {
              ctx.fillStyle = dataset.candles[i].isUp ? theme.volUpSoft : theme.volDownSoft;
            }
            drawRoundRect(ctx, x - barW / 2, volTop + volH - barH, barW, Math.max(3, barH), 2);
            ctx.fill();
            ctx.restore();
          }

          if (crossReached) {
            const alpha = Math.min(1, (elapsed - T_CROSS) / 450);
            if (realMode) {
              drawCrossMarker(ctx, cx, cy, COLORS.up, (elapsed - T_CROSS) / 1000, theme, isBoth ? 0.85 : 1.0);
              drawCalloutBadge(ctx, isBoth ? '진짜 힘!' : '초록선 완만 → 진짜 힘!', cx, cy, 'above', COLORS.up, w, splitY, theme, {
                fontSize: isBoth ? 11.5 : 12.2, height: isBoth ? 23 : 26, offset: isBoth ? 15 : 20, alpha
              });

              ctx.save();
              ctx.globalAlpha = alpha;
              ctx.strokeStyle = COLORS.up;
              ctx.lineWidth = 1.6;
              ctx.setLineDash([4, 3]);
              drawRoundRect(ctx, xForIdx(9) - barW, volTop - 2, (xForIdx(13) - xForIdx(9)) + barW * 2, volH + 4, 7);
              ctx.stroke();
              ctx.restore();

              drawCalloutBadge(ctx, '거래량 폭발!', xForIdx(11) + 56, volTop + 15, 'above', COLORS.up, w, h, theme, {
                fontSize: 11.5, height: 22, offset: 0, noPointer: true, alpha
              });
            } else {
              drawCrossMarker(ctx, cx, cy, COLORS.flat, (elapsed - T_CROSS) / 1000, theme, isBoth ? 0.8 : 0.9);
              drawCalloutBadge(ctx, isBoth ? '초록선 급하락!' : '초록선이 아직 급하락 중!', cx - 8, cy, 'above', theme.neutralBadgeBg, w, splitY, theme, {
                fontSize: isBoth ? 11.5 : 12, height: isBoth ? 23 : 25, offset: isBoth ? 15 : 18, alpha
              });

              drawCalloutBadge(ctx, '거래량 부족', xForIdx(11) + 12, volTop + 20, 'above', theme.neutralBadgeBg, w, h, theme, {
                fontSize: 11.5, height: 22, offset: 0, noPointer: true, alpha
              });

              if (secondCross && currentX >= xForIdx(secondCross.index)) {
                const s2x = xForIdx(secondCross.index);
                const s2y = yForVal(secondCross.value);
                drawThickArrow(ctx, s2x + 6, s2y + 7, s2x + 44, s2y + 36, COLORS.down, theme, Math.min(1, postProgress * 1.4), 4);
                drawCalloutBadge(ctx, '결국 다시 꺾임!', s2x + 28, s2y, 'below', COLORS.down, w, splitY, theme, {
                  fontSize: 11.5, height: 23, offset: isBoth ? 14 : 20, alpha: 1
                });
              }
            }
          }

          drawEndLineLabels(ctx, padL + plotW, ma5Pts[ma5Pts.length - 1].y, ma20Pts[ma20Pts.length - 1].y, theme, postProgress > 0.85 ? (postProgress - 0.85) / 0.15 : 0);
        };
      };

      appState.activeRenderers = [];
      if (isBoth || isReal) {
        const r1 = makeP2Renderer('canvas-p2-real', DATASETS.p2Real, true);
        if (r1) appState.activeRenderers.push(r1);
      }
      if (isBoth || scen === 'fake') {
        const r2 = makeP2Renderer('canvas-p2-fake', DATASETS.p2Fake, false);
        if (r2) appState.activeRenderers.push(r2);
      }
    }

    /* ------------------------- PAGE 3: 실전 분할 대응 타이밍 ------------------------- */
    function highlightP3StepButtons(activeStep) {
      pageViewport.querySelectorAll('.p3-step-btn').forEach((btn) => {
        const s = parseInt(btn.dataset.step, 10);
        btn.classList.remove('tint-up', 'tint-ok', 'tint-down', 'btn-secondary', 'shadow-sm');
        if (s === activeStep && s === 1) btn.classList.add('tint-up', 'shadow-sm');
        else if (s === activeStep && s === 2) btn.classList.add('tint-ok', 'shadow-sm');
        else if (s === activeStep && s === 3) btn.classList.add('tint-down', 'shadow-sm');
        else btn.classList.add('btn-secondary');
      });

      const guideBox = $id('p3-step-guide');
      if (!guideBox) return;
      if (activeStep === 1) {
        guideBox.innerHTML = `<strong class="text-up-accent">① 1차 일부 매수:</strong> 골든크로스가 떴다고 가진 돈을 한 번에 다 넣지 말고, 정찰병처럼 일부만 먼저 들어가 흐름을 살핍니다.`;
      } else if (activeStep === 2) {
        guideBox.innerHTML = `<strong class="text-ok-accent">② 초록선(20일) 눌림목 버팀 · 추가 매수:</strong> 잠깐 숨을 고르며 내려올 때 초록선(20일)을 깨지 않고 다시 고개를 들면, 안전하게 비중을 늘릴 수 있어요.`;
      } else if (activeStep === 3) {
        guideBox.innerHTML = `<strong class="text-down-accent">③ 데드크로스 · 수익 챙기기:</strong> 충분히 오른 뒤 주황선(5일)이 초록선(20일) 아래로 꺾이면 욕심을 줄이고 수익을 나누어 챙길 타이밍이에요.`;
      } else {
        guideBox.innerHTML = `<strong class="text-main">왜 초록선(20일)을 기다릴까요?</strong> 오를 때 급하게 따라 사면 고점에 물리기 쉬워요. 잠깐 쉬어갈 때 <strong class="text-ok-accent">초록선이 바닥처럼 받쳐주는지</strong> 보고 나누어 사면 마음이 훨씬 편해집니다.`;
      }
    }

    function renderPage3() {
      const ds = DATASETS.p3Timing;
      const goldenCross = ds.crosses.find((c) => c.type === 'golden') || ds.crosses[0];
      const deadCross = ds.crosses.find((c) => c.type === 'dead') || ds.crosses[ds.crosses.length - 1];
      const pullbackIdx = 15;

      pageViewport.innerHTML = `
        <div class="page-enter">
          <div class="mb-3">
            <span class="tint-ok inline-block px-2.5 py-0.5 rounded-lg border text-[12.5px] font-extrabold mb-1">3단계 · 실전 응용 ②</span>
            <h2 class="text-main text-[20px] sm:text-[21px] font-extrabold leading-snug">실전에서 사고파는 타이밍 (분할 대응)</h2>
            <p class="text-sub text-[15.5px] sm:text-[16px] font-medium mt-1 leading-relaxed">
              신호가 떴다고 한 번에 다 사지 말고, <strong class="text-main">3단계로 나누어 대응하면</strong> 훨씬 안전해요.
            </p>
          </div>

          <!-- 3단계 점프 버튼 -->
          <div class="grid grid-cols-3 gap-1.5 mb-3">
            <button type="button" data-step="1" class="p3-step-btn btn-secondary min-h-[48px] px-1.5 py-1.5 rounded-xl border text-[13px] sm:text-[13.5px] font-extrabold transition leading-tight">
              ① 골든크로스<br/><span class="text-[11.5px] font-semibold opacity-85">일부 매수</span>
            </button>
            <button type="button" data-step="2" class="p3-step-btn btn-secondary min-h-[48px] px-1.5 py-1.5 rounded-xl border text-[13px] sm:text-[13.5px] font-extrabold transition leading-tight">
              ② 초록선 버팀<br/><span class="text-[11.5px] font-semibold opacity-85">추가 매수</span>
            </button>
            <button type="button" data-step="3" class="p3-step-btn btn-secondary min-h-[48px] px-1.5 py-1.5 rounded-xl border text-[13px] sm:text-[13.5px] font-extrabold transition leading-tight">
              ③ 데드크로스<br/><span class="text-[11.5px] font-semibold opacity-85">수익 챙기기</span>
            </button>
          </div>

          ${renderLegendHtml()}

          <div class="surface-chart theme-surface rounded-2xl border overflow-hidden">
            <div class="w-full h-[270px] sm:h-[285px]">
              <canvas id="canvas-p3" class="chart-canvas" aria-label="분할 매수 및 매도 실전 대응 애니메이션 차트"></canvas>
            </div>
          </div>

          ${renderPlaybackBarHtml(false)}

          <div id="p3-step-guide" class="surface-sub theme-surface mt-3.5 p-3.5 rounded-2xl border text-[15px] leading-[1.6] text-sub"></div>
        </div>
      `;

      const T1 = 1500, T1_HOLD = 2500;
      const T2 = 3900, T2_HOLD = 5000;
      const T3 = 6800, T3_END = 7900;
      const T_CYCLE = 10400;

      pageViewport.querySelectorAll('.p3-step-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const step = parseInt(btn.dataset.step, 10);
          appState.p3Step = step;
          highlightP3StepButtons(step);
          const jumpMap = { 1: T1 + 450, 2: T2 + 450, 3: T3_END };
          pauseAt(jumpMap[step]);
        });
      });

      bindPlaybackBarEvents();
      highlightP3StepButtons(appState.p3Step);

      const canvas = $id('canvas-p3');
      let lastAutoStep = -1;

      appState.activeRenderers = [(rawElapsed) => {
        const elapsed = rawElapsed % T_CYCLE;
        const theme = getCanvasTheme();
        const { ctx, w, h } = syncCanvasSize(canvas);
        fillChartBg(ctx, w, h, theme);

        const padL = 14, padR = 40, padT = 18, padB = 18;
        const plotW = w - padL - padR;
        const plotH = h - padT - padB;
        const minV = ds.minV - 6;
        const maxV = ds.maxV + 8;

        const xForIdx = (i) => padL + (i / (ds.count - 1)) * plotW;
        const yForVal = (v) => padT + ((maxV - v) / (maxV - minV)) * plotH;

        const ma5Pts = ds.ma5.map((v, i) => ({ x: xForIdx(i), y: yForVal(v) }));
        const ma20Pts = ds.ma20.map((v, i) => ({ x: xForIdx(i), y: yForVal(v) }));

        const x1 = xForIdx(goldenCross.index);
        const y1 = yForVal(goldenCross.value);
        const x2 = xForIdx(pullbackIdx);
        const y2Support = yForVal(ds.ma20[pullbackIdx]);
        const x3 = xForIdx(deadCross.index);
        const y3 = yForVal(deadCross.value);

        let currentX;
        let activeStage = 1;

        if (elapsed < T1) {
          currentX = padL + (x1 - padL) * easeOutCubic(elapsed / T1);
          activeStage = 1;
        } else if (elapsed < T1_HOLD) {
          currentX = x1;
          activeStage = 1;
        } else if (elapsed < T2) {
          currentX = x1 + (x2 + 12 - x1) * easeInOutQuad((elapsed - T1_HOLD) / (T2 - T1_HOLD));
          activeStage = 2;
        } else if (elapsed < T2_HOLD) {
          currentX = x2 + 12;
          activeStage = 2;
        } else if (elapsed < T3) {
          currentX = (x2 + 12) + (x3 - (x2 + 12)) * easeInOutQuad((elapsed - T2_HOLD) / (T3 - T2_HOLD));
          activeStage = 3;
        } else {
          const pEnd = easeOutCubic(Math.min(1, (elapsed - T3) / (T3_END - T3)));
          currentX = x3 + (padL + plotW - x3) * pEnd;
          activeStage = 3;
        }

        if (!appState.isPaused && activeStage !== lastAutoStep) {
          lastAutoStep = activeStage;
          highlightP3StepButtons(activeStage);
        }

        drawSoftGrid(ctx, padL, padR - 8, padT, plotH, w, theme, 3);
        drawCandles(ctx, ds, xForIdx, yForVal, currentX, Math.max(4.5, plotW / ds.count * 0.56), theme, theme.dark ? 0.60 : 0.42);

        strokeSmoothLine(ctx, ma20Pts, COLORS.ma20, 4.1, currentX + 1, w, h, theme);
        strokeSmoothLine(ctx, ma5Pts, COLORS.ma5, 4.3, currentX + 1, w, h, theme);
        drawMovingTips(ctx, currentX, getYAtX(ma5Pts, currentX), getYAtX(ma20Pts, currentX), theme, elapsed < T3_END - 80);

        if (elapsed >= T1) {
          drawCrossMarker(ctx, x1, y1, COLORS.up, (elapsed - T1) / 1000, theme, 0.92);
          drawCalloutBadge(ctx, '① 일부 매수', x1, y1, 'below', COLORS.up, w, h, theme, {
            fontSize: 12, height: 24, offset: 18
          });
        }

        if (elapsed >= T2) {
          ctx.save();
          ctx.beginPath();
          ctx.arc(x2, y2Support, 14, 0, Math.PI * 2);
          ctx.fillStyle = theme.dark ? 'rgba(16, 185, 129, 0.25)' : 'rgba(16, 185, 129, 0.18)';
          ctx.fill();
          ctx.strokeStyle = COLORS.ma20;
          ctx.lineWidth = 2.5;
          ctx.stroke();
          ctx.restore();

          drawThickArrow(ctx, x2 + 4, y2Support - 12, x2 + 30, y2Support - 42, COLORS.up, theme, Math.min(1, (elapsed - T2) / 500), 3.8);
          drawCalloutBadge(ctx, '② 초록선 버팀 · 추가 매수', x2 + 8, y2Support, 'below', '#059669', w, h, theme, {
            fontSize: 11.8, height: 24, offset: 20
          });
        }

        if (elapsed >= T3) {
          drawCrossMarker(ctx, x3, y3, COLORS.down, (elapsed - T3) / 1000, theme, 0.92);
          drawCalloutBadge(ctx, '③ 데드크로스 · 수익 챙기기', x3 - 10, y3, 'above', COLORS.down, w, h, theme, {
            fontSize: 11.8, height: 24, offset: 18
          });
        }

        const endAlpha = elapsed > T3_END - 300 ? Math.min(1, (elapsed - (T3_END - 300)) / 300) : 0;
        drawEndLineLabels(ctx, padL + plotW, ma5Pts[ma5Pts.length - 1].y, ma20Pts[ma20Pts.length - 1].y, theme, endAlpha);
      }];
    }

    /* ------------------------- PAGE 4: 주의할 점 ① 후행성 ------------------------- */
    function renderPage4() {
      const isBottom = appState.p4Mode === 'bottom';

      pageViewport.innerHTML = `
        <div class="page-enter">
          <div class="mb-3">
            <span class="tint-warn inline-block px-2.5 py-0.5 rounded-lg border text-[12.5px] font-extrabold mb-1">4단계 · 주의할 점 ①</span>
            <h2 class="text-main text-[20px] sm:text-[21px] font-extrabold leading-snug">신호가 한 박자 늦어요 (후행성)</h2>
            <p class="text-sub text-[15.5px] sm:text-[16px] font-medium mt-1 leading-relaxed">
              평균선은 지난 가격으로 계산하므로, <strong class="text-main">이미 어느 정도 움직인 뒤에</strong> 신호가 떠요.
            </p>
          </div>

          <div class="surface-muted theme-surface grid grid-cols-2 p-1 rounded-2xl gap-1.5 mb-3">
            <button type="button" data-p4-mode="bottom" class="p4-tab min-h-[44px] rounded-xl text-[14.5px] font-extrabold transition ${isBottom ? 'tab-pill-active text-up-accent' : 'text-sub'}">
              바닥에서 오를 때 ▲
            </button>
            <button type="button" data-p4-mode="top" class="p4-tab min-h-[44px] rounded-xl text-[14.5px] font-extrabold transition ${!isBottom ? 'tab-pill-active text-down-accent' : 'text-sub'}">
              꼭대기에서 내릴 때 ▼
            </button>
          </div>

          ${renderLegendHtml()}

          <div class="surface-chart theme-surface rounded-2xl border overflow-hidden">
            <div class="w-full h-[275px] sm:h-[290px]">
              <canvas id="canvas-p4" class="chart-canvas" aria-label="이동평균선 후행성 설명 애니메이션 차트"></canvas>
            </div>
          </div>

          ${renderPlaybackBarHtml(false)}

          <div class="tint-warn theme-surface mt-3.5 p-3.5 rounded-2xl border text-[15px] leading-[1.6]">
            <p class="font-extrabold mb-1">💡 이렇게 이해하시면 정확해요</p>
            <p class="text-sub">골든·데드크로스는 <strong class="text-main">최저점·최고점을 귀신같이 맞히는 도구</strong>가 아니라, <strong class="text-main">"큰 방향이 바뀌었는지 확인하는 도구"</strong>예요. 이미 조금 움직였다고 당황하지 마세요.</p>
          </div>
        </div>
      `;

      pageViewport.querySelectorAll('.p4-tab').forEach((btn) => {
        btn.addEventListener('click', () => {
          appState.p4Mode = btn.dataset.p4Mode;
          mountCurrentPage();
        });
      });

      bindPlaybackBarEvents();

      const canvas = $id('canvas-p4');
      const ds = isBottom ? DATASETS.p4Bottom : DATASETS.p4Top;
      const extremeIdx = 5;
      const cross = ds.crosses[0];

      const T_EXTREME = 1200, T_EXTREME_HOLD = 2000;
      const T_CROSS = 3300, T_GAP_HOLD = 4700;
      const T_END = 6000, T_CYCLE = 8500;

      appState.activeRenderers = [(rawElapsed) => {
        const elapsed = rawElapsed % T_CYCLE;
        const theme = getCanvasTheme();
        const { ctx, w, h } = syncCanvasSize(canvas);
        fillChartBg(ctx, w, h, theme);

        const padL = 14, padR = 40, padT = 20, padB = 22;
        const plotW = w - padL - padR;
        const plotH = h - padT - padB;
        const minV = ds.minV - 7;
        const maxV = ds.maxV + 7;

        const xForIdx = (i) => padL + (i / (ds.count - 1)) * plotW;
        const yForVal = (v) => padT + ((maxV - v) / (maxV - minV)) * plotH;

        const ma5Pts = ds.ma5.map((v, i) => ({ x: xForIdx(i), y: yForVal(v) }));
        const ma20Pts = ds.ma20.map((v, i) => ({ x: xForIdx(i), y: yForVal(v) }));

        const exX = xForIdx(extremeIdx);
        const exCandle = ds.candles[extremeIdx];
        const exY = yForVal(isBottom ? exCandle.low : exCandle.high);

        const cx = xForIdx(cross.index);
        const cy = yForVal(cross.value);
        const priceAtCrossVal = ds.candles[Math.round(cross.index)].close;
        const priceAtCrossY = yForVal(priceAtCrossVal);

        let currentX;
        if (elapsed < T_EXTREME) {
          currentX = padL + (exX - padL) * easeOutCubic(elapsed / T_EXTREME);
        } else if (elapsed < T_EXTREME_HOLD) {
          currentX = exX;
        } else if (elapsed < T_CROSS) {
          currentX = exX + (cx - exX) * easeInOutQuad((elapsed - T_EXTREME_HOLD) / (T_CROSS - T_EXTREME_HOLD));
        } else if (elapsed < T_GAP_HOLD) {
          currentX = cx;
        } else {
          currentX = cx + (padL + plotW - cx) * easeOutCubic(Math.min(1, (elapsed - T_GAP_HOLD) / (T_END - T_GAP_HOLD)));
        }

        drawSoftGrid(ctx, padL, padR - 8, padT, plotH, w, theme, 3);

        const accent = isBottom ? COLORS.up : COLORS.down;
        if (elapsed >= T_CROSS) {
          const gapAlpha = Math.min(1, (elapsed - T_CROSS) / 550);
          ctx.save();
          ctx.globalAlpha = gapAlpha;

          // 시간+가격 지연 영역 음영 박스
          const boxTop = Math.min(exY, priceAtCrossY);
          const boxH = Math.abs(priceAtCrossY - exY);
          ctx.fillStyle = isBottom ? theme.lagUpShade : theme.lagDownShade;
          drawRoundRect(ctx, exX, boxTop, cx - exX, boxH, 6);
          ctx.fill();

          // 점선 수평 기준선
          ctx.strokeStyle = accent;
          ctx.lineWidth = 1.6;
          ctx.setLineDash([4, 3]);
          ctx.beginPath();
          ctx.moveTo(exX, exY);
          ctx.lineTo(cx + 12, exY);
          ctx.moveTo(exX, priceAtCrossY);
          ctx.lineTo(cx + 12, priceAtCrossY);
          ctx.stroke();

          // 오른쪽 세로 가격 차이 브래킷 화살표
          ctx.setLineDash([]);
          ctx.lineWidth = 2.5;
          const bx = cx + 10;
          ctx.beginPath();
          ctx.moveTo(bx, exY);
          ctx.lineTo(bx, priceAtCrossY);
          ctx.stroke();

          const topY = Math.min(exY, priceAtCrossY);
          const botY = Math.max(exY, priceAtCrossY);
          ctx.fillStyle = accent;
          ctx.beginPath();
          ctx.moveTo(bx, topY);
          ctx.lineTo(bx - 4.5, topY + 7);
          ctx.lineTo(bx + 4.5, topY + 7);
          ctx.closePath();
          ctx.fill();

          ctx.beginPath();
          ctx.moveTo(bx, botY);
          ctx.lineTo(bx - 4.5, botY - 7);
          ctx.lineTo(bx + 4.5, botY - 7);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }

        drawCandles(ctx, ds, xForIdx, yForVal, currentX, Math.max(5.5, plotW / ds.count * 0.52), theme, theme.dark ? 0.62 : 0.45);
        strokeSmoothLine(ctx, ma20Pts, COLORS.ma20, 4.1, currentX + 1, w, h, theme);
        strokeSmoothLine(ctx, ma5Pts, COLORS.ma5, 4.3, currentX + 1, w, h, theme);
        drawMovingTips(ctx, currentX, getYAtX(ma5Pts, currentX), getYAtX(ma20Pts, currentX), theme, elapsed < T_END - 80);

        if (elapsed >= T_EXTREME) {
          ctx.save();
          ctx.fillStyle = theme.extremeBg;
          ctx.strokeStyle = theme.dotStroke;
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.arc(exX, exY, 5.8, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.restore();

          drawCalloutBadge(ctx, isBottom ? '진짜 바닥' : '진짜 꼭대기', exX, exY, isBottom ? 'below' : 'above', theme.extremeBg, w, h, theme, {
            fontSize: 12, height: 24, offset: 12, textColor: theme.extremeText
          });
        }

        if (elapsed >= T_CROSS) {
          const gapAlpha = Math.min(1, (elapsed - T_CROSS) / 550);
          drawCrossMarker(ctx, cx, cy, accent, (elapsed - T_CROSS) / 1000, theme, 0.95);

          drawCalloutBadge(ctx, isBottom ? '골든크로스 발생' : '데드크로스 발생', cx - 4, cy, isBottom ? 'above' : 'below', accent, w, h, theme, {
            fontSize: 11.8, height: 24, offset: 18, alpha: gapAlpha
          });

          const midY = (exY + priceAtCrossY) / 2;
          const lagText = isBottom ? '이미 꽤 오른 뒤' : '이미 꽤 내린 뒤';
          drawCalloutBadge(ctx, lagText, Math.min(w - 76, cx + 68), midY, 'above', theme.lagBadgeBg, w, h, theme, {
            fontSize: 12,
            height: 26,
            offset: -13,
            noPointer: true,
            textColor: isBottom ? theme.lagUpText : theme.lagDownText,
            borderColor: accent,
            alpha: gapAlpha
          });
        }

        const endAlpha = elapsed > T_END - 300 ? Math.min(1, (elapsed - (T_END - 300)) / 300) : 0;
        drawEndLineLabels(ctx, padL + plotW, ma5Pts[ma5Pts.length - 1].y, ma20Pts[ma20Pts.length - 1].y, theme, endAlpha);
      }];
    }

    /* ------------------------- PAGE 5: 주의할 점 ② 횡보장 속임수 ------------------------- */
    function renderPage5() {
      const ds = DATASETS.p5Sideways;

      pageViewport.innerHTML = `
        <div class="page-enter">
          <div class="mb-3">
            <span class="tint-down inline-block px-2.5 py-0.5 rounded-lg border text-[12.5px] font-extrabold mb-1">5단계 · 주의할 점 ②</span>
            <h2 class="text-main text-[20px] sm:text-[21px] font-extrabold leading-snug">옆으로 기어갈 때의 함정 (횡보장)</h2>
            <p class="text-sub text-[15.5px] sm:text-[16px] font-medium mt-1 leading-relaxed">
              주가가 좁은 폭에서 오르내릴 때는 <strong class="text-main">신호가 너무 자주 떠서</strong> 믿기 어려워요.
            </p>
          </div>

          ${renderLegendHtml()}

          <div class="surface-chart theme-surface rounded-2xl border overflow-hidden">
            <div class="w-full h-[275px] sm:h-[290px]">
              <canvas id="canvas-p5" class="chart-canvas" aria-label="횡보장에서 이동평균선이 꼬이는 속임수 애니메이션 차트"></canvas>
            </div>

            <div id="p5-summary-banner" class="surface-sub theme-surface mx-3 mb-3 p-3 rounded-xl border text-center text-[14px] sm:text-[14.5px] font-extrabold text-sub transition-all duration-300">
              선들이 반복해서 꼬이는 모습을 지켜보세요...
            </div>
          </div>

          ${renderPlaybackBarHtml(false)}

          <div class="surface-sub theme-surface mt-3.5 p-3.5 rounded-2xl border text-[15px] leading-[1.6] text-sub">
            <p>• 뚜렷한 방향 없이 옆으로만 기어가는 구간에서는 주황선과 초록선이 실타래처럼 엉켜요.</p>
            <p class="mt-1">• 이때 신호만 보고 사고팔면 <strong class="text-main">비싸게 사고 싸게 파는 실수</strong>를 반복하기 쉬우니, <strong class="text-up-accent">잠시 쉬어가세요!</strong></p>
          </div>
        </div>
      `;

      bindPlaybackBarEvents();

      const canvas = $id('canvas-p5');
      const summaryBanner = $id('p5-summary-banner');
      const crosses = ds.crosses.slice(0, 4);

      const T_END = 5200;
      const T_CYCLE = 8000;
      let lastBannerComplete = null;

      appState.activeRenderers = [(rawElapsed) => {
        const elapsed = rawElapsed % T_CYCLE;
        const theme = getCanvasTheme();
        const { ctx, w, h } = syncCanvasSize(canvas);
        fillChartBg(ctx, w, h, theme);

        const padL = 14, padR = 40, padT = 26, padB = 22;
        const plotW = w - padL - padR;
        const plotH = h - padT - padB;
        const minV = 34, maxV = 70;

        const xForIdx = (i) => padL + (i / (ds.count - 1)) * plotW;
        const yForVal = (v) => padT + ((maxV - v) / (maxV - minV)) * plotH;

        const ma5Pts = ds.ma5.map((v, i) => ({ x: xForIdx(i), y: yForVal(v) }));
        const ma20Pts = ds.ma20.map((v, i) => ({ x: xForIdx(i), y: yForVal(v) }));

        const p = easeInOutQuad(Math.min(1, elapsed / T_END));
        const currentX = padL + plotW * p;

        // 횡보 박스권 영역
        const bandTop = yForVal(62);
        const bandBot = yForVal(42);
        ctx.save();
        ctx.fillStyle = theme.boxFill;
        drawRoundRect(ctx, padL, bandTop, plotW, bandBot - bandTop, 10);
        ctx.fill();
        ctx.strokeStyle = theme.boxStroke;
        ctx.lineWidth = 1.3;
        ctx.setLineDash([5, 4]);
        ctx.stroke();

        ctx.setLineDash([]);
        ctx.font = `700 12px 'Noto Sans KR', sans-serif`;
        ctx.fillStyle = theme.boxLabel;
        ctx.textAlign = 'left';
        ctx.fillText('↔ 옆으로 맴도는 구간 (방향 없음)', padL + 8, bandTop - 7);
        ctx.restore();

        drawCandles(ctx, ds, xForIdx, yForVal, currentX, Math.max(5.5, plotW / ds.count * 0.52), theme);
        strokeSmoothLine(ctx, ma20Pts, COLORS.ma20, 4.1, currentX + 1, w, h, theme);
        strokeSmoothLine(ctx, ma5Pts, COLORS.ma5, 4.3, currentX + 1, w, h, theme);
        drawMovingTips(ctx, currentX, getYAtX(ma5Pts, currentX), getYAtX(ma20Pts, currentX), theme, elapsed < T_END - 80);

        let shownCount = 0;
        crosses.forEach((c) => {
          const cx = xForIdx(c.index);
          const cy = yForVal(c.value);
          if (currentX >= cx - 1) {
            shownCount++;
            const isGolden = c.type === 'golden';
            const col = isGolden ? COLORS.up : COLORS.down;
            ctx.save();
            ctx.fillStyle = col;
            ctx.strokeStyle = theme.dotStroke;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(cx, cy, 5.2, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            ctx.restore();

            drawCalloutBadge(ctx, isGolden ? '오름?' : '내림?', cx, cy, isGolden ? 'above' : 'below', col, w, h, theme, {
              fontSize: 12, height: 24, padX: 9, offset: 16
            });
          }
        });

        const isComplete = elapsed >= T_END * 0.92;
        if (isComplete !== lastBannerComplete) {
          lastBannerComplete = isComplete;
          if (isComplete) {
            summaryBanner.className = 'tint-up theme-surface mx-3 mb-3 p-3 rounded-xl border text-center text-[14px] sm:text-[14.5px] font-extrabold transition-all duration-300';
            summaryBanner.textContent = '⚠ 신호만 믿고 사고팔면 오히려 손해! 선이 꼬여 있으면 잠시 쉬어가세요.';
          } else {
            summaryBanner.className = 'surface-sub theme-surface mx-3 mb-3 p-3 rounded-xl border text-center text-[14px] sm:text-[14.5px] font-bold text-sub transition-all duration-300';
            summaryBanner.textContent = `선들이 반복해서 꼬이고 있어요... (속임수 신호 ${shownCount}번 발생)`;
          }
        } else if (!isComplete) {
          summaryBanner.textContent = `선들이 반복해서 꼬이고 있어요... (속임수 신호 ${shownCount}번 발생)`;
        }

        const endAlpha = elapsed > T_END - 300 ? Math.min(1, (elapsed - (T_END - 300)) / 300) : 0;
        drawEndLineLabels(ctx, padL + plotW, ma5Pts[ma5Pts.length - 1].y, ma20Pts[ma20Pts.length - 1].y, theme, endAlpha);
      }];
    }

    /* ------------------------- PAGE 6: 2문제 미니 퀴즈 & 핵심 3줄 정리 ------------------------- */
    function renderPage6() {
      const q1Ans = appState.quizAnswers.q1;
      const q2Ans = appState.quizAnswers.q2;
      const solvedCount = (q1Ans ? 1 : 0) + (q2Ans ? 1 : 0);

      pageViewport.innerHTML = `
        <div class="page-enter space-y-4">
          <div>
            <div class="flex items-center justify-between gap-2 mb-1">
              <span class="btn-primary inline-block px-2.5 py-0.5 rounded-lg text-[12.5px] font-extrabold">6단계 · 실전 확인</span>
              <div class="flex items-center gap-2">
                <span class="text-[13.5px] font-extrabold ${solvedCount === 2 ? 'text-ok-accent' : 'text-muted'}">
                  퀴즈 완료 ${solvedCount} / 2
                </span>
                ${solvedCount > 0 ? `
                  <button
                    id="btn-reset-quiz"
                    type="button"
                    class="btn-secondary px-2.5 py-1 rounded-lg border text-[12.5px] font-extrabold active:scale-95 transition"
                  >
                    다시 풀기
                  </button>
                ` : ''}
              </div>
            </div>
            <h2 class="text-main text-[20px] sm:text-[21px] font-extrabold leading-snug">2문제 미니 퀴즈 &amp; 핵심 3줄 정리</h2>
          </div>

          <!-- ==================== 퀴즈 1 ==================== -->
          <article class="surface-chart theme-surface rounded-2xl border p-3.5">
            <p class="text-main text-[15.5px] sm:text-[16px] font-extrabold mb-2.5">
              <span class="text-up-accent">Q1.</span> 어느 쪽이 더 믿을 만한 골든크로스일까요?
            </p>

            <div class="grid grid-cols-2 gap-2.5">
              <!-- 보기 A -->
              <button
                type="button"
                data-quiz="q1"
                data-choice="A"
                class="quiz-choice theme-surface text-left rounded-2xl border-2 p-2 transition active:scale-[0.98] ${
                  q1Ans === 'A'
                    ? 'tint-ok'
                    : q1Ans === 'B'
                      ? 'surface-sub border-[#10B981]'
                      : 'surface-sub border-theme hover:border-[#94A3B8]'
                }"
              >
                <div class="flex items-center justify-between mb-1.5 px-1">
                  <span class="text-main text-[14px] font-extrabold">(A)</span>
                  <span class="text-up-accent text-[11.5px] font-extrabold">거래량 폭발</span>
                </div>
                <!-- 다크모드 실시간 CSS 변수 연동 SVG A -->
                <svg viewBox="0 0 150 104" class="w-full h-auto rounded-xl border border-theme" style="background-color: var(--bg-chart);">
                  <path d="M 10 50 Q 60 52, 95 45 T 140 32" fill="none" stroke="#10B981" stroke-width="3.2" stroke-linecap="round"/>
                  <path d="M 10 62 Q 48 64, 72 48 T 140 16" fill="none" stroke="#F59E0B" stroke-width="3.4" stroke-linecap="round"/>
                  <circle cx="72" cy="48" r="5" fill="#E53935" stroke="var(--bg-chart)" stroke-width="2"/>
                  <line x1="8" y1="74" x2="142" y2="74" stroke="var(--border-main)" stroke-width="1"/>
                  <rect x="16" y="92" width="7" height="8" rx="1.5" fill="#64748B" fill-opacity="0.45"/>
                  <rect x="29" y="93" width="7" height="7" rx="1.5" fill="#64748B" fill-opacity="0.45"/>
                  <rect x="42" y="91" width="7" height="9" rx="1.5" fill="#64748B" fill-opacity="0.45"/>
                  <rect x="55" y="90" width="7" height="10" rx="1.5" fill="#E53935" fill-opacity="0.5"/>
                  <rect x="68" y="77" width="8" height="23" rx="1.5" fill="#E53935"/>
                  <rect x="81" y="79" width="8" height="21" rx="1.5" fill="#E53935"/>
                  <rect x="94" y="83" width="7" height="17" rx="1.5" fill="#E53935"/>
                  <rect x="107" y="86" width="7" height="14" rx="1.5" fill="#E53935" fill-opacity="0.55"/>
                  <rect x="120" y="88" width="7" height="12" rx="1.5" fill="#E53935" fill-opacity="0.55"/>
                </svg>
                <p class="text-sub text-[12.5px] font-bold text-center mt-1.5">초록선 완만 + 거래량 ↑</p>
              </button>

              <!-- 보기 B -->
              <button
                type="button"
                data-quiz="q1"
                data-choice="B"
                class="quiz-choice theme-surface text-left rounded-2xl border-2 p-2 transition active:scale-[0.98] ${
                  q1Ans === 'B'
                    ? 'tint-up'
                    : 'surface-sub border-theme hover:border-[#94A3B8]'
                }"
              >
                <div class="flex items-center justify-between mb-1.5 px-1">
                  <span class="text-main text-[14px] font-extrabold">(B)</span>
                  <span class="text-muted text-[11.5px] font-extrabold">거래량 미미</span>
                </div>
                <!-- 다크모드 실시간 CSS 변수 연동 SVG B -->
                <svg viewBox="0 0 150 104" class="w-full h-auto rounded-xl border border-theme" style="background-color: var(--bg-chart);">
                  <path d="M 10 16 L 140 62" fill="none" stroke="#10B981" stroke-width="3.2" stroke-linecap="round"/>
                  <path d="M 10 38 Q 48 56, 74 37 Q 96 26, 114 48 L 140 68" fill="none" stroke="#F59E0B" stroke-width="3.4" stroke-linecap="round"/>
                  <circle cx="71" cy="38" r="4.8" fill="#6B7280" stroke="var(--bg-chart)" stroke-width="2"/>
                  <line x1="8" y1="74" x2="142" y2="74" stroke="var(--border-main)" stroke-width="1"/>
                  <rect x="16" y="88" width="7" height="12" rx="1.5" fill="#1E88E5" fill-opacity="0.6"/>
                  <rect x="29" y="89" width="7" height="11" rx="1.5" fill="#1E88E5" fill-opacity="0.6"/>
                  <rect x="42" y="91" width="7" height="9" rx="1.5" fill="#64748B" fill-opacity="0.45"/>
                  <rect x="55" y="93" width="7" height="7" rx="1.5" fill="#64748B" fill-opacity="0.45"/>
                  <rect x="68" y="93" width="7" height="7" rx="1.5" fill="#64748B" fill-opacity="0.65"/>
                  <rect x="81" y="94" width="7" height="6" rx="1.5" fill="#64748B" fill-opacity="0.65"/>
                  <rect x="94" y="92" width="7" height="8" rx="1.5" fill="#64748B" fill-opacity="0.45"/>
                  <rect x="107" y="88" width="7" height="12" rx="1.5" fill="#1E88E5" fill-opacity="0.6"/>
                  <rect x="120" y="86" width="7" height="14" rx="1.5" fill="#1E88E5" fill-opacity="0.6"/>
                </svg>
                <p class="text-sub text-[12.5px] font-bold text-center mt-1.5">초록선 급하락 + 거래량 ↓</p>
              </button>
            </div>

            ${q1Ans ? `
              <div class="mt-2.5 p-3 rounded-xl border text-[14.5px] leading-relaxed font-medium ${q1Ans === 'A' ? 'tint-ok' : 'tint-up'}">
                ${q1Ans === 'A'
                  ? '<strong>정답이에요! 👏</strong> <span class="text-sub">초록선(20일)이 완만해지고 빨간 거래량이 확 늘어난 <strong class="text-main">(A)</strong>가 진짜 사려는 힘이 붙은 안전한 신호예요.</span>'
                  : '<strong>아쉬워요, 정답은 (A)예요!</strong> <span class="text-sub">(B)처럼 초록선(20일)이 아직 가파르게 내려가고 거래량도 없으면 잠깐 뚫었다가 다시 꺾이기 쉬워요.</span>'}
              </div>
            ` : ''}
          </article>

          <!-- ==================== 퀴즈 2 ==================== -->
          <article class="surface-chart theme-surface rounded-2xl border p-3.5">
            <p class="text-main text-[15.5px] sm:text-[16px] font-extrabold mb-2.5">
              <span class="text-down-accent">Q2.</span> 선들이 이렇게 꼬여 있는 구간에서 골든크로스가 떴다면?
            </p>

            <div class="mb-2.5">
              <svg viewBox="0 0 320 82" class="w-full h-auto rounded-xl border border-theme" style="background-color: var(--bg-chart);">
                <rect x="14" y="16" width="292" height="50" rx="8" fill="#94A3B8" fill-opacity="0.12" stroke="#94A3B8" stroke-opacity="0.55" stroke-dasharray="4 3" stroke-width="1.2"/>
                <path d="M 18 41 Q 90 39, 160 42 T 302 41" fill="none" stroke="#10B981" stroke-width="3.2" stroke-linecap="round"/>
                <path d="M 18 52 Q 46 20, 78 41 T 140 41 T 202 41 T 264 41 Q 284 26, 302 32" fill="none" stroke="#F59E0B" stroke-width="3.4" stroke-linecap="round"/>
                <circle cx="78" cy="41" r="4" fill="#1E88E5"/>
                <circle cx="140" cy="41" r="4" fill="#E53935"/>
                <circle cx="202" cy="41" r="4" fill="#1E88E5"/>
                <circle cx="264" cy="41" r="5.5" fill="#E53935" stroke="var(--bg-chart)" stroke-width="2"/>
                <text x="264" y="29" text-anchor="middle" fill="#E53935" font-size="11.5" font-weight="800">오름?</text>
              </svg>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                data-quiz="q2"
                data-choice="buy"
                class="quiz-choice theme-surface min-h-[48px] px-3.5 py-2.5 rounded-xl border-2 text-[14.5px] font-extrabold transition active:scale-[0.98] ${
                  q2Ans === 'buy'
                    ? 'tint-up'
                    : 'btn-secondary'
                }"
              >
                바로 전액 매수한다
              </button>
              <button
                type="button"
                data-quiz="q2"
                data-choice="wait"
                class="quiz-choice theme-surface min-h-[48px] px-3.5 py-2.5 rounded-xl border-2 text-[14.5px] font-extrabold transition active:scale-[0.98] ${
                  q2Ans === 'wait'
                    ? 'tint-ok'
                    : q2Ans === 'buy'
                      ? 'btn-secondary border-[#10B981]'
                      : 'btn-secondary'
                }"
              >
                속임수일 수 있으니 지켜본다
              </button>
            </div>

            ${q2Ans ? `
              <div class="mt-2.5 p-3 rounded-xl border text-[14.5px] leading-relaxed font-medium ${q2Ans === 'wait' ? 'tint-ok' : 'tint-up'}">
                ${q2Ans === 'wait'
                  ? '<strong>훌륭해요! 👏</strong> <span class="text-sub">선들이 실타래처럼 꼬여 옆으로 기어갈 때는 속임수 신호가 잦으니, 뚜렷한 방향이 나올 때까지 쉬어가며 지켜보는 게 상책이에요.</span>'
                  : '<strong>조심하세요!</strong> <span class="text-sub">이렇게 선이 자주 꼬이는 횡보장에서 바로 전액 매수하면 곧바로 다시 꺾일 위험이 커요. <strong class="text-main">지켜보는 것</strong>이 훨씬 안전해요.</span>'}
              </div>
            ` : ''}
          </article>

          <!-- ==================== 실전 체크카드 3가지 ==================== -->
          <section class="checkcard-box theme-surface rounded-2xl border p-4 shadow-sm">
            <h3 class="text-[16.5px] font-extrabold flex items-center gap-2 mb-3 text-white">
              <span class="inline-flex items-center justify-center w-6 h-6 rounded-full bg-[#F59E0B] text-[#0F172A] text-[13px] font-black">✓</span>
              <span>실전 체크카드 3가지</span>
            </h3>
            <ol class="space-y-2.5 text-[14.5px] sm:text-[15px] leading-relaxed">
              <li class="flex items-start gap-2.5">
                <span class="inline-flex items-center justify-center w-5 h-5 rounded-full text-white text-[12px] font-extrabold shrink-0 mt-0.5" style="background-color: var(--checkcard-num-bg);">1</span>
                <span><strong class="text-white">신호 확인:</strong> <span class="text-[#FCD34D] font-bold">주황(5일)</span>이 <span class="text-[#6EE7B7] font-bold">초록(20일)</span>을 위로 뚫으면 오름, 아래로 뚫으면 내림.</span>
              </li>
              <li class="flex items-start gap-2.5">
                <span class="inline-flex items-center justify-center w-5 h-5 rounded-full text-white text-[12px] font-extrabold shrink-0 mt-0.5" style="background-color: var(--checkcard-num-bg);">2</span>
                <span><strong class="text-white">진짜 힘 체크:</strong> 거래량이 확 늘고, 초록선(20일)이 버텨주는지 함께 보기.</span>
              </li>
              <li class="flex items-start gap-2.5">
                <span class="inline-flex items-center justify-center w-5 h-5 rounded-full text-white text-[12px] font-extrabold shrink-0 mt-0.5" style="background-color: var(--checkcard-num-bg);">3</span>
                <span><strong class="text-white">피해야 할 때:</strong> 선들이 꼬여 옆으로 기어갈 때는 쉬어가기, 한 박자 늦게 뜨는 신호임을 기억하기.</span>
              </li>
            </ol>
          </section>
        </div>
      `;

      pageViewport.querySelectorAll('.quiz-choice').forEach((btn) => {
        btn.addEventListener('click', () => {
          appState.quizAnswers[btn.dataset.quiz] = btn.dataset.choice;
          renderPage6();
        });
      });

      const resetBtn = $id('btn-reset-quiz');
      if (resetBtn) {
        resetBtn.addEventListener('click', () => {
          appState.quizAnswers = { q1: null, q2: null };
          renderPage6();
        });
      }

      appState.activeRenderers = [];
    }

    /**
     * ============================================================================
     * 6. 내비게이션, 페이지 전환, 리사이즈, 스와이프/키보드 제어
     * ============================================================================
     */
    function renderTopPills() {
      pillNav.innerHTML = PAGES_META.map((p) => {
        const isActive = p.id === appState.currentPage;
        return `
          <button
            type="button"
            data-page="${p.id}"
            class="nav-pill theme-surface shrink-0 min-h-[38px] px-3.5 py-1.5 rounded-full text-[13.5px] font-extrabold transition ${
              isActive ? 'btn-primary shadow-sm' : 'nav-pill-idle'
            }"
            aria-current="${isActive ? 'page' : 'false'}"
          >
            ${p.pill}
          </button>
        `;
      }).join('');

      pillNav.querySelectorAll('.nav-pill').forEach((btn) => {
        btn.addEventListener('click', () => goToPage(parseInt(btn.dataset.page, 10)));
      });

      const activePill = pillNav.querySelector(`[data-page="${appState.currentPage}"]`);
      if (activePill) {
        activePill.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
      }
    }

    function updateFooterButtons() {
      const p = appState.currentPage;
      pageCounterBadge.textContent = `${p} / 6`;
      btnPrev.disabled = p <= 1;

      if (p === 6) {
        btnNextLabel.textContent = '1단계부터 다시 보기';
        btnNextIcon.innerHTML = `<path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5" />`;
      } else {
        btnNextLabel.textContent = '다음';
        btnNextIcon.innerHTML = `<path d="M9 18l6-6-6-6" />`;
      }
    }

    function mountCurrentPage() {
      stopAnimation();
      appState.activeRenderers = [];

      renderTopPills();
      updateFooterButtons();

      try {
        switch (appState.currentPage) {
          case 1: renderPage1(); break;
          case 2: renderPage2(); break;
          case 3: renderPage3(); break;
          case 4: renderPage4(); break;
          case 5: renderPage5(); break;
          case 6: renderPage6(); break;
        }
        if (appState.activeRenderers.length > 0) {
          startAnimation(0);
        }
      } catch (err) {
        console.error('페이지 렌더링 중 오류:', err);
      }
    }

    function goToPage(pageNum) {
      const clamped = Math.max(1, Math.min(6, pageNum));
      if (clamped === appState.currentPage) return;
      appState.currentPage = clamped;
      appState.p1Step = 0;
      appState.p3Step = 0;
      mountCurrentPage();
      const scroller = root.closest('[data-guide-scroll]');
      if (scroller) scroller.scrollTo({ top: 0, behavior: 'smooth' });
    }

    btnPrev.addEventListener('click', () => {
      if (appState.currentPage > 1) goToPage(appState.currentPage - 1);
    });

    btnNext.addEventListener('click', () => {
      if (appState.currentPage < 6) goToPage(appState.currentPage + 1);
      else goToPage(1);
    });

    on(window, 'keydown', (e) => {
      if (e.key === 'ArrowRight' && appState.currentPage < 6) goToPage(appState.currentPage + 1);
      else if (e.key === 'ArrowLeft' && appState.currentPage > 1) goToPage(appState.currentPage - 1);
    });

    // 터치 좌우 스와이프 제스처
    let touchStartX = 0, touchStartY = 0;
    pageViewport.addEventListener('touchstart', (e) => {
      if (e.touches.length !== 1) return;
      touchStartX = e.touches[0].clientX;
      touchStartY = e.touches[0].clientY;
    }, { passive: true });

    pageViewport.addEventListener('touchend', (e) => {
      if (e.changedTouches.length !== 1) return;
      const dx = e.changedTouches[0].clientX - touchStartX;
      const dy = e.changedTouches[0].clientY - touchStartY;
      if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.4) {
        if (dx < 0 && appState.currentPage < 6) goToPage(appState.currentPage + 1);
        else if (dx > 0 && appState.currentPage > 1) goToPage(appState.currentPage - 1);
      }
    }, { passive: true });

    // 창 크기 변경 시 정지 상태에서도 캔버스 재렌더링
    let resizeTimer = null;
    on(window, 'resize', () => {
      if (resizeTimer) clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        if (appState.activeRenderers.length > 0) {
          const t = appState.isPaused ? appState.pausedElapsed : (performance.now() - appState.animStartTime);
          appState.activeRenderers.forEach((fn) => fn(t));
        }
      }, 60);
    });

    btnCloseModal.addEventListener('click', () => onClose());

    mountCurrentPage();
  
  return () => {
    stopAnimation();
    if (resizeTimer) clearTimeout(resizeTimer);
    if (toastTimer) clearTimeout(toastTimer);
    cleanups.forEach((fn) => fn());
    root.innerHTML = '';
  };
}
