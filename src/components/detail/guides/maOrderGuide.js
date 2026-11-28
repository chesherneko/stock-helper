/* eslint-disable */
// 원본: 제미나이가 만든 「이동평균선 정배열 · 역배열」 6단계 가이드(HTML)를 앱 팝업 안에서 돌도록 옮긴 것.
// 그림·문구는 원본 그대로. 바꾼 점: root 안에서만 DOM 을 찾고, 자체 밝게/어둡게 버튼 대신 앱의
// <html class="dark"> 를 따르며(바뀌면 그림도 다시 그림), 닫으면 애니메이션·이벤트를 모두 정리한다.

/**
 * @param {HTMLElement} root
 * @param {{ onClose: () => void }} opts
 * @returns {() => void} 정리 함수
 */
export function mountMaOrderGuide(root, { onClose }) {
  root.innerHTML = `<div
    id="app-modal"
    class="modal-shell theme-surface relative w-full max-w-[560px] rounded-[28px] border overflow-hidden flex flex-col"
    role="dialog"
    aria-labelledby="modal-main-title"
  >
    <!-- 토스트 안내 배너 (alert 미사용) -->
    <div
      id="toast-banner"
      class="toast-style pointer-events-none opacity-0 transition-opacity duration-200 absolute top-4 left-1/2 -translate-x-1/2 z-40 text-[14px] font-bold px-4 py-2.5 rounded-full shadow-lg whitespace-nowrap"
      aria-live="polite"
    >
      안내 메시지
    </div>

    <!-- ================================================================
         1. 팝업 상단 헤더 + 다크모드 수동 전환 토글 + 6단계 진행 탭
         ================================================================ -->
    <header class="theme-surface border-b border-theme">
      <div class="px-4 sm:px-5 pt-4 sm:pt-5 pb-3 flex items-start justify-between gap-2">
        <div class="min-w-0 flex-1">
          <div class="flex items-center flex-wrap gap-1.5 mb-1.5">
            <span class="btn-primary inline-flex items-center justify-center px-2.5 py-0.5 rounded-full text-[12.5px] font-extrabold tracking-tight">
              차트 도움말 · 2/9
            </span>
            <span id="page-counter-badge" class="surface-muted text-sub inline-flex items-center px-2.5 py-0.5 rounded-full text-[12.5px] font-extrabold">
              1 / 6
            </span>
          </div>
          <h1 id="modal-main-title" class="text-main text-[20px] sm:text-[22px] font-extrabold tracking-tight leading-snug">
            이동평균선 정배열·역배열
          </h1>
        </div>

        <!-- 우측: 어르신 친화 다크모드 토글 + 닫기 버튼 -->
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

      <!-- 가로 스크롤 가능한 6단계 진행 필 탭 -->
      <nav aria-label="6단계 학습 페이지 이동" class="px-4 pb-3.5">
        <div id="pill-nav" class="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
          <!-- JS로 6개 필 렌더링 -->
        </div>
      </nav>
    </header>

    <!-- ================================================================
         2. 본문 동적 콘텐츠 영역 (좌우 터치 스와이프 지원)
         ================================================================ -->
    <section id="page-viewport" class="px-4 sm:px-5 pt-4 pb-4 flex-1">
      <!-- 현재 페이지 내용이 렌더링됨 -->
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
          <svg id="btn-next-icon" class="w-5 h-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">
            <path d="M9 18l6-6-6-6" />
          </svg>
        </button>
      </div>
      <p class="text-muted text-center text-[13px] font-medium mt-2">
        화면을 좌우로 밀거나 키보드 화살표(← →)로도 넘길 수 있어요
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
     * 1. 한국 주식 앱 고정 색상 상수 (라이트/다크 모든 테마에서 절대 불변)
     *    - 오름·양봉·정배열 강조: 빨강 #E53935
     *    - 내림·음봉·역배열 강조: 파랑 #1E88E5
     *    - 보합·혼조: 회색 #6B7280
     *    - 이동평균선 4종: 5일(#F59E0B), 20일(#10B981), 60일(#8B5CF6), 120일(#64748B)
     * ============================================================================
     */
    const COLORS = {
      up: '#E53935',
      down: '#1E88E5',
      flat: '#6B7280',
      ma5: '#F59E0B',
      ma20: '#10B981',
      ma60: '#8B5CF6',
      ma120: '#64748B'
    };

    const MA_META = [
      { key: 'ma5', label: '5', full: '5일', color: COLORS.ma5 },
      { key: 'ma20', label: '20', full: '20일', color: COLORS.ma20 },
      { key: 'ma60', label: '60', full: '60일', color: COLORS.ma60 },
      { key: 'ma120', label: '120', full: '120일', color: COLORS.ma120 }
    ];

    const THEME_STORAGE_KEY = 'chart_guide_theme';

    const PAGES_META = [
      { id: 1, pill: '1. 기본 개념' },
      { id: 2, pill: '2. 혼조·전환' },
      { id: 3, pill: '3. 눌림목' },
      { id: 4, pill: '4. 역배열 함정' },
      { id: 5, pill: '5. 과열 주의' },
      { id: 6, pill: '6. 퀴즈·정리' }
    ];

    function isDarkMode() {
      return document.documentElement.classList.contains('dark');
    }

    /**
     * 현재 테마에 맞춘 Canvas 드로잉 팔레트 반환
     * - 120일선(#64748B)은 다크모드에서도 또렷하게 보이도록 전용 외곽 발광값을 제공
     */
    function getCanvasTheme() {
      const dark = isDarkMode();
      return {
        dark,
        bg: dark ? '#0F172A' : '#FAFBFD',
        grid: dark ? 'rgba(148, 163, 184, 0.16)' : '#E7ECF2',
        divider: dark ? '#263449' : '#E2E8F0',
        labelMuted: dark ? '#94A3B8' : '#64748B',
        dotStroke: dark ? '#0F172A' : '#FAFBFD',
        scanLine: dark ? 'rgba(248, 250, 252, 0.55)' : 'rgba(15, 23, 42, 0.35)',
        candleActiveAlpha: dark ? 0.56 : 0.36,
        candleFutureAlpha: dark ? 0.16 : 0.11,
        ma120Glow: dark ? 'rgba(148, 163, 184, 0.72)' : 'transparent',
        ma120BadgeBorder: dark ? '#94A3B8' : 'rgba(255,255,255,0.6)',
        cushionFill: dark ? 'rgba(16, 185, 129, 0.14)' : 'rgba(16, 185, 129, 0.10)',
        ceilingFill: dark ? 'rgba(30, 136, 229, 0.15)' : 'rgba(30, 136, 229, 0.09)',
        boxFill: dark ? 'rgba(148, 163, 184, 0.12)' : 'rgba(107, 114, 128, 0.08)',
        boxStroke: dark ? 'rgba(148, 163, 184, 0.45)' : 'rgba(107, 114, 128, 0.34)',
        boxLabel: dark ? '#CBD5E1' : '#475569',
        gapShadeOk: dark ? 'rgba(16, 185, 129, 0.18)' : 'rgba(16, 185, 129, 0.12)',
        gapShadeWarn: dark ? 'rgba(229, 57, 53, 0.22)' : 'rgba(229, 57, 53, 0.13)',
        badgeShadow: dark ? 'rgba(0, 0, 0, 0.50)' : 'rgba(15, 23, 42, 0.16)',
        neutralBadgeBg: dark ? '#334155' : '#475569',
        infoPillBg: dark ? '#1E293B' : '#FFFFFF'
      };
    }

    /**
     * ============================================================================
     * 2. 실제 단순이동평균 SMA(5, 20, 60, 120) 수학적 계산 기반 합성 시세 생성기
     *    - 총 185~200봉 생성 (앞 120+봉 워밍업으로 모든 가시 구간 120일선 완벽 계산)
     *    - 화면에는 마지막 64~70봉 구간을 렌더링하여 캔들과 4개 선이 자연스럽게 맞물림
     *    - 실제 종목명·가격 숫자·날짜는 화면에 일절 표시하지 않음
     * ============================================================================
     */
    function buildSma4Dataset({ allCloses, visibleCount, wickSeed = 1, customLows = {}, customHighs = {} }) {
      const total = allCloses.length;
      if (total < 120 + visibleCount) {
        throw new Error('SMA120 계산을 위해 최소 120 + visibleCount 길이가 필요합니다.');
      }

      const calcSma = (period) => {
        const res = new Array(total).fill(null);
        let sum = 0;
        for (let i = 0; i < total; i++) {
          sum += allCloses[i];
          if (i >= period) sum -= allCloses[i - period];
          if (i >= period - 1) res[i] = sum / period;
        }
        return res;
      };

      const s5All = calcSma(5);
      const s20All = calcSma(20);
      const s60All = calcSma(60);
      const s120All = calcSma(120);

      const startIdx = total - visibleCount;
      const candles = [];
      const ma5 = [];
      const ma20 = [];
      const ma60 = [];
      const ma120 = [];

      const uWicks = [1.1, 0.8, 1.4, 0.9, 1.3, 1.0, 1.6, 0.9, 1.2, 0.8];
      const lWicks = [0.9, 1.3, 0.8, 1.2, 1.0, 1.5, 1.1, 0.9, 1.3, 0.8];

      let minV = Infinity;
      let maxV = -Infinity;

      for (let i = 0; i < visibleCount; i++) {
        const idx = startIdx + i;
        const prevClose = allCloses[idx - 1];
        const close = allCloses[idx];
        const diff = close - prevClose;

        let open = prevClose + (diff >= 0 ? -0.22 : 0.22);
        if (Math.abs(close - open) < 0.55) {
          open = close + (diff >= 0 ? -0.6 : 0.6);
        }

        const isUp = close >= open;
        const top = Math.max(open, close);
        const bot = Math.min(open, close);

        const high = customHighs[i] !== undefined ? customHighs[i] : top + uWicks[(i + wickSeed) % uWicks.length];
        const low = customLows[i] !== undefined ? customLows[i] : bot - lWicks[(i + wickSeed * 3) % lWicks.length];

        candles.push({ index: i, open, close, high, low, isUp });
        ma5.push(s5All[idx]);
        ma20.push(s20All[idx]);
        ma60.push(s60All[idx]);
        ma120.push(s120All[idx]);

        minV = Math.min(minV, low, s5All[idx], s20All[idx], s60All[idx], s120All[idx]);
        maxV = Math.max(maxV, high, s5All[idx], s20All[idx], s60All[idx], s120All[idx]);
      }

      return { count: visibleCount, candles, ma5, ma20, ma60, ma120, minV, maxV };
    }

    /**
     * 구간별 부드러운 선형 보간 배열 생성 도우미
     * points: [{ i: index, v: value }, ...]
     */
    function generateKeyframedSeries(length, keyframes, waveFn = null) {
      const arr = new Array(length);
      for (let i = 0; i < length; i++) {
        let val = keyframes[keyframes.length - 1].v;
        for (let k = 0; k < keyframes.length - 1; k++) {
          const a = keyframes[k];
          const b = keyframes[k + 1];
          if (i >= a.i && i <= b.i) {
            const t = (i - a.i) / Math.max(1, b.i - a.i);
            val = a.v + (b.v - a.v) * t;
            break;
          }
        }
        if (waveFn) val += waveFn(i);
        arr[i] = val;
      }
      return arr;
    }

    // 모든 페이지의 실제 185~200봉 SMA(5/20/60/120) 데이터셋 사전 생성
    const DATASETS = (() => {
      // [Page 1A] 정배열: 꾸준한 우상향 (항상 5 > 20 > 60 > 120)
      const p1BullCloses = generateKeyframedSeries(
        192,
        [
          { i: 0, v: 18 },
          { i: 60, v: 36 },
          { i: 125, v: 64 },
          { i: 191, v: 108 }
        ],
        (i) => Math.sin(i * 0.42) * 1.45 + Math.cos(i * 0.18) * 0.8
      );
      const p1Bull = buildSma4Dataset({ allCloses: p1BullCloses, visibleCount: 64, wickSeed: 1 });

      // [Page 1B] 역배열: 정배열의 정확한 거울 대칭 (항상 120 > 60 > 20 > 5)
      const p1BearCloses = p1BullCloses.map((v) => 126 - v);
      const p1Bear = buildSma4Dataset({ allCloses: p1BearCloses, visibleCount: 64, wickSeed: 2 });

      // [Page 2A] 혼조 (뒤엉킴): 좁은 폭 안에서 파동이 교차하며 4개 선이 서로 엉킴
      const p2MixedCloses = generateKeyframedSeries(
        190,
        [
          { i: 0, v: 50 },
          { i: 189, v: 50 }
        ],
        (i) =>
          Math.sin(i * 0.29) * 4.8 +
          Math.cos(i * 0.13) * 3.4 +
          Math.sin(i * 0.055) * 2.2
      );
      const p2Mixed = buildSma4Dataset({ allCloses: p2MixedCloses, visibleCount: 64, wickSeed: 3 });

      // [Page 2B] 역배열 하락 -> 한곳에 선 모임(혼조) -> 정배열 상승 출발!
      // 총 200봉, 가시 70봉 (global 130 ~ 199)
      // - global 130~148 (visible 0~18): 확실한 역배열 (120 > 60 > 20 > 5)
      // - global 152~170 (visible 22~40): 4개 선이 46~48 부근에 옹기종기 응축!
      // - global 172~199 (visible 42~69): 5 > 20 > 60 > 120 부채꼴 정배열 출발!
      const p2TurnCloses = generateKeyframedSeries(
        200,
        [
          { i: 0, v: 86 },
          { i: 42, v: 74 },
          { i: 78, v: 53 },
          { i: 112, v: 44 },
          { i: 134, v: 35 },
          { i: 146, v: 43 },
          { i: 162, v: 47 },
          { i: 170, v: 49 },
          { i: 184, v: 69 },
          { i: 199, v: 94 }
        ],
        (i) => {
          if (i >= 148 && i <= 170) return Math.sin(i * 0.65) * 1.1;
          return Math.sin(i * 0.35) * 0.95;
        }
      );
      const p2Turn = buildSma4Dataset({ allCloses: p2TurnCloses, visibleCount: 70, wickSeed: 4 });

      // [Page 3] 정배열 눌림목: 정배열 상승 -> 초록선(20일)까지 눌림 후 버팀 -> 다시 상승
      // 총 192봉, 가시 66봉 (global 126 ~ 191)
      const p3BaseCloses = generateKeyframedSeries(
        192,
        [
          { i: 0, v: 18 },
          { i: 65, v: 36 },
          { i: 126, v: 58 },
          { i: 150, v: 75 }, // visible 24: 1차 상승
          { i: 158, v: 66.5 }, // visible 32: 초록선(20일선) 부근으로 건강한 눌림목!
          { i: 161, v: 67.8 }, // visible 35: 초록선 위에서 버팀 확인
          { i: 174, v: 84 }, // visible 48: 강한 재상승
          { i: 191, v: 100 } // visible 65: 상승 유지
        ],
        (i) => (i >= 153 && i <= 163 ? 0 : Math.sin(i * 0.45) * 0.9)
      );
      const p3Temp = buildSma4Dataset({ allCloses: p3BaseCloses, visibleCount: 66, wickSeed: 5 });
      // 눌림목 저점이 20일 초록선에 정확히 맞닿아 지지받는 캔들 꼬리 연출
      const pullbackIdx = 33;
      const p3Pullback = buildSma4Dataset({
        allCloses: p3BaseCloses,
        visibleCount: 66,
        wickSeed: 5,
        customLows: {
          [pullbackIdx - 1]: p3Temp.ma20[pullbackIdx - 1] + 0.3,
          [pullbackIdx]: p3Temp.ma20[pullbackIdx] - 0.15,
          [pullbackIdx + 1]: p3Temp.ma20[pullbackIdx + 1] + 0.4
        }
      });

      // [Page 4] 역배열 가짜 반등(천장 충돌): 역배열 하락 -> 잠깐 반등해 20일·60일 천장에 부딪힘 -> 다시 하락
      // 총 192봉, 가시 66봉 (global 126 ~ 191)
      const p4BaseCloses = generateKeyframedSeries(
        192,
        [
          { i: 0, v: 108 },
          { i: 65, v: 88 },
          { i: 126, v: 64 },
          { i: 147, v: 46 }, // visible 21: 하락 지속
          { i: 155, v: 55.2 }, // visible 29: "싸 보인다!" 잠깐 빨간 봉 반등 -> 20일선 천장 충돌
          { i: 158, v: 54.0 }, // visible 32: 천장에 막혀 주춤
          { i: 172, v: 37 }, // visible 46: 다시 파란 봉으로 급락
          { i: 191, v: 21 }  // visible 65: 하락 추세 지속
        ],
        (i) => (i >= 149 && i <= 160 ? 0 : Math.sin(i * 0.44) * 0.95)
      );
      const p4Temp = buildSma4Dataset({ allCloses: p4BaseCloses, visibleCount: 66, wickSeed: 6 });
      const rejectIdx = 30;
      const ceilingYVal = Math.max(p4Temp.ma20[rejectIdx], p4Temp.ma20[rejectIdx] + 1.4);
      const p4Rejection = buildSma4Dataset({
        allCloses: p4BaseCloses,
        visibleCount: 66,
        wickSeed: 6,
        customHighs: {
          [rejectIdx - 1]: ceilingYVal - 0.4,
          [rejectIdx]: ceilingYVal + 0.6,
          [rejectIdx + 1]: p4Temp.ma20[rejectIdx + 1] + 0.2
        }
      });

      // [Page 5A] 안정적 정배열: 고르고 일정한 간격으로 나란히 우상향
      const p5HealthyCloses = generateKeyframedSeries(
        192,
        [
          { i: 0, v: 20 },
          { i: 70, v: 42 },
          { i: 130, v: 66 },
          { i: 191, v: 96 }
        ],
        (i) => Math.sin(i * 0.4) * 1.1
      );
      const p5Healthy = buildSma4Dataset({ allCloses: p5HealthyCloses, visibleCount: 64, wickSeed: 7 });

      // [Page 5B] 과열된 정배열: 주가와 5일선이 너무 급등해 간격이 크게 벌어짐 -> 고무줄처럼 20일선으로 숨 고르기!
      // 총 192봉, 가시 64봉 (global 128 ~ 191)
      const p5OverheatCloses = generateKeyframedSeries(
        192,
        [
          { i: 0, v: 20 },
          { i: 70, v: 38 },
          { i: 128, v: 56 },
          { i: 150, v: 66 },  // visible 22: 적당한 정배열
          { i: 165, v: 106 }, // visible 37: 단기 폭등! 5일선과 20/60일선 사이가 크게 벌어짐
          { i: 168, v: 108 }, // visible 40: 과열 꼭대기
          { i: 180, v: 83 },  // visible 52: 고무줄처럼 20일선 쪽으로 훅 되돌림(숨 고르기)
          { i: 191, v: 86 }   // visible 63: 진정
        ],
        (i) => (i >= 152 && i <= 182 ? Math.sin(i * 0.8) * 0.7 : Math.sin(i * 0.4) * 0.9)
      );
      const p5Overheat = buildSma4Dataset({ allCloses: p5OverheatCloses, visibleCount: 64, wickSeed: 8 });

      return {
        p1Bull,
        p1Bear,
        p2Mixed,
        p2Turn,
        p3Pullback,
        p3PullbackIdx: pullbackIdx,
        p4Rejection,
        p4RejectIdx: rejectIdx,
        p5Healthy,
        p5Overheat
      };
    })();

    /**
     * ============================================================================
     * 3. Canvas 드로잉 공용 유틸리티 (DPR 스케일링 · 다크모드 동기화 · 겹침 방지)
     * ============================================================================
     */
    function easeOutCubic(t) {
      const x = Math.max(0, Math.min(1, t));
      return 1 - Math.pow(1 - x, 3);
    }

    function easeInOutQuad(t) {
      const x = Math.max(0, Math.min(1, t));
      return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
    }

    function drawRoundRect(ctx, x, y, w, h, r) {
      const radius = Math.min(r, Math.max(0, w / 2), Math.max(0, h / 2));
      ctx.beginPath();
      ctx.moveTo(x + radius, y);
      ctx.arcTo(x + w, y, x + w, y + h, radius);
      ctx.arcTo(x + w, y + h, x, y + h, radius);
      ctx.arcTo(x, y + h, x, y, radius);
      ctx.arcTo(x, y, x + w, y, radius);
      ctx.closePath();
    }

    // 반응형 DPR 스케일링 (선명한 레티나 렌더링)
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

    function fillChartBg(ctx, w, h, theme) {
      ctx.fillStyle = theme.bg;
      ctx.fillRect(0, 0, w, h);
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

    // Catmull-Rom 부드러운 이동평균선 (다크모드 120일선 시인성 보강 포함)
    function strokeSmoothLine(ctx, pts, color, lineWidth, clipX, w, h, theme, isMa120 = false) {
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

      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      // 다크모드에서 120일선(#64748B)이 어두운 배경에 묻히지 않도록 은은한 외곽 글로우 추가
      if (theme && theme.dark && isMa120) {
        ctx.strokeStyle = 'rgba(203, 213, 225, 0.30)';
        ctx.lineWidth = lineWidth + 2.4;
        ctx.stroke();
      }

      ctx.strokeStyle = color;
      ctx.lineWidth = lineWidth;
      if (theme && theme.dark) {
        ctx.shadowColor = isMa120 ? theme.ma120Glow : color;
        ctx.shadowBlur = isMa120 ? 8 : 6;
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

    // 한국식 배경 캔들 (빨강=양봉, 파랑=음봉)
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
        const bodyH = Math.max(2.2, Math.abs(yC - yO));
        const col = c.isUp ? COLORS.up : COLORS.down;

        ctx.globalAlpha = x <= currentX + 2 ? activeA : futureA;
        ctx.strokeStyle = col;
        ctx.fillStyle = col;
        ctx.lineWidth = 1.25;

        ctx.beginPath();
        ctx.moveTo(x, yH);
        ctx.lineTo(x, yL);
        ctx.stroke();

        drawRoundRect(ctx, x - candleW / 2, top, candleW, bodyH, 1.2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 4개 이동평균선 한 번에 그리기 (120 -> 60 -> 20 -> 5 순으로 겹침 우선순위 깔끔하게)
    function drawAll4MAs(ctx, ptsMap, currentX, w, h, theme, thickScale = 1) {
      strokeSmoothLine(ctx, ptsMap.ma120, COLORS.ma120, 3.3 * thickScale, currentX + 1, w, h, theme, true);
      strokeSmoothLine(ctx, ptsMap.ma60, COLORS.ma60, 3.3 * thickScale, currentX + 1, w, h, theme, false);
      strokeSmoothLine(ctx, ptsMap.ma20, COLORS.ma20, 3.5 * thickScale, currentX + 1, w, h, theme, false);
      strokeSmoothLine(ctx, ptsMap.ma5, COLORS.ma5, 3.8 * thickScale, currentX + 1, w, h, theme, false);
    }

    function drawMoving4Tips(ctx, ptsMap, currentX, theme, visible = true) {
      if (!visible) return;
      ctx.save();
      const order = [
        { pts: ptsMap.ma120, c: COLORS.ma120, r: 3.8 },
        { pts: ptsMap.ma60, c: COLORS.ma60, r: 3.8 },
        { pts: ptsMap.ma20, c: COLORS.ma20, r: 4.1 },
        { pts: ptsMap.ma5, c: COLORS.ma5, r: 4.5 }
      ];
      order.forEach((item) => {
        const y = getYAtX(item.pts, currentX);
        ctx.beginPath();
        ctx.arc(currentX, y, item.r, 0, Math.PI * 2);
        ctx.fillStyle = item.c;
        ctx.strokeStyle = theme.dotStroke;
        ctx.lineWidth = 1.8;
        ctx.fill();
        ctx.stroke();
      });
      ctx.restore();
    }

    // 동심원 펄스 마커
    function drawPulseMarker(ctx, cx, cy, color, pulseSec, theme, scale = 1) {
      ctx.save();
      for (let k = 0; k < 2; k++) {
        const phase = ((pulseSec + k * 0.5) % 1.4) / 1.4;
        const r = (7 + phase * 15) * scale;
        const alpha = (1 - phase) * (theme.dark ? 0.85 : 0.72);
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.strokeStyle = color;
        ctx.globalAlpha = alpha;
        ctx.lineWidth = 2.2;
        ctx.stroke();
      }
      ctx.globalAlpha = theme.dark ? 0.28 : 0.18;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(cx, cy, 10 * scale, 0, Math.PI * 2);
      ctx.fill();

      ctx.globalAlpha = 1;
      ctx.fillStyle = color;
      ctx.strokeStyle = theme.dotStroke;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(cx, cy, 5.2 * scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // 두꺼운 방향 화살표
    function drawThickArrow(ctx, x1, y1, x2, y2, color, theme, progress = 1, width = 4.2) {
      if (progress <= 0.02) return;
      const curX = x1 + (x2 - x1) * progress;
      const curY = y1 + (y2 - y1) * progress;
      const angle = Math.atan2(y2 - y1, x2 - x1);
      const headLen = 11;

      ctx.save();
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = width;
      ctx.lineCap = 'round';
      if (theme && theme.dark) {
        ctx.shadowColor = color;
        ctx.shadowBlur = 7;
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

    // 경계 클램핑 말풍선 배지 (잘림 방지)
    function drawCalloutBadge(ctx, text, anchorX, anchorY, direction, bgColor, canvasW, canvasH, theme, options = {}) {
      const fontSize = options.fontSize || 12.2;
      const padX = options.padX || 10;
      const badgeH = options.height || 26;
      const offset = options.offset !== undefined ? options.offset : 18;
      const textColor = options.textColor || '#FFFFFF';
      const borderColor = options.borderColor || (theme.dark ? 'rgba(255,255,255,0.16)' : null);
      const alpha = options.alpha !== undefined ? options.alpha : 1;
      if (alpha <= 0.02) return;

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
      } else if (direction === 'below') {
        by = Math.min(canvasH - badgeH - 6, anchorY + offset);
      } else {
        by = Math.max(6, Math.min(canvasH - badgeH - 6, anchorY - badgeH / 2));
      }

      if (!options.noPointer && (direction === 'above' || direction === 'below')) {
        const tipX = Math.max(bx + 10, Math.min(bx + badgeW - 10, anchorX));
        ctx.fillStyle = bgColor;
        ctx.beginPath();
        if (direction === 'above') {
          const baseY = by + badgeH - 1;
          ctx.moveTo(tipX - 5, baseY);
          ctx.lineTo(tipX + 5, baseY);
          ctx.lineTo(tipX, Math.min(anchorY - 5, baseY + 7));
        } else {
          const baseY = by + 1;
          ctx.moveTo(tipX - 5, baseY);
          ctx.lineTo(tipX + 5, baseY);
          ctx.lineTo(tipX, Math.max(anchorY + 5, baseY - 7));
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
        ctx.lineWidth = options.borderColor ? 1.6 : 1;
        ctx.stroke();
      }

      ctx.fillStyle = textColor;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, bx + badgeW / 2, by + badgeH / 2 + 0.5);
      ctx.restore();
    }

    /**
     * 우측 세로 정렬 4종 둥근 숫자 배지 (5 / 20 / 60 / 120)
     * - 절대 겹치지 않도록 최소 간격 완화 알고리즘 적용 + 미세 연결 점선
     */
    function drawOrderedRightBadges(ctx, items, anchorX, badgeX, minY, maxY, theme, alpha = 1, compact = false) {
      if (alpha <= 0.02) return;
      const badgeH = compact ? 19 : 21;
      const badgeW = compact ? 34 : 38;
      const minGap = badgeH + 3;

      // 위에서 아래 순서로 정렬
      const sorted = items.map((it) => ({ ...it, drawY: it.y })).sort((a, b) => a.drawY - b.drawY);

      // 겹침 방지 반복 완화
      for (let iter = 0; iter < 6; iter++) {
        for (let i = 1; i < sorted.length; i++) {
          const diff = sorted[i].drawY - sorted[i - 1].drawY;
          if (diff < minGap) {
            const push = (minGap - diff) / 2;
            sorted[i - 1].drawY -= push;
            sorted[i].drawY += push;
          }
        }
        // 상하 경계 클램핑
        if (sorted[0].drawY < minY + badgeH / 2) {
          sorted[0].drawY = minY + badgeH / 2;
        }
        for (let i = 1; i < sorted.length; i++) {
          if (sorted[i].drawY < sorted[i - 1].drawY + minGap) {
            sorted[i].drawY = sorted[i - 1].drawY + minGap;
          }
        }
        const last = sorted.length - 1;
        if (sorted[last].drawY > maxY - badgeH / 2) {
          sorted[last].drawY = maxY - badgeH / 2;
          for (let i = last - 1; i >= 0; i--) {
            if (sorted[i].drawY > sorted[i + 1].drawY - minGap) {
              sorted[i].drawY = sorted[i + 1].drawY - minGap;
            }
          }
        }
      }

      ctx.save();
      ctx.globalAlpha = alpha;
      sorted.forEach((it) => {
        // 연결선
        ctx.strokeStyle = it.color;
        ctx.globalAlpha = alpha * 0.55;
        ctx.lineWidth = 1.2;
        ctx.setLineDash([2, 2]);
        ctx.beginPath();
        ctx.moveTo(anchorX + 3, it.y);
        ctx.lineTo(badgeX - 2, it.drawY);
        ctx.stroke();

        // 둥근 배지
        ctx.setLineDash([]);
        ctx.globalAlpha = alpha;
        drawRoundRect(ctx, badgeX, it.drawY - badgeH / 2, badgeW, badgeH, badgeH / 2);
        ctx.fillStyle = it.color;
        ctx.fill();

        if (it.key === 'ma120' && theme.dark) {
          ctx.strokeStyle = theme.ma120BadgeBorder;
          ctx.lineWidth = 1.2;
          ctx.stroke();
        }

        ctx.fillStyle = '#FFFFFF';
        ctx.font = `800 ${compact ? 11 : 11.8}px 'Noto Sans KR', sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(it.label, badgeX + badgeW / 2, it.drawY + 0.5);
      });
      ctx.restore();
    }

    // 세로 양방향 간격 브래킷 (5페이지 과열/안정 비교용)
    function drawVerticalBracket(ctx, x, yTop, yBot, color, alpha = 1) {
      if (alpha <= 0.02) return;
      const top = Math.min(yTop, yBot);
      const bot = Math.max(yTop, yBot);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = 2.4;

      // 세로축
      ctx.beginPath();
      ctx.moveTo(x, top + 2);
      ctx.lineTo(x, bot - 2);
      ctx.stroke();

      // 상단 화살촉
      ctx.beginPath();
      ctx.moveTo(x, top);
      ctx.lineTo(x - 4.5, top + 7);
      ctx.lineTo(x + 4.5, top + 7);
      ctx.closePath();
      ctx.fill();

      // 하단 화살촉
      ctx.beginPath();
      ctx.moveTo(x, bot);
      ctx.lineTo(x - 4.5, bot - 7);
      ctx.lineTo(x + 4.5, bot - 7);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    /**
     * ============================================================================
     * 4. 전역 앱 상태 및 애니메이션 · 테마 동기화 엔진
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
      p1Mode: 'compare',   // 'compare' | 'bull' | 'bear'
      p1Step: 0,           // 0(자동) | 1 | 2 | 3
      p2Mode: 'turn',      // 'mixed' | 'turn'
      p2Step: 0,           // 0(자동) | 1 | 2 | 3
      p3Step: 0,           // 0(자동) | 1 | 2 | 3
      p4Step: 0,           // 0(자동) | 1 | 2 | 3
      p5Mode: 'compare',   // 'compare' | 'healthy' | 'overheat'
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
      }, 2100);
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
      appState.p1Step = 0;
      appState.p2Step = 0;
      appState.p3Step = 0;
      appState.p4Step = 0;
      startAnimation(0);
    }

    function updatePlaybackControlsUI() {
      const pauseBtn = $id('btn-pause-play');
      if (!pauseBtn) return;
      if (appState.isPaused) {
        pauseBtn.innerHTML = `
          <svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.14v14l11-7-11-7z"/></svg>
          <span>재생</span>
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

    // 4개 이동평균선 공통 범례 바
    function renderLegend4Html() {
      return `
        <div class="surface-sub theme-surface flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 py-2 px-3 rounded-2xl border mb-3">
          <div class="flex items-center gap-1.5">
            <span class="inline-block w-4 h-[4px] rounded-full bg-[#F59E0B]"></span>
            <span class="text-main text-[13px] sm:text-[13.5px] font-bold">5일<span class="text-muted font-medium"> 주황</span></span>
          </div>
          <div class="flex items-center gap-1.5">
            <span class="inline-block w-4 h-[4px] rounded-full bg-[#10B981]"></span>
            <span class="text-main text-[13px] sm:text-[13.5px] font-bold">20일<span class="text-muted font-medium"> 초록</span></span>
          </div>
          <div class="flex items-center gap-1.5">
            <span class="inline-block w-4 h-[4px] rounded-full bg-[#8B5CF6]"></span>
            <span class="text-main text-[13px] sm:text-[13.5px] font-bold">60일<span class="text-muted font-medium"> 보라</span></span>
          </div>
          <div class="flex items-center gap-1.5">
            <span class="inline-block w-4 h-[4px] rounded-full bg-[#64748B] ring-1 ring-slate-400/50"></span>
            <span class="text-main text-[13px] sm:text-[13.5px] font-bold">120일<span class="text-muted font-medium"> 회청</span></span>
          </div>
        </div>
      `;
    }

    // 공통 하단 재생 컨트롤 바
    function renderPlaybackBarHtml(includeFreeze = false) {
      if (includeFreeze) {
        return `
          <div class="grid grid-cols-3 gap-1.5 mt-3">
            <button id="btn-pause-play" type="button" class="btn-secondary theme-surface min-h-[44px] px-2 rounded-xl border-2 active:scale-[0.98] text-[13.5px] sm:text-[14px] font-extrabold flex items-center justify-center gap-1 transition">
              <svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="5" width="4.5" height="14" rx="1.2"/><rect x="13.5" y="5" width="4.5" height="14" rx="1.2"/></svg>
              <span>일시정지</span>
            </button>
            <button id="btn-freeze-key" type="button" class="tint-warn theme-surface min-h-[44px] px-2 rounded-xl border active:scale-[0.98] text-[13px] sm:text-[14px] font-extrabold flex items-center justify-center gap-1 transition">
              <span>핵심 멈춤</span>
            </button>
            <button id="btn-replay" type="button" class="btn-primary theme-surface min-h-[44px] px-2 rounded-xl active:scale-[0.98] text-[13.5px] sm:text-[14px] font-extrabold flex items-center justify-center gap-1 transition">
              <svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                <path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5" />
              </svg>
              <span>처음부터</span>
            </button>
          </div>
        `;
      }
      return `
        <div class="grid grid-cols-2 gap-2 mt-3">
          <button id="btn-pause-play" type="button" class="btn-secondary theme-surface min-h-[44px] px-3 rounded-xl border-2 active:scale-[0.98] text-[14.5px] font-extrabold flex items-center justify-center gap-1.5 transition">
            <svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="5" width="4.5" height="14" rx="1.2"/><rect x="13.5" y="5" width="4.5" height="14" rx="1.2"/></svg>
            <span>일시정지</span>
          </button>
          <button id="btn-replay" type="button" class="btn-primary theme-surface min-h-[44px] px-3 rounded-xl active:scale-[0.98] text-[14.5px] font-extrabold flex items-center justify-center gap-1.5 transition">
            <svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
              <path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5" />
            </svg>
            <span>처음부터</span>
          </button>
        </div>
      `;
    }

    function bindPlaybackBarEvents(freezeElapsedMs = null, onFreezeCb = null) {
      const replayBtn = $id('btn-replay');
      const pauseBtn = $id('btn-pause-play');
      const freezeBtn = $id('btn-freeze-key');
      if (replayBtn) replayBtn.addEventListener('click', replayAnimation);
      if (pauseBtn) pauseBtn.addEventListener('click', togglePausePlay);
      if (freezeBtn && freezeElapsedMs !== null) {
        freezeBtn.addEventListener('click', () => {
          if (onFreezeCb) onFreezeCb();
          pauseAt(freezeElapsedMs);
          showToast('선의 위아래 순서를 확인하는 핵심 순간에 멈췄어요');
        });
      }
    }

    /**
     * ============================================================================
     * 5. 6페이지별 UI 및 절차적 Canvas 렌더러 (Page 1 ~ Page 6)
     * ============================================================================
     */

    /* ------------------------- PAGE 1: 기본 개념 (정배열·역배열) ------------------------- */
    function highlightStepGroup(selector, activeStep, tintClassResolver) {
      pageViewport.querySelectorAll(selector).forEach((btn) => {
        const s = parseInt(btn.dataset.step, 10);
        btn.classList.remove('tint-up', 'tint-down', 'tint-ok', 'tint-warn', 'tint-neutral', 'btn-secondary', 'shadow-sm');
        if (s === activeStep) {
          btn.classList.add(tintClassResolver(s), 'shadow-sm');
        } else {
          btn.classList.add('btn-secondary');
        }
      });
    }

    function renderPage1() {
      const mode = appState.p1Mode; // 'compare' | 'bull' | 'bear'
      const isCompare = mode === 'compare';
      const isBullSingle = mode === 'bull';

      // 타임라인: 스캔선 멈칫 1.3초
      const T_SCAN = 1900;
      const T_HOLD = 3200; // 1.3초 멈칫
      const T_END = 4700;
      const T_CYCLE = 7300;

      pageViewport.innerHTML = `
        <div class="page-enter">
          <div class="mb-3">
            <span class="tint-up inline-block px-2.5 py-0.5 rounded-lg border text-[12.5px] font-extrabold mb-1">1단계 · 기본 개념</span>
            <h2 class="text-main text-[20px] sm:text-[21px] font-extrabold leading-snug">선의 순서만 보면 끝! (정배열·역배열)</h2>
            <p class="text-sub text-[16px] font-medium mt-1 leading-relaxed">
              짧은 선부터 위에 쌓이면 <strong class="text-up-accent">오르는 중</strong>, 거꾸로면 <strong class="text-down-accent">내리는 중</strong>이에요.
            </p>
          </div>

          <!-- 3개 보기 모드 전환 탭 -->
          <div class="surface-muted theme-surface grid grid-cols-3 p-1 rounded-2xl gap-1 mb-3">
            <button type="button" data-p1-mode="compare" class="p1-tab min-h-[44px] px-1 rounded-xl text-[13.5px] sm:text-[14.5px] font-extrabold transition ${mode === 'compare' ? 'tab-pill-active text-main' : 'text-sub'}">한눈에 비교</button>
            <button type="button" data-p1-mode="bull" class="p1-tab min-h-[44px] px-1 rounded-xl text-[13.5px] sm:text-[14.5px] font-extrabold transition ${mode === 'bull' ? 'tab-pill-active text-up-accent' : 'text-sub'}">정배열 크게 보기</button>
            <button type="button" data-p1-mode="bear" class="p1-tab min-h-[44px] px-1 rounded-xl text-[13.5px] sm:text-[14.5px] font-extrabold transition ${mode === 'bear' ? 'tab-pill-active text-down-accent' : 'text-sub'}">역배열 크게 보기</button>
          </div>

          <!-- 크게 보기 전용 3단계 점프 버튼 -->
          ${!isCompare ? `
            <div class="grid grid-cols-3 gap-1.5 mb-3">
              <button type="button" data-step="1" class="p1-step-btn btn-secondary min-h-[44px] px-2 rounded-xl border text-[13px] sm:text-[13.5px] font-extrabold transition">① 선 펼쳐짐</button>
              <button type="button" data-step="2" class="p1-step-btn btn-secondary min-h-[44px] px-2 rounded-xl border text-[13px] sm:text-[13.5px] font-extrabold transition">② 순서 확인</button>
              <button type="button" data-step="3" class="p1-step-btn btn-secondary min-h-[44px] px-2 rounded-xl border text-[13px] sm:text-[13.5px] font-extrabold transition">③ 흐름 유지</button>
            </div>
          ` : ''}

          ${renderLegend4Html()}

          <!-- 차트 영역 -->
          <div class="${isCompare ? 'space-y-2.5' : ''}">
            ${(isCompare || mode === 'bull') ? `
              <div class="surface-chart theme-surface rounded-2xl border overflow-hidden">
                <div class="flex items-center justify-between px-3.5 py-2 border-b border-theme-soft">
                  <div class="flex items-center gap-2">
                    <span class="w-2.5 h-2.5 rounded-full bg-[#E53935]"></span>
                    <span class="text-main text-[15.5px] font-extrabold">정배열</span>
                    <span class="text-muted text-[12.5px] font-bold">5→20→60→120</span>
                  </div>
                  <span class="tint-up px-2.5 py-0.5 rounded-full border text-[12.5px] font-extrabold">오르는 중 ▲</span>
                </div>
                <div class="w-full ${isCompare ? 'h-[188px]' : 'h-[275px]'}">
                  <canvas id="canvas-p1-bull" class="chart-canvas" aria-label="정배열 이동평균선 애니메이션 차트"></canvas>
                </div>
              </div>
            ` : ''}

            ${(isCompare || mode === 'bear') ? `
              <div class="surface-chart theme-surface rounded-2xl border overflow-hidden">
                <div class="flex items-center justify-between px-3.5 py-2 border-b border-theme-soft">
                  <div class="flex items-center gap-2">
                    <span class="w-2.5 h-2.5 rounded-full bg-[#1E88E5]"></span>
                    <span class="text-main text-[15.5px] font-extrabold">역배열</span>
                    <span class="text-muted text-[12.5px] font-bold">120→60→20→5</span>
                  </div>
                  <span class="tint-down px-2.5 py-0.5 rounded-full border text-[12.5px] font-extrabold">내리는 중 ▼</span>
                </div>
                <div class="w-full ${isCompare ? 'h-[188px]' : 'h-[275px]'}">
                  <canvas id="canvas-p1-bear" class="chart-canvas" aria-label="역배열 이동평균선 애니메이션 차트"></canvas>
                </div>
              </div>
            ` : ''}
          </div>

          ${renderPlaybackBarHtml(!isCompare)}

          <div class="surface-sub theme-surface mt-3.5 p-3.5 rounded-2xl border text-[16px] leading-[1.6] text-sub">
            최근 가격(5일)이 가장 비쌀수록 선이 위로 쌓여요. 위에서부터 <strong class="text-up-accent">5→20→60→120</strong>이면 꾸준히 오르는 중, 거꾸로면 <strong class="text-down-accent">내리는 중</strong>이에요.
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

      const p1Tint = () => (isBullSingle ? 'tint-up' : 'tint-down');
      pageViewport.querySelectorAll('.p1-step-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const step = parseInt(btn.dataset.step, 10);
          appState.p1Step = step;
          highlightStepGroup('.p1-step-btn', step, p1Tint);
          const jumpMap = { 1: 1200, 2: T_SCAN + 680, 3: T_END };
          pauseAt(jumpMap[step]);
        });
      });

      bindPlaybackBarEvents(!isCompare ? T_SCAN + 680 : null, () => {
        appState.p1Step = 2;
        highlightStepGroup('.p1-step-btn', 2, p1Tint);
      });

      if (!isCompare) highlightStepGroup('.p1-step-btn', appState.p1Step || 1, p1Tint);

      let lastAutoStep = -1;

      const makeP1Renderer = (canvasId, dataset, isBull) => {
        const canvas = $id(canvasId);
        if (!canvas) return null;
        const accent = isBull ? COLORS.up : COLORS.down;
        const scanIdx = Math.round(dataset.count * 0.62);

        return (rawElapsed) => {
          const elapsed = rawElapsed % T_CYCLE;
          const theme = getCanvasTheme();
          const { ctx, w, h } = syncCanvasSize(canvas);
          fillChartBg(ctx, w, h, theme);

          const padL = 12, padR = 54, padT = 16, padB = 16;
          const plotW = w - padL - padR;
          const plotH = h - padT - padB;
          const minV = dataset.minV - 5;
          const maxV = dataset.maxV + 6;

          const xForIdx = (i) => padL + (i / (dataset.count - 1)) * plotW;
          const yForVal = (v) => padT + ((maxV - v) / (maxV - minV)) * plotH;

          const ptsMap = {
            ma5: dataset.ma5.map((v, i) => ({ x: xForIdx(i), y: yForVal(v) })),
            ma20: dataset.ma20.map((v, i) => ({ x: xForIdx(i), y: yForVal(v) })),
            ma60: dataset.ma60.map((v, i) => ({ x: xForIdx(i), y: yForVal(v) })),
            ma120: dataset.ma120.map((v, i) => ({ x: xForIdx(i), y: yForVal(v) }))
          };

          const scanX = xForIdx(scanIdx);
          let currentX;
          let scanActive = false;
          let scanAlpha = 0;
          let badgeAlpha = 0;
          let autoStep = 1;

          if (elapsed < T_SCAN) {
            currentX = padL + (scanX - padL) * easeOutCubic(elapsed / T_SCAN);
            autoStep = 1;
          } else if (elapsed < T_HOLD) {
            currentX = scanX;
            scanActive = true;
            scanAlpha = Math.min(1, (elapsed - T_SCAN) / 380);
            badgeAlpha = scanAlpha;
            autoStep = 2;
          } else {
            scanActive = true;
            scanAlpha = 1;
            badgeAlpha = 1;
            const pAfter = easeInOutQuad(Math.min(1, (elapsed - T_HOLD) / (T_END - T_HOLD)));
            currentX = scanX + (padL + plotW - scanX) * pAfter;
            autoStep = 3;
          }

          if (!isCompare && !appState.isPaused && autoStep !== lastAutoStep) {
            lastAutoStep = autoStep;
            highlightStepGroup('.p1-step-btn', autoStep, p1Tint);
          }

          drawSoftGrid(ctx, padL, padR - 4, padT, plotH, w, theme, 3);
          drawCandles(ctx, dataset, xForIdx, yForVal, currentX, Math.max(3.2, plotW / dataset.count * 0.56), theme);
          drawAll4MAs(ctx, ptsMap, currentX, w, h, theme, isCompare ? 0.92 : 1.08);
          drawMoving4Tips(ctx, ptsMap, currentX, theme, elapsed < T_END - 80);

          // 핵심 연출: 세로 "순서 확인 스캔선" + 4개 교차점 펄스 + 우측 4종 순서 배지
          if (scanActive) {
            ctx.save();
            ctx.globalAlpha = scanAlpha;
            ctx.strokeStyle = theme.scanLine;
            ctx.lineWidth = 1.8;
            ctx.setLineDash([4, 4]);
            ctx.beginPath();
            ctx.moveTo(scanX, padT - 4);
            ctx.lineTo(scanX, padT + plotH + 4);
            ctx.stroke();
            ctx.restore();

            const pulseSec = (elapsed - T_SCAN) / 1000;
            const scanPoints = MA_META.map((m) => ({
              ...m,
              y: yForVal(dataset[m.key][scanIdx])
            }));

            scanPoints.forEach((pt) => {
              drawPulseMarker(ctx, scanX, pt.y, pt.color, pulseSec, theme, isCompare ? 0.72 : 0.86);
            });

            // 배지 기준점: 스캔 중엔 스캔선 위치, 이후 끝까지 그려지면 우측 끝점 기준
            const refX = elapsed < T_HOLD ? scanX : currentX;
            const badgeItems = MA_META.map((m) => ({
              ...m,
              y: getYAtX(ptsMap[m.key], refX)
            }));
            drawOrderedRightBadges(
              ctx,
              badgeItems,
              refX,
              w - padR + 10,
              padT,
              padT + plotH,
              theme,
              badgeAlpha,
              isCompare
            );

            // 핵심 메시지 배지
            const msg = isBull ? '짧은 선이 맨 위! 오르는 중' : '짧은 선이 맨 아래! 내리는 중';
            const topY = Math.min(...scanPoints.map((p) => p.y));
            const botY = Math.max(...scanPoints.map((p) => p.y));
            drawCalloutBadge(
              ctx,
              msg,
              scanX - 18,
              isBull ? topY : botY,
              isBull ? 'above' : 'below',
              accent,
              w - padR + 8,
              h,
              theme,
              {
                fontSize: isCompare ? 11.8 : 13,
                height: isCompare ? 24 : 28,
                offset: isCompare ? 12 : 16,
                alpha: badgeAlpha
              }
            );
          }
        };
      };

      appState.activeRenderers = [];
      if (isCompare || mode === 'bull') {
        const rB = makeP1Renderer('canvas-p1-bull', DATASETS.p1Bull, true);
        if (rB) appState.activeRenderers.push(rB);
      }
      if (isCompare || mode === 'bear') {
        const rR = makeP1Renderer('canvas-p1-bear', DATASETS.p1Bear, false);
        if (rR) appState.activeRenderers.push(rR);
      }
    }

    /* ------------------------- PAGE 2: 혼조(뒤엉킴)와 바닥 탈출 ------------------------- */
    function renderPage2() {
      const mode = appState.p2Mode; // 'mixed' | 'turn'
      const isTurn = mode === 'turn';

      const T1 = 1500, T1_HOLD = 2200;
      const T2 = 3600, T2_HOLD = 4700;
      const T3 = 6400, T_CYCLE = 8800;

      pageViewport.innerHTML = `
        <div class="page-enter">
          <div class="mb-3">
            <span class="tint-neutral inline-block px-2.5 py-0.5 rounded-lg border text-[12.5px] font-extrabold mb-1">2단계 · 혼조와 전환</span>
            <h2 class="text-main text-[20px] sm:text-[21px] font-extrabold leading-snug">하나 더! 혼조(뒤엉킴)와 바닥 탈출</h2>
            <p class="text-sub text-[16px] font-medium mt-1 leading-relaxed">
              선들이 한곳에 모였다가 <strong class="text-up-accent">정배열로 펼쳐질 때</strong>가 흐름 전환 신호예요.
            </p>
          </div>

          <!-- 2개 모드 탭 -->
          <div class="surface-muted theme-surface grid grid-cols-2 p-1 rounded-2xl gap-1.5 mb-3">
            <button type="button" data-p2-mode="mixed" class="p2-tab min-h-[44px] px-2 rounded-xl text-[14px] sm:text-[14.5px] font-extrabold transition ${!isTurn ? 'tab-pill-active text-main' : 'text-sub'}">
              혼조 (뒤엉킴)
            </button>
            <button type="button" data-p2-mode="turn" class="p2-tab min-h-[44px] px-2 rounded-xl text-[14px] sm:text-[14.5px] font-extrabold transition ${isTurn ? 'tab-pill-active text-up-accent' : 'text-sub'}">
              역배열 → 정배열 전환
            </button>
          </div>

          <!-- 전환 과정 3단계 점프 버튼 -->
          ${isTurn ? `
            <div class="grid grid-cols-3 gap-1.5 mb-3">
              <button type="button" data-step="1" class="p2-step-btn btn-secondary min-h-[46px] px-1.5 py-1 rounded-xl border text-[12.5px] sm:text-[13.5px] font-extrabold transition leading-tight">
                ① 역배열 하락
              </button>
              <button type="button" data-step="2" class="p2-step-btn btn-secondary min-h-[46px] px-1.5 py-1 rounded-xl border text-[12.5px] sm:text-[13.5px] font-extrabold transition leading-tight">
                ② 선 모임(혼조)
              </button>
              <button type="button" data-step="3" class="p2-step-btn btn-secondary min-h-[46px] px-1.5 py-1 rounded-xl border text-[12.5px] sm:text-[13.5px] font-extrabold transition leading-tight">
                ③ 정배열 출발
              </button>
            </div>
          ` : ''}

          ${renderLegend4Html()}

          <div class="surface-chart theme-surface rounded-2xl border overflow-hidden">
            <div class="flex items-center justify-between px-3.5 py-2 border-b border-theme-soft">
              <span class="text-main text-[15px] font-extrabold">
                ${isTurn ? '바닥 탈출 · 에너지 응축 후 펼쳐짐' : '혼조 구간 · 4개 선이 뒤엉킴'}
              </span>
              <span class="${isTurn ? 'tint-up' : 'tint-neutral'} px-2.5 py-0.5 rounded-full border text-[12.5px] font-extrabold">
                ${isTurn ? '흐름 전환 ▲' : '방향 미정 ↔'}
              </span>
            </div>
            <div class="w-full h-[275px] sm:h-[290px]">
              <canvas id="canvas-p2" class="chart-canvas" aria-label="혼조 및 역배열에서 정배열 전환 애니메이션 차트"></canvas>
            </div>
          </div>

          ${renderPlaybackBarHtml(false)}

          <div class="surface-sub theme-surface mt-3.5 p-3.5 rounded-2xl border text-[16px] leading-[1.6] text-sub">
            선들이 엉켜 있을 땐 방향이 아직 안 정해진 <strong class="text-main">'혼조'</strong>예요. 흩어졌던 선이 한곳에 모인 뒤 <strong class="text-up-accent">정배열로 펼쳐질 때</strong>가 흐름이 바뀌는 신호예요.
          </div>
        </div>
      `;

      pageViewport.querySelectorAll('.p2-tab').forEach((btn) => {
        btn.addEventListener('click', () => {
          appState.p2Mode = btn.dataset.p2Mode;
          appState.p2Step = 0;
          mountCurrentPage();
        });
      });

      const p2Tint = (s) => (s === 1 ? 'tint-down' : s === 2 ? 'tint-neutral' : 'tint-up');
      pageViewport.querySelectorAll('.p2-step-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const step = parseInt(btn.dataset.step, 10);
          appState.p2Step = step;
          highlightStepGroup('.p2-step-btn', step, p2Tint);
          const jumpMap = { 1: T1 + 300, 2: T2 + 500, 3: T3 };
          pauseAt(jumpMap[step]);
        });
      });

      bindPlaybackBarEvents();
      if (isTurn) highlightStepGroup('.p2-step-btn', appState.p2Step || 1, p2Tint);

      const canvas = $id('canvas-p2');
      let lastAutoStep = -1;

      if (!isTurn) {
        // ---- 혼조 (뒤엉킴) 렌더러 ----
        const ds = DATASETS.p2Mixed;
        const T_END = 4800, T_LOOP = 7200;

        appState.activeRenderers = [(rawElapsed) => {
          const elapsed = rawElapsed % T_LOOP;
          const theme = getCanvasTheme();
          const { ctx, w, h } = syncCanvasSize(canvas);
          fillChartBg(ctx, w, h, theme);

          const padL = 14, padR = 52, padT = 22, padB = 20;
          const plotW = w - padL - padR;
          const plotH = h - padT - padB;
          const minV = ds.minV - 8;
          const maxV = ds.maxV + 8;

          const xForIdx = (i) => padL + (i / (ds.count - 1)) * plotW;
          const yForVal = (v) => padT + ((maxV - v) / (maxV - minV)) * plotH;

          const ptsMap = {
            ma5: ds.ma5.map((v, i) => ({ x: xForIdx(i), y: yForVal(v) })),
            ma20: ds.ma20.map((v, i) => ({ x: xForIdx(i), y: yForVal(v) })),
            ma60: ds.ma60.map((v, i) => ({ x: xForIdx(i), y: yForVal(v) })),
            ma120: ds.ma120.map((v, i) => ({ x: xForIdx(i), y: yForVal(v) }))
          };

          const p = easeInOutQuad(Math.min(1, elapsed / T_END));
          const currentX = padL + plotW * p;

          // 혼조 박스 강조
          const boxTop = yForVal(59);
          const boxBot = yForVal(41);
          ctx.save();
          ctx.fillStyle = theme.boxFill;
          drawRoundRect(ctx, padL, boxTop, plotW, boxBot - boxTop, 12);
          ctx.fill();
          ctx.strokeStyle = theme.boxStroke;
          ctx.lineWidth = 1.4;
          ctx.setLineDash([5, 4]);
          ctx.stroke();
          ctx.restore();

          drawCandles(ctx, ds, xForIdx, yForVal, currentX, Math.max(3.2, plotW / ds.count * 0.56), theme);
          drawAll4MAs(ctx, ptsMap, currentX, w, h, theme, 1.04);
          drawMoving4Tips(ctx, ptsMap, currentX, theme, elapsed < T_END - 80);

          const badgeAlpha = p > 0.35 ? Math.min(1, (p - 0.35) / 0.25) : 0;
          drawCalloutBadge(ctx, '선 뒤엉킴 · 방향 미정', padL + plotW * 0.5, boxTop, 'above', COLORS.flat, w, h, theme, {
            fontSize: 12.8, height: 27, offset: 8, alpha: badgeAlpha
          });

          if (p > 0.85) {
            const endItems = MA_META.map((m) => ({ ...m, y: ptsMap[m.key][ds.count - 1].y }));
            drawOrderedRightBadges(ctx, endItems, padL + plotW, w - padR + 10, padT, padT + plotH, theme, (p - 0.85) / 0.15, true);
          }
        }];
      } else {
        // ---- 역배열 -> 선 모임 -> 정배열 출발 렌더러 ----
        const ds = DATASETS.p2Turn;
        const idxBear = 12;
        const idxCluster = 36;

        appState.activeRenderers = [(rawElapsed) => {
          const elapsed = rawElapsed % T_CYCLE;
          const theme = getCanvasTheme();
          const { ctx, w, h } = syncCanvasSize(canvas);
          fillChartBg(ctx, w, h, theme);

          const padL = 12, padR = 54, padT = 18, padB = 18;
          const plotW = w - padL - padR;
          const plotH = h - padT - padB;
          const minV = ds.minV - 6;
          const maxV = ds.maxV + 8;

          const xForIdx = (i) => padL + (i / (ds.count - 1)) * plotW;
          const yForVal = (v) => padT + ((maxV - v) / (maxV - minV)) * plotH;

          const ptsMap = {
            ma5: ds.ma5.map((v, i) => ({ x: xForIdx(i), y: yForVal(v) })),
            ma20: ds.ma20.map((v, i) => ({ x: xForIdx(i), y: yForVal(v) })),
            ma60: ds.ma60.map((v, i) => ({ x: xForIdx(i), y: yForVal(v) })),
            ma120: ds.ma120.map((v, i) => ({ x: xForIdx(i), y: yForVal(v) }))
          };

          const xBear = xForIdx(idxBear);
          const xCluster = xForIdx(idxCluster);

          let currentX;
          let autoStep = 1;
          if (elapsed < T1) {
            currentX = padL + (xBear - padL) * easeOutCubic(elapsed / T1);
            autoStep = 1;
          } else if (elapsed < T1_HOLD) {
            currentX = xBear;
            autoStep = 1;
          } else if (elapsed < T2) {
            currentX = xBear + (xCluster - xBear) * easeInOutQuad((elapsed - T1_HOLD) / (T2 - T1_HOLD));
            autoStep = 2;
          } else if (elapsed < T2_HOLD) {
            currentX = xCluster;
            autoStep = 2;
          } else {
            const p3 = easeInOutQuad(Math.min(1, (elapsed - T2_HOLD) / (T3 - T2_HOLD)));
            currentX = xCluster + (padL + plotW - xCluster) * p3;
            autoStep = 3;
          }

          if (!appState.isPaused && autoStep !== lastAutoStep) {
            lastAutoStep = autoStep;
            highlightStepGroup('.p2-step-btn', autoStep, p2Tint);
          }

          drawSoftGrid(ctx, padL, padR - 4, padT, plotH, w, theme, 3);

          // 2단계 응축 구간 원형 하이라이트
          if (elapsed >= T2 - 200) {
            const cAlpha = Math.min(1, (elapsed - (T2 - 200)) / 450);
            const cyCluster = (yForVal(ds.ma5[idxCluster]) + yForVal(ds.ma120[idxCluster])) / 2;
            ctx.save();
            ctx.globalAlpha = cAlpha;
            ctx.beginPath();
            ctx.arc(xCluster, cyCluster, 28, 0, Math.PI * 2);
            ctx.fillStyle = theme.boxFill;
            ctx.fill();
            ctx.strokeStyle = COLORS.flat;
            ctx.lineWidth = 1.8;
            ctx.setLineDash([4, 3]);
            ctx.stroke();
            ctx.restore();
          }

          drawCandles(ctx, ds, xForIdx, yForVal, currentX, Math.max(3.0, plotW / ds.count * 0.56), theme);
          drawAll4MAs(ctx, ptsMap, currentX, w, h, theme, 1.04);
          drawMoving4Tips(ctx, ptsMap, currentX, theme, elapsed < T3 - 80);

          // ① 역배열 표시
          if (elapsed >= T1) {
            const a1 = Math.min(1, (elapsed - T1) / 350);
            drawCalloutBadge(ctx, '① 역배열 하락', xBear + 12, yForVal(ds.ma120[idxBear]), 'above', COLORS.down, w - padR, h, theme, {
              fontSize: 11.8, height: 24, offset: 10, alpha: a1
            });
          }

          // ② 선 모임 · 에너지 응축 표시
          if (elapsed >= T2) {
            const a2 = Math.min(1, (elapsed - T2) / 380);
            const cyCluster = (yForVal(ds.ma5[idxCluster]) + yForVal(ds.ma120[idxCluster])) / 2;
            drawPulseMarker(ctx, xCluster, cyCluster, COLORS.flat, (elapsed - T2) / 1000, theme, 0.85);
            drawCalloutBadge(ctx, '② 선 모임 · 에너지 응축', xCluster, cyCluster + 24, 'below', theme.neutralBadgeBg, w - padR + 10, h, theme, {
              fontSize: 11.8, height: 24, offset: 10, alpha: a2
            });
          }

          // ③ 정배열 부채꼴 출발 표시 + 우측 4종 배지
          if (elapsed >= T2_HOLD + 650) {
            const a3 = Math.min(1, (elapsed - (T2_HOLD + 650)) / 500);
            const fanX = xForIdx(56);
            const fanY = yForVal(ds.ma5[56]);
            drawThickArrow(ctx, xCluster + 16, yForVal(ds.ma20[idxCluster]) - 10, fanX - 2, fanY - 8, COLORS.up, theme, a3, 4.2);
            drawCalloutBadge(ctx, '③ 정배열 출발!', fanX - 6, fanY, 'above', COLORS.up, w - padR + 8, h, theme, {
              fontSize: 12.2, height: 25, offset: 14, alpha: a3
            });

            const endItems = MA_META.map((m) => ({ ...m, y: getYAtX(ptsMap[m.key], currentX) }));
            drawOrderedRightBadges(ctx, endItems, currentX, w - padR + 10, padT, padT + plotH, theme, a3, true);
          }
        }];
      }
    }

    /* ------------------------- PAGE 3: 실전 응용 ① 정배열 눌림목 ------------------------- */
    function renderPage3() {
      const ds = DATASETS.p3Pullback;
      const pbIdx = DATASETS.p3PullbackIdx;

      const T1 = 1500, T1_HOLD = 2300;
      const T2 = 3800, T2_HOLD = 5000;
      const T3 = 6600, T_CYCLE = 9200;

      pageViewport.innerHTML = `
        <div class="page-enter">
          <div class="mb-3">
            <span class="tint-ok inline-block px-2.5 py-0.5 rounded-lg border text-[12.5px] font-extrabold mb-1">3단계 · 실전 응용 ①</span>
            <h2 class="text-main text-[20px] sm:text-[21px] font-extrabold leading-snug">정배열에서 '쉬어갈 때' 잡기 (눌림목)</h2>
            <p class="text-sub text-[16px] font-medium mt-1 leading-relaxed">
              꼭대기에서 쫓아가기보다 <strong class="text-ok-accent">초록선(20일)에서 버틸 때</strong>가 안정적이에요.
            </p>
          </div>

          <!-- 3단계 점프 버튼 -->
          <div class="grid grid-cols-3 gap-1.5 mb-3">
            <button type="button" data-step="1" class="p3-step-btn btn-secondary min-h-[46px] px-1.5 rounded-xl border text-[12.5px] sm:text-[13.5px] font-extrabold transition">
              ① 정배열 확인
            </button>
            <button type="button" data-step="2" class="p3-step-btn btn-secondary min-h-[46px] px-1.5 rounded-xl border text-[12.5px] sm:text-[13.5px] font-extrabold transition">
              ② 초록선 눌림목
            </button>
            <button type="button" data-step="3" class="p3-step-btn btn-secondary min-h-[46px] px-1.5 rounded-xl border text-[12.5px] sm:text-[13.5px] font-extrabold transition">
              ③ 다시 상승
            </button>
          </div>

          ${renderLegend4Html()}

          <div class="surface-chart theme-surface rounded-2xl border overflow-hidden">
            <div class="flex items-center justify-between px-3.5 py-2 border-b border-theme-soft">
              <span class="text-main text-[15px] font-extrabold">20·60·120일선이 받쳐주는 정배열</span>
              <span class="tint-ok px-2.5 py-0.5 rounded-full border text-[12.5px] font-extrabold">바닥 지지 ▲</span>
            </div>
            <div class="w-full h-[275px] sm:h-[290px]">
              <canvas id="canvas-p3" class="chart-canvas" aria-label="정배열 초록선 눌림목 지지 애니메이션 차트"></canvas>
            </div>
          </div>

          ${renderPlaybackBarHtml(false)}

          <div class="tint-ok theme-surface mt-3.5 p-3.5 rounded-2xl border text-[16px] leading-[1.6]">
            <p class="font-extrabold mb-1">💡 실전 팁</p>
            <p class="text-sub">정배열일 때는 아래에 깔린 <strong class="text-main">20일·60일선이 든든한 바닥 역할</strong>을 해요. 무리해서 꼭대기에서 쫓아가기보다 <strong class="text-ok-accent">초록선 근처에서 버틸 때</strong> 나누어 접근해요.</p>
          </div>
        </div>
      `;

      const p3Tint = (s) => (s === 2 ? 'tint-ok' : 'tint-up');
      pageViewport.querySelectorAll('.p3-step-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const step = parseInt(btn.dataset.step, 10);
          appState.p3Step = step;
          highlightStepGroup('.p3-step-btn', step, p3Tint);
          const jumpMap = { 1: T1 + 350, 2: T2 + 550, 3: T3 };
          pauseAt(jumpMap[step]);
        });
      });

      bindPlaybackBarEvents();
      highlightStepGroup('.p3-step-btn', appState.p3Step || 1, p3Tint);

      const canvas = $id('canvas-p3');
      let lastAutoStep = -1;

      appState.activeRenderers = [(rawElapsed) => {
        const elapsed = rawElapsed % T_CYCLE;
        const theme = getCanvasTheme();
        const { ctx, w, h } = syncCanvasSize(canvas);
        fillChartBg(ctx, w, h, theme);

        const padL = 12, padR = 54, padT = 18, padB = 18;
        const plotW = w - padL - padR;
        const plotH = h - padT - padB;
        const minV = ds.minV - 5;
        const maxV = ds.maxV + 8;

        const xForIdx = (i) => padL + (i / (ds.count - 1)) * plotW;
        const yForVal = (v) => padT + ((maxV - v) / (maxV - minV)) * plotH;

        const ptsMap = {
          ma5: ds.ma5.map((v, i) => ({ x: xForIdx(i), y: yForVal(v) })),
          ma20: ds.ma20.map((v, i) => ({ x: xForIdx(i), y: yForVal(v) })),
          ma60: ds.ma60.map((v, i) => ({ x: xForIdx(i), y: yForVal(v) })),
          ma120: ds.ma120.map((v, i) => ({ x: xForIdx(i), y: yForVal(v) }))
        };

        const xCheck = xForIdx(18);
        const xPb = xForIdx(pbIdx);
        const yPb = yForVal(ds.ma20[pbIdx]);

        let currentX;
        let autoStep = 1;
        if (elapsed < T1) {
          currentX = padL + (xCheck - padL) * easeOutCubic(elapsed / T1);
          autoStep = 1;
        } else if (elapsed < T1_HOLD) {
          currentX = xCheck;
          autoStep = 1;
        } else if (elapsed < T2) {
          currentX = xCheck + (xPb + 8 - xCheck) * easeInOutQuad((elapsed - T1_HOLD) / (T2 - T1_HOLD));
          autoStep = 2;
        } else if (elapsed < T2_HOLD) {
          currentX = xPb + 8;
          autoStep = 2;
        } else {
          const p3 = easeInOutQuad(Math.min(1, (elapsed - T2_HOLD) / (T3 - T2_HOLD)));
          currentX = (xPb + 8) + (padL + plotW - (xPb + 8)) * p3;
          autoStep = 3;
        }

        if (!appState.isPaused && autoStep !== lastAutoStep) {
          lastAutoStep = autoStep;
          highlightStepGroup('.p3-step-btn', autoStep, p3Tint);
        }

        drawSoftGrid(ctx, padL, padR - 4, padT, plotH, w, theme, 3);

        // 20일선과 120일선 사이를 은은한 계단식 받침 음영으로 채워 "겹겹이 받쳐주는 바닥" 강조
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, currentX, h);
        ctx.clip();
        ctx.beginPath();
        ctx.moveTo(ptsMap.ma20[0].x, ptsMap.ma20[0].y);
        for (let i = 1; i < ds.count; i++) ctx.lineTo(ptsMap.ma20[i].x, ptsMap.ma20[i].y);
        for (let i = ds.count - 1; i >= 0; i--) ctx.lineTo(ptsMap.ma120[i].x, ptsMap.ma120[i].y);
        ctx.closePath();
        ctx.fillStyle = theme.cushionFill;
        ctx.fill();
        ctx.restore();

        drawCandles(ctx, ds, xForIdx, yForVal, currentX, Math.max(3.2, plotW / ds.count * 0.58), theme, theme.dark ? 0.68 : 0.50);
        drawAll4MAs(ctx, ptsMap, currentX, w, h, theme, 1.04);
        drawMoving4Tips(ctx, ptsMap, currentX, theme, elapsed < T3 - 80);

        // ① 정배열 확인
        if (elapsed >= T1) {
          const a1 = Math.min(1, (elapsed - T1) / 350);
          drawCalloutBadge(ctx, '① 정배열 유지', xCheck, yForVal(ds.ma5[18]), 'above', COLORS.up, w - padR, h, theme, {
            fontSize: 11.8, height: 24, offset: 14, alpha: a1
          });
        }

        // ② 초록선 눌림목 지지! + 겹겹이 받쳐주는 바닥
        if (elapsed >= T2) {
          const a2 = Math.min(1, (elapsed - T2) / 400);
          drawPulseMarker(ctx, xPb, yPb, COLORS.up, (elapsed - T2) / 1000, theme, 1.0);
          drawCalloutBadge(ctx, '초록선 지지!', xPb, yPb - 10, 'above', COLORS.up, w - padR + 6, h, theme, {
            fontSize: 12.5, height: 26, offset: 16, alpha: a2
          });

          // 하단 20·60·120일선 사이 받침 설명 배지
          const floorY = (yForVal(ds.ma60[pbIdx]) + yForVal(ds.ma120[pbIdx])) / 2;
          drawCalloutBadge(ctx, '겹겹이 받쳐주는 바닥', xPb + 10, floorY + 12, 'below', '#059669', w - padR + 10, h, theme, {
            fontSize: 11.8, height: 24, offset: 8, noPointer: true, alpha: a2
          });
        }

        // ③ 다시 상승 화살표 + 우측 순서 배지
        if (elapsed >= T2_HOLD + 350) {
          const a3 = Math.min(1, (elapsed - (T2_HOLD + 350)) / 500);
          const upX = xForIdx(52);
          const upY = yForVal(ds.candles[52].high);
          drawThickArrow(ctx, xPb + 14, yPb - 12, upX - 6, upY + 6, COLORS.up, theme, a3, 4.3);
          drawCalloutBadge(ctx, '③ 다시 상승 ▲', upX - 8, upY, 'above', COLORS.up, w - padR + 8, h, theme, {
            fontSize: 12, height: 25, offset: 10, alpha: a3
          });

          const endItems = MA_META.map((m) => ({ ...m, y: getYAtX(ptsMap[m.key], currentX) }));
          drawOrderedRightBadges(ctx, endItems, currentX, w - padR + 10, padT, padT + plotH, theme, a3, true);
        }
      }];
    }

    /* ------------------------- PAGE 4: 실전 응용 ② 역배열 함정 (가짜 반등) ------------------------- */
    function renderPage4() {
      const ds = DATASETS.p4Rejection;
      const rjIdx = DATASETS.p4RejectIdx;

      const T1 = 1600, T1_HOLD = 2400;
      const T2 = 3600, T2_HOLD = 4800;
      const T3 = 6500, T_CYCLE = 9100;

      pageViewport.innerHTML = `
        <div class="page-enter">
          <div class="mb-3">
            <span class="tint-down inline-block px-2.5 py-0.5 rounded-lg border text-[12.5px] font-extrabold mb-1">4단계 · 실전 응용 ②</span>
            <h2 class="text-main text-[20px] sm:text-[21px] font-extrabold leading-snug">역배열에서 피해야 할 함정 (가짜 반등)</h2>
            <p class="text-sub text-[16px] font-medium mt-1 leading-relaxed">
              잠깐 반등해도 <strong class="text-down-accent">위에 깔린 선들이 천장처럼 막아</strong> 다시 꺾이기 쉬워요.
            </p>
          </div>

          <!-- 3단계 점프 버튼 -->
          <div class="grid grid-cols-3 gap-1.5 mb-3">
            <button type="button" data-step="1" class="p4-step-btn btn-secondary min-h-[46px] px-1.5 rounded-xl border text-[12.5px] sm:text-[13px] font-extrabold transition leading-tight">
              ① 잠깐 반등
            </button>
            <button type="button" data-step="2" class="p4-step-btn btn-secondary min-h-[46px] px-1.5 rounded-xl border text-[12.5px] sm:text-[13px] font-extrabold transition leading-tight">
              ② 천장 충돌
            </button>
            <button type="button" data-step="3" class="p4-step-btn btn-secondary min-h-[46px] px-1.5 rounded-xl border text-[12.5px] sm:text-[13px] font-extrabold transition leading-tight">
              ③ 다시 하락
            </button>
          </div>

          ${renderLegend4Html()}

          <div class="surface-chart theme-surface rounded-2xl border overflow-hidden">
            <div class="flex items-center justify-between px-3.5 py-2 border-b border-theme-soft">
              <span class="text-main text-[15px] font-extrabold">20·60·120일선이 가로막는 역배열</span>
              <span class="tint-down px-2.5 py-0.5 rounded-full border text-[12.5px] font-extrabold">천장 주의 ▼</span>
            </div>
            <div class="w-full h-[275px] sm:h-[290px]">
              <canvas id="canvas-p4" class="chart-canvas" aria-label="역배열 가짜 반등과 천장 충돌 애니메이션 차트"></canvas>
            </div>
          </div>

          ${renderPlaybackBarHtml(false)}

          <div class="tint-down theme-surface mt-3.5 p-3.5 rounded-2xl border text-[16px] leading-[1.6]">
            <p class="font-extrabold mb-1">⚠ 실전 주의</p>
            <p class="text-sub">역배열에서는 위에 있는 선들이 <strong class="text-main">무거운 천장처럼 앞을 막아요.</strong> 잠깐 올랐다고 성급히 들어가면 천장에 부딪혀 다시 떨어지기 쉬워요.</p>
          </div>
        </div>
      `;

      const p4Tint = (s) => (s === 1 ? 'tint-warn' : 'tint-down');
      pageViewport.querySelectorAll('.p4-step-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const step = parseInt(btn.dataset.step, 10);
          appState.p4Step = step;
          highlightStepGroup('.p4-step-btn', step, p4Tint);
          const jumpMap = { 1: T1 + 350, 2: T2 + 550, 3: T3 };
          pauseAt(jumpMap[step]);
        });
      });

      bindPlaybackBarEvents();
      highlightStepGroup('.p4-step-btn', appState.p4Step || 1, p4Tint);

      const canvas = $id('canvas-p4');
      let lastAutoStep = -1;

      appState.activeRenderers = [(rawElapsed) => {
        const elapsed = rawElapsed % T_CYCLE;
        const theme = getCanvasTheme();
        const { ctx, w, h } = syncCanvasSize(canvas);
        fillChartBg(ctx, w, h, theme);

        const padL = 12, padR = 54, padT = 18, padB = 18;
        const plotW = w - padL - padR;
        const plotH = h - padT - padB;
        const minV = ds.minV - 6;
        const maxV = ds.maxV + 6;

        const xForIdx = (i) => padL + (i / (ds.count - 1)) * plotW;
        const yForVal = (v) => padT + ((maxV - v) / (maxV - minV)) * plotH;

        const ptsMap = {
          ma5: ds.ma5.map((v, i) => ({ x: xForIdx(i), y: yForVal(v) })),
          ma20: ds.ma20.map((v, i) => ({ x: xForIdx(i), y: yForVal(v) })),
          ma60: ds.ma60.map((v, i) => ({ x: xForIdx(i), y: yForVal(v) })),
          ma120: ds.ma120.map((v, i) => ({ x: xForIdx(i), y: yForVal(v) }))
        };

        const xBounceStart = xForIdx(26);
        const xRj = xForIdx(rjIdx);
        const yRj = yForVal(ds.ma20[rjIdx]);

        let currentX;
        let autoStep = 1;
        if (elapsed < T1) {
          currentX = padL + (xBounceStart - padL) * easeOutCubic(elapsed / T1);
          autoStep = 1;
        } else if (elapsed < T1_HOLD) {
          currentX = xBounceStart;
          autoStep = 1;
        } else if (elapsed < T2) {
          currentX = xBounceStart + (xRj + 6 - xBounceStart) * easeInOutQuad((elapsed - T1_HOLD) / (T2 - T1_HOLD));
          autoStep = 2;
        } else if (elapsed < T2_HOLD) {
          currentX = xRj + 6;
          autoStep = 2;
        } else {
          const p3 = easeInOutQuad(Math.min(1, (elapsed - T2_HOLD) / (T3 - T2_HOLD)));
          currentX = (xRj + 6) + (padL + plotW - (xRj + 6)) * p3;
          autoStep = 3;
        }

        if (!appState.isPaused && autoStep !== lastAutoStep) {
          lastAutoStep = autoStep;
          highlightStepGroup('.p4-step-btn', autoStep, p4Tint);
        }

        drawSoftGrid(ctx, padL, padR - 4, padT, plotH, w, theme, 3);

        // 위에 늘어선 120일선~20일선 사이를 "겹겹이 막는 천장" 음영으로 강조
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, currentX, h);
        ctx.clip();
        ctx.beginPath();
        ctx.moveTo(ptsMap.ma120[0].x, ptsMap.ma120[0].y);
        for (let i = 1; i < ds.count; i++) ctx.lineTo(ptsMap.ma120[i].x, ptsMap.ma120[i].y);
        for (let i = ds.count - 1; i >= 0; i--) ctx.lineTo(ptsMap.ma20[i].x, ptsMap.ma20[i].y);
        ctx.closePath();
        ctx.fillStyle = theme.ceilingFill;
        ctx.fill();
        ctx.restore();

        drawCandles(ctx, ds, xForIdx, yForVal, currentX, Math.max(3.2, plotW / ds.count * 0.58), theme, theme.dark ? 0.68 : 0.52);
        drawAll4MAs(ctx, ptsMap, currentX, w, h, theme, 1.04);
        drawMoving4Tips(ctx, ptsMap, currentX, theme, elapsed < T3 - 80);

        // ① 잠깐 반등 ("싸 보인다?")
        if (elapsed >= T1) {
          const a1 = Math.min(1, (elapsed - T1) / 350);
          drawCalloutBadge(ctx, '① 잠깐 반등 (싸 보임)', xBounceStart - 16, yForVal(ds.candles[23].low), 'below', COLORS.ma5, w - padR, h, theme, {
            fontSize: 11.6, height: 24, offset: 12, alpha: a1
          });
        }

        // ② 20·60일선 천장 충돌! + 겹겹이 막는 천장
        if (elapsed >= T2) {
          const a2 = Math.min(1, (elapsed - T2) / 400);
          drawPulseMarker(ctx, xRj, yRj, COLORS.down, (elapsed - T2) / 1000, theme, 1.0);
          drawCalloutBadge(ctx, '천장에 막힘!', xRj + 4, yRj + 12, 'below', COLORS.down, w - padR + 6, h, theme, {
            fontSize: 12.5, height: 26, offset: 16, alpha: a2
          });

          const ceilY = (yForVal(ds.ma120[rjIdx]) + yForVal(ds.ma60[rjIdx])) / 2;
          drawCalloutBadge(ctx, '겹겹이 막는 천장', xRj + 14, ceilY - 8, 'above', COLORS.down, w - padR + 10, h, theme, {
            fontSize: 11.8, height: 24, offset: 8, noPointer: true, alpha: a2
          });
        }

        // ③ 다시 하락 화살표 + 우측 순서 배지
        if (elapsed >= T2_HOLD + 350) {
          const a3 = Math.min(1, (elapsed - (T2_HOLD + 350)) / 500);
          const dnX = xForIdx(52);
          const dnY = yForVal(ds.candles[52].low);
          drawThickArrow(ctx, xRj + 12, yRj + 10, dnX - 6, dnY - 12, COLORS.down, theme, a3, 4.3);
          drawCalloutBadge(ctx, '③ 다시 하락 ▼', dnX - 6, dnY, 'below', COLORS.down, w - padR + 8, h, theme, {
            fontSize: 12, height: 25, offset: 10, alpha: a3
          });

          const endItems = MA_META.map((m) => ({ ...m, y: getYAtX(ptsMap[m.key], currentX) }));
          drawOrderedRightBadges(ctx, endItems, currentX, w - padR + 10, padT, padT + plotH, theme, a3, true);
        }
      }];
    }

    /* ------------------------- PAGE 5: 주의할 점 (과열·숨 고르기) ------------------------- */
    function renderPage5() {
      const mode = appState.p5Mode; // 'compare' | 'healthy' | 'overheat'
      const isCompare = mode === 'compare';

      pageViewport.innerHTML = `
        <div class="page-enter">
          <div class="mb-3">
            <span class="tint-warn inline-block px-2.5 py-0.5 rounded-lg border text-[12.5px] font-extrabold mb-1">5단계 · 주의할 점</span>
            <h2 class="text-main text-[20px] sm:text-[21px] font-extrabold leading-snug">선이 너무 벌어지면 숨 고르기 (과열 주의)</h2>
            <p class="text-sub text-[16px] font-medium mt-1 leading-relaxed">
              정배열이라도 선 사이 간격이 갑자기 너무 벌어지면 <strong class="text-warn-accent">되돌아오려는 힘</strong>이 커져요.
            </p>
          </div>

          <!-- 3개 모드 전환 탭 -->
          <div class="surface-muted theme-surface grid grid-cols-3 p-1 rounded-2xl gap-1 mb-3">
            <button type="button" data-p5-mode="compare" class="p5-tab min-h-[44px] px-1 rounded-xl text-[13.5px] sm:text-[14.5px] font-extrabold transition ${mode === 'compare' ? 'tab-pill-active text-main' : 'text-sub'}">위아래 비교</button>
            <button type="button" data-p5-mode="healthy" class="p5-tab min-h-[44px] px-1 rounded-xl text-[13.5px] sm:text-[14.5px] font-extrabold transition ${mode === 'healthy' ? 'tab-pill-active text-ok-accent' : 'text-sub'}">안정적 정배열</button>
            <button type="button" data-p5-mode="overheat" class="p5-tab min-h-[44px] px-1 rounded-xl text-[13.5px] sm:text-[14.5px] font-extrabold transition ${mode === 'overheat' ? 'tab-pill-active text-up-accent' : 'text-sub'}">과열된 정배열</button>
          </div>

          ${renderLegend4Html()}

          <div class="${isCompare ? 'space-y-2.5' : ''}">
            ${(isCompare || mode === 'healthy') ? `
              <div class="surface-chart theme-surface rounded-2xl border overflow-hidden">
                <div class="flex items-center justify-between px-3.5 py-2 border-b border-theme-soft">
                  <span class="text-main text-[15px] font-extrabold">✓ 안정적 정배열</span>
                  <span class="tint-ok px-2.5 py-0.5 rounded-full border text-[12.5px] font-extrabold">간격 적당 · 안정</span>
                </div>
                <div class="w-full ${isCompare ? 'h-[178px]' : 'h-[268px]'}">
                  <canvas id="canvas-p5-healthy" class="chart-canvas" aria-label="간격이 고른 안정적 정배열 차트"></canvas>
                </div>
              </div>
            ` : ''}

            ${(isCompare || mode === 'overheat') ? `
              <div class="surface-chart theme-surface rounded-2xl border overflow-hidden">
                <div class="flex items-center justify-between px-3.5 py-2 border-b border-theme-soft">
                  <span class="text-main text-[15px] font-extrabold">⚠ 과열된 정배열</span>
                  <span class="tint-up px-2.5 py-0.5 rounded-full border text-[12.5px] font-extrabold">숨 고르기 주의</span>
                </div>
                <div class="w-full ${isCompare ? 'h-[192px]' : 'h-[275px]'}">
                  <canvas id="canvas-p5-overheat" class="chart-canvas" aria-label="간격이 너무 벌어져 숨 고르기가 나오는 과열 정배열 차트"></canvas>
                </div>
              </div>
            ` : ''}
          </div>

          ${renderPlaybackBarHtml(false)}

          <div class="tint-warn theme-surface mt-3.5 p-3.5 rounded-2xl border text-[16px] leading-[1.6]">
            정배열이라도 주가와 선 사이 간격이 갑자기 너무 벌어지면 <strong class="text-main">고무줄처럼 다시 돌아오려 해요.</strong> 이럴 땐 잠시 기다리는 여유가 필요해요.
          </div>
        </div>
      `;

      pageViewport.querySelectorAll('.p5-tab').forEach((btn) => {
        btn.addEventListener('click', () => {
          appState.p5Mode = btn.dataset.p5Mode;
          mountCurrentPage();
        });
      });

      bindPlaybackBarEvents();

      const T_PEAK = 2600;
      const T_HOLD = 3800;
      const T_END = 5300;
      const T_CYCLE = 7900;

      const makeP5Renderer = (canvasId, dataset, isOverheat) => {
        const canvas = $id(canvasId);
        if (!canvas) return null;
        const focusIdx = isOverheat ? 40 : 40;

        return (rawElapsed) => {
          const elapsed = rawElapsed % T_CYCLE;
          const theme = getCanvasTheme();
          const { ctx, w, h } = syncCanvasSize(canvas);
          fillChartBg(ctx, w, h, theme);

          const padL = 12, padR = 50, padT = 18, padB = 16;
          const plotW = w - padL - padR;
          const plotH = h - padT - padB;
          const minV = dataset.minV - 5;
          const maxV = dataset.maxV + 8;

          const xForIdx = (i) => padL + (i / (dataset.count - 1)) * plotW;
          const yForVal = (v) => padT + ((maxV - v) / (maxV - minV)) * plotH;

          const ptsMap = {
            ma5: dataset.ma5.map((v, i) => ({ x: xForIdx(i), y: yForVal(v) })),
            ma20: dataset.ma20.map((v, i) => ({ x: xForIdx(i), y: yForVal(v) })),
            ma60: dataset.ma60.map((v, i) => ({ x: xForIdx(i), y: yForVal(v) })),
            ma120: dataset.ma120.map((v, i) => ({ x: xForIdx(i), y: yForVal(v) }))
          };

          const focusX = xForIdx(focusIdx);
          let currentX;
          let showBracket = false;
          let bracketAlpha = 0;
          let snapProgress = 0;

          if (elapsed < T_PEAK) {
            currentX = padL + (focusX - padL) * easeOutCubic(elapsed / T_PEAK);
          } else if (elapsed < T_HOLD) {
            currentX = focusX;
            showBracket = true;
            bracketAlpha = Math.min(1, (elapsed - T_PEAK) / 420);
          } else {
            showBracket = true;
            bracketAlpha = 1;
            snapProgress = easeInOutQuad(Math.min(1, (elapsed - T_HOLD) / (T_END - T_HOLD)));
            currentX = focusX + (padL + plotW - focusX) * snapProgress;
          }

          drawSoftGrid(ctx, padL, padR - 4, padT, plotH, w, theme, isCompare ? 2 : 3);

          // 간격 강조 음영 박스
          if (showBracket) {
            const yTop = yForVal(dataset.ma5[focusIdx]);
            const yBot = yForVal(isOverheat ? dataset.ma20[focusIdx] : dataset.ma60[focusIdx]);
            ctx.save();
            ctx.globalAlpha = bracketAlpha;
            ctx.fillStyle = isOverheat ? theme.gapShadeWarn : theme.gapShadeOk;
            drawRoundRect(ctx, focusX - 18, Math.min(yTop, yBot), 36, Math.abs(yBot - yTop), 8);
            ctx.fill();
            ctx.restore();
          }

          drawCandles(ctx, dataset, xForIdx, yForVal, currentX, Math.max(3.2, plotW / dataset.count * 0.56), theme);
          drawAll4MAs(ctx, ptsMap, currentX, w, h, theme, isCompare ? 0.94 : 1.08);
          drawMoving4Tips(ctx, ptsMap, currentX, theme, elapsed < T_END - 80);

          if (showBracket) {
            const y5 = yForVal(dataset.ma5[focusIdx]);
            const yRef = yForVal(isOverheat ? dataset.ma20[focusIdx] : dataset.ma60[focusIdx]);
            const col = isOverheat ? COLORS.up : COLORS.ma20;

            drawVerticalBracket(ctx, focusX, y5, yRef, col, bracketAlpha);

            if (!isOverheat) {
              drawCalloutBadge(ctx, '간격 적당 · 안정', focusX - 16, y5, 'above', '#059669', w - padR + 8, h, theme, {
                fontSize: isCompare ? 11.8 : 12.8, height: isCompare ? 24 : 26, offset: 12, alpha: bracketAlpha
              });
            } else {
              drawCalloutBadge(ctx, '너무 벌어짐! 숨 고르기 주의', focusX - 38, y5, 'above', COLORS.up, w - padR + 10, h, theme, {
                fontSize: isCompare ? 11.6 : 12.6, height: isCompare ? 24 : 26, offset: 10, alpha: bracketAlpha
              });

              // 고무줄 되돌림(단기 조정) 화살표
              if (snapProgress > 0.25) {
                const aSnap = Math.min(1, (snapProgress - 0.25) / 0.45);
                const snapX = xForIdx(52);
                const snapY = yForVal(dataset.candles[52].close);
                drawThickArrow(ctx, focusX + 8, y5 + 4, snapX - 2, snapY - 4, COLORS.down, theme, aSnap, 3.8);
                drawCalloutBadge(ctx, '고무줄 되돌림', snapX - 2, snapY + 8, 'below', COLORS.down, w - padR + 12, h, theme, {
                  fontSize: 11.4, height: 23, offset: 10, alpha: aSnap
                });
              }
            }
          }

          if (snapProgress > 0.8) {
            const endItems = MA_META.map((m) => ({ ...m, y: ptsMap[m.key][dataset.count - 1].y }));
            drawOrderedRightBadges(ctx, endItems, padL + plotW, w - padR + 8, padT, padT + plotH, theme, (snapProgress - 0.8) / 0.2, true);
          }
        };
      };

      appState.activeRenderers = [];
      if (isCompare || mode === 'healthy') {
        const rH = makeP5Renderer('canvas-p5-healthy', DATASETS.p5Healthy, false);
        if (rH) appState.activeRenderers.push(rH);
      }
      if (isCompare || mode === 'overheat') {
        const rO = makeP5Renderer('canvas-p5-overheat', DATASETS.p5Overheat, true);
        if (rO) appState.activeRenderers.push(rO);
      }
    }

    /* ------------------------- PAGE 6: 실전 확인 (미니 퀴즈 2문제 & 3줄 정리) ------------------------- */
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
                    class="btn-secondary min-h-[34px] px-3 rounded-lg border text-[13px] font-extrabold active:scale-95 transition"
                  >
                    다시 풀기
                  </button>
                ` : ''}
              </div>
            </div>
            <h2 class="text-main text-[20px] sm:text-[21px] font-extrabold leading-snug">미니 퀴즈 2문제 &amp; 핵심 3줄 정리</h2>
          </div>

          ${renderLegend4Html()}

          <!-- ==================== 퀴즈 1 ==================== -->
          <article class="surface-chart theme-surface rounded-2xl border p-3.5 sm:p-4">
            <p class="text-main text-[16px] sm:text-[16.5px] font-extrabold leading-snug mb-2.5">
              <span class="text-down-accent">Q1.</span> 이 차트는 어떤 상태이고, 어떻게 보는 게 안전할까요?
            </p>

            <!-- 테마 실시간 동기화 SVG 1: 역배열(120->60->20->5)에서 주가가 잠깐 올라 20일 초록선 바로 아래 닿음 -->
            <div class="mb-3">
              <svg viewBox="0 0 340 132" class="w-full h-auto rounded-xl border border-theme" style="background-color: var(--bg-chart);" role="img" aria-label="역배열에서 주가가 잠깐 올라 20일 초록선 바로 아래에 닿은 예시 차트">
                <!-- 은은한 격자선 -->
                <line x1="12" y1="34" x2="294" y2="34" stroke="var(--border-main)" stroke-dasharray="3 4" stroke-width="1"/>
                <line x1="12" y1="68" x2="294" y2="68" stroke="var(--border-main)" stroke-dasharray="3 4" stroke-width="1"/>
                <line x1="12" y1="102" x2="294" y2="102" stroke="var(--border-main)" stroke-dasharray="3 4" stroke-width="1"/>

                <!-- 역배열 4개 이동평균선 (위에서부터 120 -> 60 -> 20 -> 5) -->
                <path d="M 16 18 Q 140 28, 290 42" fill="none" stroke="#64748B" stroke-width="3.2" stroke-linecap="round"/>
                <path d="M 16 34 Q 140 48, 290 62" fill="none" stroke="#8B5CF6" stroke-width="3.2" stroke-linecap="round"/>
                <path d="M 16 54 Q 140 72, 290 84" fill="none" stroke="#10B981" stroke-width="3.5" stroke-linecap="round"/>
                <path d="M 16 74 Q 115 96, 185 112 Q 225 104, 252 94" fill="none" stroke="#F59E0B" stroke-width="3.5" stroke-linecap="round"/>

                <!-- 하락 파란 봉들 -->
                <rect x="34" y="72" width="7" height="12" rx="1.2" fill="#1E88E5" fill-opacity="0.72"/>
                <rect x="64" y="80" width="7" height="13" rx="1.2" fill="#1E88E5" fill-opacity="0.72"/>
                <rect x="96" y="89" width="7" height="14" rx="1.2" fill="#1E88E5" fill-opacity="0.72"/>
                <rect x="130" y="98" width="7" height="13" rx="1.2" fill="#1E88E5" fill-opacity="0.72"/>
                <rect x="164" y="106" width="7" height="12" rx="1.2" fill="#1E88E5" fill-opacity="0.72"/>

                <!-- 잠깐 반등 빨간 봉들 -> 20일 초록선 바로 아래 도달 -->
                <rect x="196" y="103" width="7" height="10" rx="1.2" fill="#E53935"/>
                <rect x="218" y="95" width="7" height="11" rx="1.2" fill="#E53935"/>
                <line x1="244" y1="81" x2="244" y2="100" stroke="#E53935" stroke-width="1.6"/>
                <rect x="240" y="86" width="8" height="11" rx="1.4" fill="#E53935"/>

                <!-- 닿은 지점 강조 원 -->
                <circle cx="244" cy="83" r="11" fill="#1E88E5" fill-opacity="0.18" stroke="#1E88E5" stroke-width="2" stroke-dasharray="3 2"/>

                <!-- 우측 4종 순서 배지 (120 -> 60 -> 20 -> 5) -->
                <rect x="298" y="33" width="32" height="17" rx="8.5" fill="#64748B"/>
                <text x="314" y="45" text-anchor="middle" fill="#FFFFFF" font-size="10.5" font-weight="800">120</text>
                <rect x="298" y="54" width="32" height="17" rx="8.5" fill="#8B5CF6"/>
                <text x="314" y="66" text-anchor="middle" fill="#FFFFFF" font-size="10.5" font-weight="800">60</text>
                <rect x="298" y="75" width="32" height="17" rx="8.5" fill="#10B981"/>
                <text x="314" y="87" text-anchor="middle" fill="#FFFFFF" font-size="10.5" font-weight="800">20</text>
                <rect x="298" y="96" width="32" height="17" rx="8.5" fill="#F59E0B"/>
                <text x="314" y="108" text-anchor="middle" fill="#FFFFFF" font-size="10.5" font-weight="800">5</text>
              </svg>
            </div>

            <div class="space-y-2">
              ${[
                { id: 'A', text: '정배열이라 바로 크게 사도 안전하다' },
                { id: 'B', text: '역배열이라 위 선들이 천장이 될 수 있어 조심한다' },
                { id: 'C', text: '선이 뒤엉킨 혼조라서 무조건 급등한다' }
              ].map((opt) => {
                let cls = 'btn-secondary';
                if (q1Ans === opt.id) {
                  cls = opt.id === 'B' ? 'tint-ok' : 'tint-up';
                } else if (q1Ans && opt.id === 'B') {
                  cls = 'btn-secondary border-[#10B981]';
                }
                return `
                  <button
                    type="button"
                    data-quiz="q1"
                    data-choice="${opt.id}"
                    class="quiz-choice theme-surface w-full text-left min-h-[48px] px-3.5 py-2.5 rounded-xl border-2 text-[15px] font-bold transition active:scale-[0.99] ${cls}"
                  >
                    <span class="font-extrabold mr-1.5">${opt.id === 'A' ? '①' : opt.id === 'B' ? '②' : '③'}</span>${opt.text}
                  </button>
                `;
              }).join('')}
            </div>

            ${q1Ans ? `
              <div class="mt-3 p-3.5 rounded-xl border text-[15px] leading-relaxed ${q1Ans === 'B' ? 'tint-ok' : 'tint-up'}">
                ${q1Ans === 'B'
                  ? '<strong>정답이에요! 👏</strong> <span class="text-sub">위에서부터 <strong class="text-main">120→60→20→5</strong> 순서인 역배열이에요. 잠깐 올라도 바로 위 초록선(20일)과 보라선(60일)이 천장처럼 가로막아 다시 밀리기 쉬우니 조심해야 해요.</span>'
                  : '<strong>아쉬워요, 정답은 ②번이에요!</strong> <span class="text-sub">오른쪽 선 순서를 보면 위에서부터 <strong class="text-main">120→60→20→5</strong>인 역배열이에요. 위에 깔린 선들이 무거운 천장 역할을 하니 성급한 매수는 위험해요.</span>'}
              </div>
            ` : ''}
          </article>

          <!-- ==================== 퀴즈 2 ==================== -->
          <article class="surface-chart theme-surface rounded-2xl border p-3.5 sm:p-4">
            <p class="text-main text-[16px] sm:text-[16.5px] font-extrabold leading-snug mb-2.5">
              <span class="text-up-accent">Q2.</span> 정배열에서 비교적 안정적으로 진입을 고민해 볼 만한 자리는?
            </p>

            <!-- 테마 실시간 동기화 SVG 2: ③(왼쪽 혼조) -> 정배열 진입 -> ①(5일선 위 과열 꼭대기) -> ②(20일 초록선 지지 눌림목) -->
            <div class="mb-3">
              <svg viewBox="0 0 340 138" class="w-full h-auto rounded-xl border border-theme" style="background-color: var(--bg-chart);" role="img" aria-label="정배열에서 1번 과열 꼭대기, 2번 초록선 지지 자리, 3번 선 뒤엉킴 자리를 비교하는 예시 차트">
                <line x1="12" y1="36" x2="300" y2="36" stroke="var(--border-main)" stroke-dasharray="3 4" stroke-width="1"/>
                <line x1="12" y1="72" x2="300" y2="72" stroke="var(--border-main)" stroke-dasharray="3 4" stroke-width="1"/>
                <line x1="12" y1="108" x2="300" y2="108" stroke="var(--border-main)" stroke-dasharray="3 4" stroke-width="1"/>

                <!-- 왼쪽 혼조 구역 음영 (③) -->
                <rect x="14" y="84" width="76" height="36" rx="8" fill="#94A3B8" fill-opacity="0.14" stroke="#94A3B8" stroke-opacity="0.55" stroke-dasharray="3 3" stroke-width="1.2"/>

                <!-- 4개 이동평균선 (왼쪽 꼬임 -> 오른쪽 5->20->60->120 정배열) -->
                <path d="M 16 102 Q 65 104, 110 102 Q 200 96, 300 84" fill="none" stroke="#64748B" stroke-width="3" stroke-linecap="round"/>
                <path d="M 16 107 Q 65 96, 112 96 Q 200 84, 300 66" fill="none" stroke="#8B5CF6" stroke-width="3" stroke-linecap="round"/>
                <path d="M 16 97 Q 58 109, 108 90 Q 192 66, 300 44" fill="none" stroke="#10B981" stroke-width="3.5" stroke-linecap="round"/>
                <path d="M 16 104 Q 44 90, 74 106 Q 112 84, 168 42 Q 206 38, 232 54 Q 268 38, 300 22" fill="none" stroke="#F59E0B" stroke-width="3.5" stroke-linecap="round"/>

                <!-- ① 과열 급등 꼭대기 캔들 (5일선 위로도 너무 멀리 치솟음) -->
                <line x1="168" y1="12" x2="168" y2="34" stroke="#E53935" stroke-width="1.6"/>
                <rect x="164" y="16" width="8" height="15" rx="1.4" fill="#E53935"/>
                <line x1="168" y1="31" x2="168" y2="66" stroke="#E53935" stroke-width="1.5" stroke-dasharray="3 2"/>

                <!-- ② 초록선(20일) 위에서 버티는 건강한 눌림목 캔들 -->
                <line x1="234" y1="45" x2="234" y2="59" stroke="#E53935" stroke-width="1.6"/>
                <rect x="230" y="48" width="8" height="9" rx="1.4" fill="#E53935"/>
                <circle cx="234" cy="56" r="10" fill="#10B981" fill-opacity="0.22" stroke="#10B981" stroke-width="2"/>

                <!-- 번호 마커 ①, ②, ③ -->
                <circle cx="168" cy="20" r="11" fill="#E53935" stroke="var(--bg-chart)" stroke-width="2"/>
                <text x="168" y="24.5" text-anchor="middle" fill="#FFFFFF" font-size="12" font-weight="900">1</text>

                <circle cx="234" cy="74" r="11" fill="#10B981" stroke="var(--bg-chart)" stroke-width="2"/>
                <text x="234" y="78.5" text-anchor="middle" fill="#FFFFFF" font-size="12" font-weight="900">2</text>

                <circle cx="52" cy="74" r="11" fill="#6B7280" stroke="var(--bg-chart)" stroke-width="2"/>
                <text x="52" y="78.5" text-anchor="middle" fill="#FFFFFF" font-size="12" font-weight="900">3</text>

                <!-- 우측 정배열 미니 숫자 -->
                <text x="316" y="25" text-anchor="middle" fill="#F59E0B" font-size="11" font-weight="800">5</text>
                <text x="316" y="47" text-anchor="middle" fill="#10B981" font-size="11" font-weight="800">20</text>
                <text x="316" y="69" text-anchor="middle" fill="#8B5CF6" font-size="11" font-weight="800">60</text>
                <text x="316" y="88" text-anchor="middle" fill="#64748B" font-size="11" font-weight="800">120</text>
              </svg>
            </div>

            <div class="space-y-2">
              ${[
                { id: '1', text: '①번 — 5일선 위로도 너무 멀리 급등한 꼭대기 자리' },
                { id: '2', text: '②번 — 잠시 쉬어가며 20일 초록선 위에서 버티는 자리' },
                { id: '3', text: '③번 — 선들이 다 꼬여 방향이 없는 혼조 자리' }
              ].map((opt) => {
                let cls = 'btn-secondary';
                if (q2Ans === opt.id) {
                  cls = opt.id === '2' ? 'tint-ok' : 'tint-up';
                } else if (q2Ans && opt.id === '2') {
                  cls = 'btn-secondary border-[#10B981]';
                }
                return `
                  <button
                    type="button"
                    data-quiz="q2"
                    data-choice="${opt.id}"
                    class="quiz-choice theme-surface w-full text-left min-h-[48px] px-3.5 py-2.5 rounded-xl border-2 text-[15px] font-bold transition active:scale-[0.99] ${cls}"
                  >
                    ${opt.text}
                  </button>
                `;
              }).join('')}
            </div>

            ${q2Ans ? `
              <div class="mt-3 p-3.5 rounded-xl border text-[15px] leading-relaxed ${q2Ans === '2' ? 'tint-ok' : 'tint-up'}">
                ${q2Ans === '2'
                  ? '<strong>정확해요! 👏</strong> <span class="text-sub">①번은 과열되어 되돌림 위험이 크고, ③번은 방향이 없어요. 정배열 안에서 <strong class="text-main">②번처럼 초록선(20일)이 바닥을 받쳐줄 때</strong> 나누어 접근하는 게 가장 마음 편해요.</span>'
                  : '<strong>아쉬워요, 정답은 ②번이에요!</strong> <span class="text-sub">①번은 선과 너무 멀어져 숨 고르기 위험이 크고, ③번은 방향이 안 정해졌어요. <strong class="text-main">②번(초록선 눌림목 지지)</strong>이 가장 안정적인 자리예요.</span>'}
              </div>
            ` : ''}
          </article>

          <!-- ==================== 실전 핵심 3줄 정리 카드 ==================== -->
          <section class="checkcard-box theme-surface rounded-2xl border p-4 shadow-sm">
            <h3 class="text-[17px] font-extrabold flex items-center gap-2 mb-3 text-white">
              <span class="inline-flex items-center justify-center w-6 h-6 rounded-full bg-[#F59E0B] text-[#0F172A] text-[13px] font-black">✓</span>
              <span>실전 핵심 3줄 정리</span>
            </h3>
            <ol class="space-y-2.5 text-[15px] sm:text-[15.5px] leading-relaxed">
              <li class="flex items-start gap-2.5">
                <span class="inline-flex items-center justify-center w-5 h-5 rounded-full text-white text-[12px] font-extrabold shrink-0 mt-0.5" style="background-color: var(--checkcard-num-bg);">1</span>
                <span><strong class="text-white">순서 먼저 보기:</strong> 위에서부터 <span class="text-[#FCA5A5] font-bold">5→20→60→120</span>이면 오름 흐름, 거꾸로면 <span class="text-[#93C5FD] font-bold">내림 흐름</span>.</span>
              </li>
              <li class="flex items-start gap-2.5">
                <span class="inline-flex items-center justify-center w-5 h-5 rounded-full text-white text-[12px] font-extrabold shrink-0 mt-0.5" style="background-color: var(--checkcard-num-bg);">2</span>
                <span><strong class="text-white">역배열 반등 주의:</strong> 위에 깔린 선들이 천장이 되어 다시 밀리기 쉬워요.</span>
              </li>
              <li class="flex items-start gap-2.5">
                <span class="inline-flex items-center justify-center w-5 h-5 rounded-full text-white text-[12px] font-extrabold shrink-0 mt-0.5" style="background-color: var(--checkcard-num-bg);">3</span>
                <span><strong class="text-white">벌어지면 기다리기:</strong> 정배열이라도 간격이 너무 벌어졌다면 <span class="text-[#6EE7B7] font-bold">초록선(20일)</span> 근처 숨 고르기를 기다려요.</span>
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
          showToast('퀴즈를 처음부터 다시 풀 수 있어요');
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
            class="nav-pill theme-surface shrink-0 min-h-[40px] px-3.5 py-1.5 rounded-full text-[13.5px] font-extrabold transition ${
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
        console.error('페이지 렌더링 오류:', err);
      }
    }

    function goToPage(pageNum) {
      const clamped = Math.max(1, Math.min(6, pageNum));
      if (clamped === appState.currentPage) return;
      appState.currentPage = clamped;
      appState.p1Step = 0;
      appState.p2Step = 0;
      appState.p3Step = 0;
      appState.p4Step = 0;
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

    // 모바일 좌우 스와이프 제스처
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

    // 창 크기 변경 시 정지 상태에서도 DPR 재계산 및 캔버스 즉시 재렌더링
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
