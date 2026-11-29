/* eslint-disable */
// 원본: 제미나이가 만든 「이동평균선 ③ 둘을 함께 보는 법」 6단계 가이드(HTML)를 앱 팝업 안에서 돌도록 옮긴 것.
// 그림·문구는 원본 그대로. 바꾼 점: root 안에서만 DOM 을 찾고, 자체 밝게/어둡게 버튼 대신 앱의
// <html class="dark"> 를 따르며(바뀌면 그림도 다시 그림), 닫으면 애니메이션·이벤트를 모두 정리한다.

/**
 * @param {HTMLElement} root
 * @param {{ onClose: () => void }} opts
 * @returns {() => void} 정리 함수
 */
export function mountMaComboGuide(root, { onClose }) {
  root.innerHTML = `<div class="popup-shell" id="app-modal" role="dialog" aria-labelledby="modal-main-title">
    <!-- 알림 토스트 배너 -->
    <div id="toast-banner" class="toast-banner" aria-live="polite">안내</div>

    <!-- ================================================================
         1. 상단 헤더 & 6단계 알약 탭
         ================================================================ -->
    <header class="popup-header">
      <div class="header-top">
        <div class="header-title-wrap">
          <h1 class="modal-title" id="modal-main-title">이동평균선 ③ 둘을 함께 보는 법</h1>
          <p class="modal-subtitle">배열은 큰 흐름, 크로스는 타이밍</p>
        </div>

        <div class="header-actions">
          <button type="button" id="btn-close-modal" class="btn-close" aria-label="닫기" title="닫기">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round">
              <path d="M18 6L6 18M6 6l12 12" />
            </svg>
          </button>
        </div>
      </div>

      <nav class="step-nav-wrap" aria-label="6단계 학습 탭">
        <div class="step-nav-list" id="pill-nav"></div>
      </nav>
    </header>

    <!-- ================================================================
         2. 본문 동적 뷰포트 (좌우 터치 스와이프 지원)
         ================================================================ -->
    <section class="page-viewport" id="page-viewport"></section>

    <!-- ================================================================
         3. 하단 고정 네비게이션 (이전 / 현재 페이지 / 다음)
         ================================================================ -->
    <footer class="popup-footer">
      <div class="footer-nav-row">
        <button type="button" id="btn-prev" class="nav-btn prev">
          <span>◀ 이전</span>
        </button>
        <div class="footer-page-indicator" id="footer-page-counter" aria-live="polite">1 / 6</div>
        <button type="button" id="btn-next" class="nav-btn next">
          <span id="btn-next-label">다음 ▶</span>
        </button>
      </div>
      <p class="footer-hint">화면을 좌우로 밀거나 키보드 화살표(← →)로도 넘길 수 있어요</p>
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
     * 1. 한국 주식 앱 고정 색상 상수 (절대 변경 금지)
     *    - 상승·양봉·골든크로스 ▲: #E53935 (빨강)
     *    - 하락·음봉·데드크로스 ▼: #1E88E5 (파랑)
     *    - 보합·중립: #6B7280 (회색)
     *    - 이동평균선 4종: 5일(#F59E0B), 20일(#10B981), 60일(#8B5CF6), 120일(#64748B)
     * ============================================================================
     */
    const COLORS = {
      up: '#E53935',
      down: '#1E88E5',
      gray: '#6B7280',
      ma5: '#F59E0B',
      ma20: '#10B981',
      ma60: '#8B5CF6',
      ma120: '#64748B'
    };

    const MA_META = [
      { key: 'ma5',   label: '5',   color: COLORS.ma5 },
      { key: 'ma20',  label: '20',  color: COLORS.ma20 },
      { key: 'ma60',  label: '60',  color: COLORS.ma60 },
      { key: 'ma120', label: '120', color: COLORS.ma120 }
    ];

    const PAGES_META = [
      { id: 1, hash: 'why',    pill: '1. 왜 함께 보나' },
      { id: 2, hash: 'order',  pill: '2. 보는 순서' },
      { id: 3, hash: 'matrix', pill: '3. 네 가지 조합' },
      { id: 4, hash: 'tricky', pill: '4. 헷갈리는 두 가지' },
      { id: 5, hash: 'turn',   pill: '5. 진짜 흐름 전환' },
      { id: 6, hash: 'quiz',   pill: '6. 실전 퀴즈' }
    ];

    // 브리프 표와 100% 일치하는 네 가지 조합 정의
    const COMBO_INFO = {
      bullGolden: {
        key: 'bullGolden',
        title: '정배열 + 골든크로스',
        shortTitle: '정배열+골든',
        verdict: '가장 힘 있는 신호',
        desc: '오르는 흐름에 올라타는 순간이에요. 넷 중 가장 믿을 만해요.',
        tintClass: 'tint-up',
        accent: COLORS.up
      },
      bearGolden: {
        key: 'bearGolden',
        title: '역배열 + 골든크로스',
        shortTitle: '역배열+골든',
        verdict: '잠깐 반등일 수 있어요',
        desc: '위에 있는 60·120일선이 천장처럼 눌러요. 그 선들을 넘는지 지켜봐요.',
        tintClass: 'tint-warn',
        accent: COLORS.ma5
      },
      bullDead: {
        key: 'bullDead',
        title: '정배열 + 데드크로스',
        shortTitle: '정배열+데드',
        verdict: '잠시 쉬어가는 중일 수 있어요',
        desc: '20·60일선 근처에서 버티면 다시 오르기도 해요(눌림목). 거기가 깨지면 조심해요.',
        tintClass: 'tint-ok',
        accent: COLORS.ma20
      },
      bearDead: {
        key: 'bearDead',
        title: '역배열 + 데드크로스',
        shortTitle: '역배열+데드',
        verdict: '내리는 힘이 강해요',
        desc: '흐름과 신호가 모두 아래쪽이에요. 서두르지 말고 피하는 게 좋아요.',
        tintClass: 'tint-down',
        accent: COLORS.down
      }
    };

    function isDarkMode() {
      return document.documentElement.classList.contains('dark');
    }

    /**
     * 현재 라이트/다크 테마에 맞는 Canvas 팔레트 반환
     * - 120일선(#64748B)은 다크모드에서도 또렷하게 보이도록 전용 외곽 보강색 제공
     */
    function getCanvasTheme() {
      const dark = isDarkMode();
      return {
        dark,
        bg: dark ? '#0F172A' : '#F8FAFC',
        grid: dark ? 'rgba(148, 163, 184, 0.15)' : '#E2E8F0',
        divider: dark ? '#26344B' : '#CBD5E1',
        textMain: dark ? '#F8FAFC' : '#0F172A',
        textMuted: dark ? '#94A3B8' : '#64748B',
        dotStroke: dark ? '#0F172A' : '#F8FAFC',
        scanLine: dark ? 'rgba(248, 250, 252, 0.55)' : 'rgba(15, 23, 42, 0.36)',
        badgeShadow: dark ? 'rgba(0, 0, 0, 0.54)' : 'rgba(15, 23, 42, 0.16)',

        // 은은한 배경 캔들 투명도 (4개 이동평균선이 주인공으로 보이도록 낮게 유지)
        candleActiveAlpha: dark ? 0.34 : 0.24,
        candleFutureAlpha: dark ? 0.08 : 0.06,

        // 120일선 다크모드 외곽 대비
        ma120Halo: dark ? 'rgba(203, 213, 225, 0.34)' : 'transparent',
        ma120Glow: dark ? 'rgba(148, 163, 184, 0.72)' : 'transparent',
        ma120BadgeBorder: dark ? '#94A3B8' : 'rgba(255,255,255,0.4)',

        // 60·120일선 바닥/천장 음영 띠
        floorZoneFill: dark ? 'rgba(229, 57, 53, 0.13)' : 'rgba(229, 57, 53, 0.08)',
        floorZoneGreen: dark ? 'rgba(16, 185, 129, 0.14)' : 'rgba(16, 185, 129, 0.09)',
        ceilingZoneFill: dark ? 'rgba(30, 136, 229, 0.15)' : 'rgba(30, 136, 229, 0.09)',
        neutralBadge: dark ? '#334155' : '#475569'
      };
    }

    /**
     * ============================================================================
     * 2. 수학적 곡선 보간 · 실제 교점 계산 · SMA(5/20/60/120) 생성기
     *    - 모든 골든크로스 ▲ / 데드크로스 ▼는 두 선 배열(ma5, ma20)에서
     *      실제 선형 교차점을 수학적으로 계산한 (index, value) 위에 정확히 그림
     *    - 실제 종목명·가격 숫자·날짜는 화면 어디에도 출력하지 않음
     * ============================================================================
     */

    // 키프레임 기반 부드러운 시계열 생성 (코사인 보간으로 꺾임 없이 매끈하게)
    function sampleSmoothCurve(count, keyframes) {
      const arr = new Array(count);
      for (let i = 0; i < count; i++) {
        const u = i / (count - 1);
        let val = keyframes[keyframes.length - 1].v;
        for (let k = 0; k < keyframes.length - 1; k++) {
          const a = keyframes[k];
          const b = keyframes[k + 1];
          if (u >= a.t && u <= b.t) {
            const local = (u - a.t) / Math.max(1e-6, b.t - a.t);
            const smooth = (1 - Math.cos(local * Math.PI)) / 2;
            val = a.v + (b.v - a.v) * smooth;
            break;
          }
        }
        arr[i] = val;
      }
      return arr;
    }

    // 두 선 배열(lineA, lineB)의 실제 교차 지점 모두 찾기 (선형 보간)
    function findLineCrosses(lineA, lineB) {
      const crosses = [];
      for (let i = 0; i < lineA.length - 1; i++) {
        const dA = lineA[i] - lineB[i];
        const dB = lineA[i + 1] - lineB[i + 1];
        if ((dA <= 0 && dB > 0) || (dA >= 0 && dB < 0)) {
          const denom = dB - dA;
          if (Math.abs(denom) > 1e-6) {
            const frac = (0 - dA) / denom;
            const cIdx = i + frac;
            const cVal = lineA[i] + frac * (lineA[i + 1] - lineA[i]);
            crosses.push({
              index: cIdx,
              value: cVal,
              type: dB > dA ? 'golden' : 'dead'
            });
          }
        }
      }
      return crosses;
    }

    // 5일선 움직임에 조화롭게 맞춘 은은한 배경 캔들 생성
    function buildCandlesAroundMa5(ma5, seed = 1) {
      const count = ma5.length;
      const candles = [];
      const uPat = [1.4, 0.9, 1.8, 1.1, 1.5, 1.0, 1.7, 1.2];
      const lPat = [1.0, 1.6, 0.9, 1.4, 1.1, 1.7, 1.2, 0.95];

      for (let i = 0; i < count; i++) {
        const prev = i === 0 ? ma5[0] : ma5[i - 1];
        const cur = ma5[i];
        const slope = cur - prev;
        // 캔들은 5일선보다 약간 앞서 반응하는 자연스러운 형태
        const wave = Math.sin(i * 0.9 + seed) * 1.1;
        const close = cur + slope * 1.35 + wave;
        let open = prev + slope * 0.35 - wave * 0.4;
        if (Math.abs(close - open) < 0.9) {
          open = close + (slope >= 0 ? -1.1 : 1.1);
        }
        const high = Math.max(open, close) + uPat[(i + seed) % uPat.length];
        const low = Math.min(open, close) - lPat[(i + seed * 2) % lPat.length];
        candles.push({
          index: i,
          open,
          close,
          high,
          low,
          isUp: close >= open
        });
      }
      return candles;
    }

    function finalizeCurveDataset(ma5, ma20, ma60, ma120, seed = 1) {
      const count = ma5.length;
      const candles = buildCandlesAroundMa5(ma5, seed);
      const crosses = findLineCrosses(ma5, ma20);

      let minV = Infinity;
      let maxV = -Infinity;
      for (let i = 0; i < count; i++) {
        minV = Math.min(minV, candles[i].low, ma5[i], ma20[i], ma60[i], ma120[i]);
        maxV = Math.max(maxV, candles[i].high, ma5[i], ma20[i], ma60[i], ma120[i]);
      }

      return { count, candles, ma5, ma20, ma60, ma120, crosses, minV, maxV };
    }

    // 5페이지 추세 전환용: 실제 220봉 합성 종가에서 진짜 SMA(5, 20, 60, 120) 계산
    function buildRealSma4Dataset(allCloses, visibleCount, seed = 1) {
      const total = allCloses.length;
      const calcSma = (period) => {
        const out = new Array(total).fill(null);
        let sum = 0;
        for (let i = 0; i < total; i++) {
          sum += allCloses[i];
          if (i >= period) sum -= allCloses[i - period];
          if (i >= period - 1) out[i] = sum / period;
        }
        return out;
      };

      const s5 = calcSma(5);
      const s20 = calcSma(20);
      const s60 = calcSma(60);
      const s120 = calcSma(120);

      const start = total - visibleCount;
      const ma5 = s5.slice(start);
      const ma20 = s20.slice(start);
      const ma60 = s60.slice(start);
      const ma120 = s120.slice(start);
      const candles = [];
      const uPat = [1.2, 0.8, 1.5, 0.9, 1.3, 0.85];
      const lPat = [0.9, 1.4, 0.85, 1.2, 1.0, 1.3];

      let minV = Infinity;
      let maxV = -Infinity;

      for (let i = 0; i < visibleCount; i++) {
        const g = start + i;
        const prev = allCloses[g - 1];
        const close = allCloses[g];
        const diff = close - prev;
        let open = prev + (diff >= 0 ? -0.25 : 0.25);
        if (Math.abs(close - open) < 0.6) open = close + (diff >= 0 ? -0.75 : 0.75);
        const high = Math.max(open, close) + uPat[(i + seed) % uPat.length];
        const low = Math.min(open, close) - lPat[(i + seed * 2) % lPat.length];
        candles.push({ index: i, open, close, high, low, isUp: close >= open });
        minV = Math.min(minV, low, ma5[i], ma20[i], ma60[i], ma120[i]);
        maxV = Math.max(maxV, high, ma5[i], ma20[i], ma60[i], ma120[i]);
      }

      const crosses = findLineCrosses(ma5, ma20);
      const cross60 = findLineCrosses(ma5, ma60);
      const cross120 = findLineCrosses(ma5, ma120);

      return { count: visibleCount, candles, ma5, ma20, ma60, ma120, crosses, cross60, cross120, minV, maxV };
    }

    /**
     * 모든 페이지의 정밀 검증 데이터셋 사전 생성
     */
    const DATASETS = (() => {
      const N = 64;

      // ----------------------------------------------------------------------
      // 1) 정배열 + 골든크로스 (bullGolden)
      //    - 아래에서 60일(보라) > 120일(회청)이 우상향 받침
      //    - 초반에 5일선이 20일선 바로 아래로 살짝 쉬었다가 60일선 위에서 위로 돌파 ▲ -> 힘차게 상승!
      // ----------------------------------------------------------------------
      const bg120 = sampleSmoothCurve(N, [{ t: 0, v: 18 }, { t: 0.5, v: 26 }, { t: 1, v: 36 }]);
      const bg60  = sampleSmoothCurve(N, [{ t: 0, v: 31 }, { t: 0.5, v: 40 }, { t: 1, v: 51 }]);
      const bg20  = sampleSmoothCurve(N, [{ t: 0, v: 49 }, { t: 0.35, v: 52 }, { t: 0.65, v: 63 }, { t: 1, v: 75 }]);
      const bg5   = sampleSmoothCurve(N, [
        { t: 0.00, v: 46 },
        { t: 0.24, v: 45 }, // 60일선 위에서 잠시 숨 고르기
        { t: 0.42, v: 57 }, // 20일선(≈53.5)을 아래→위로 확실히 돌파 ▲!
        { t: 0.72, v: 76 },
        { t: 1.00, v: 90 }
      ]);
      const bullGolden = finalizeCurveDataset(bg5, bg20, bg60, bg120, 1);

      // ----------------------------------------------------------------------
      // 2) 역배열 + 데드크로스 (bearDead) — bullGolden의 완벽한 거울 대칭 (108 - v)
      //    - 위에서 120일(회청) > 60일(보라)이 우하향으로 누름
      //    - 5일선이 20일선을 위→아래로 뚫으며 ▼ -> 흐름과 신호가 모두 아래쪽으로 강하게 하락!
      // ----------------------------------------------------------------------
      const bearDead = finalizeCurveDataset(
        bg5.map((v) => 108 - v),
        bg20.map((v) => 108 - v),
        bg60.map((v) => 108 - v),
        bg120.map((v) => 108 - v),
        2
      );

      // ----------------------------------------------------------------------
      // 3) 역배열 + 골든크로스 (bearGolden)
      //    - 위에서 120일(회청) > 60일(보라)이 우하향 천장
      //    - 아래에서 5일선이 20일선을 위로 돌파(▲)하지만,
      //      올라가다 보라색 60일선 바로 밑에서 딱 막혀 다시 꺾여 하락!
      // ----------------------------------------------------------------------
      const erg120 = sampleSmoothCurve(N, [{ t: 0, v: 88 }, { t: 0.5, v: 80 }, { t: 1, v: 70 }]);
      const erg60  = sampleSmoothCurve(N, [{ t: 0, v: 74 }, { t: 0.5, v: 65 }, { t: 1, v: 54 }]);
      const erg20  = sampleSmoothCurve(N, [
        { t: 0.00, v: 54 },
        { t: 0.34, v: 43 },
        { t: 0.58, v: 46 },
        { t: 0.78, v: 41 },
        { t: 1.00, v: 30 }
      ]);
      const erg5   = sampleSmoothCurve(N, [
        { t: 0.00, v: 44 },
        { t: 0.22, v: 31 },
        { t: 0.42, v: 47 }, // 20일선(≈43.8) 아래→위로 돌파 ▲!
        { t: 0.56, v: 58.5 }, // 보라색 60일선(≈63.5) 바로 밑에서 딱 막힘!
        { t: 0.74, v: 38 }, // 힘 빠져 다시 꺾임
        { t: 1.00, v: 18 }  // 원래 내림 흐름으로 복귀
      ]);
      const bearGolden = finalizeCurveDataset(erg5, erg20, erg60, erg120, 3);
      // 60일선 바로 밑에서 막히는 정점 인덱스 계산
      let bgHitIdx = 35;
      let bgMinDist = Infinity;
      for (let i = 28; i <= 42; i++) {
        const d = erg60[i] - erg5[i];
        if (d > 0 && d < bgMinDist) {
          bgMinDist = d;
          bgHitIdx = i;
        }
      }
      bearGolden.ceilingHitIdx = bgHitIdx;

      // ----------------------------------------------------------------------
      // 4) 정배열 + 데드크로스 (bullDead) — bearGolden의 완벽한 거울 대칭 (108 - v)
      //    - 아래에서 60일(보라) > 120일(회청)이 우상향 바닥
      //    - 위에서 5일선이 20일선을 아래로 뚫지만(▼),
      //      내려가다 보라색 60일선 바로 위에서 딱 버티고 다시 고개를 들어 상승!
      // ----------------------------------------------------------------------
      const bullDead = finalizeCurveDataset(
        erg5.map((v) => 108 - v),
        erg20.map((v) => 108 - v),
        erg60.map((v) => 108 - v),
        erg120.map((v) => 108 - v),
        4
      );
      bullDead.floorHoldIdx = bgHitIdx;

      // ----------------------------------------------------------------------
      // 5) 추세 전환 4단계: 역배열 -> 정배열 완성 (실제 SMA 5/20/60/120 계산!)
      //    총 230봉 생성 -> 마지막 86봉 표시 (global 144 ~ 229)
      //    - 초반(visible 0..10): 확실한 역배열 (120 > 60 > 20 > 5)
      //    - ① 골든크로스 ▲ (5가 20 위로 돌파)
      //    - ② 60일선 돌파 (5가 60 위로 돌파)
      //    - ③ 120일선 돌파 (5가 120 위로 돌파)
      //    - ④ 정배열 완성 (끝 구간 5 > 20 > 60 > 120 가지런히 상승!)
      // ----------------------------------------------------------------------
      const turnUpCloses = [];
      const totalLen = 232;
      const turnKeyframes = [
        { i: 0,   v: 95 },
        { i: 65,  v: 82 },
        { i: 115, v: 54 },
        { i: 146, v: 26 }, // visible 0 부근: 역배열 바닥
        { i: 155, v: 22 }, // 최저 바닥
        { i: 165, v: 36 }, // ① 골든크로스 ▲
        { i: 176, v: 53 }, // ② 60일선 돌파
        { i: 190, v: 70 }, // ③ 120일선 돌파
        { i: 210, v: 85 },
        { i: 231, v: 98 }  // ④ 완벽한 5 > 20 > 60 > 120 정배열 완성!
      ];
      for (let i = 0; i < totalLen; i++) {
        let val = turnKeyframes[turnKeyframes.length - 1].v;
        for (let k = 0; k < turnKeyframes.length - 1; k++) {
          const a = turnKeyframes[k];
          const b = turnKeyframes[k + 1];
          if (i >= a.i && i <= b.i) {
            const t = (i - a.i) / Math.max(1, b.i - a.i);
            val = a.v + (b.v - a.v) * t;
            break;
          }
        }
        val += Math.sin(i * 0.42) * 0.85;
        turnUpCloses.push(val);
      }
      const turnUp = buildRealSma4Dataset(turnUpCloses, 86, 5);

      // 6) 추세 전환 보조: 정배열 -> 역배열 굳어짐 (turnUp의 거울 대칭)
      const turnDownCloses = turnUpCloses.map((v) => 120 - v);
      const turnDown = buildRealSma4Dataset(turnDownCloses, 86, 6);

      return { bullGolden, bearDead, bearGolden, bullDead, turnUp, turnDown };
    })();

    /**
     * ============================================================================
     * 3. Canvas 드로잉 공용 유틸리티 (DPR 레티나 · 정확한 교점 ▲/▼ · 클램핑 말풍선)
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

    function syncCanvasSize(canvas) {
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      const rect = canvas.getBoundingClientRect();
      const cssW = Math.max(130, Math.round(rect.width));
      const cssH = Math.max(110, Math.round(rect.height));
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

    function drawSoftGrid(ctx, padL, rightX, padT, plotH, theme, rows = 3) {
      ctx.save();
      ctx.strokeStyle = theme.grid;
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 4]);
      for (let i = 1; i <= rows; i++) {
        const y = padT + (plotH * i) / (rows + 1);
        ctx.beginPath();
        ctx.moveTo(padL, y);
        ctx.lineTo(rightX, y);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 60일·120일선 사이의 반투명 바닥/천장 띠 음영
    function drawLongBandZone(ctx, ma60Pts, ma120Pts, clipX, h, fillColor, alpha = 1) {
      if (alpha <= 0.02) return;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.rect(0, 0, Math.max(0, clipX), h);
      ctx.clip();

      ctx.beginPath();
      ctx.moveTo(ma60Pts[0].x, ma60Pts[0].y);
      for (let i = 1; i < ma60Pts.length; i++) ctx.lineTo(ma60Pts[i].x, ma60Pts[i].y);
      for (let i = ma120Pts.length - 1; i >= 0; i--) ctx.lineTo(ma120Pts[i].x, ma120Pts[i].y);
      ctx.closePath();
      ctx.fillStyle = fillColor;
      ctx.fill();
      ctx.restore();
    }

    // 은은한 배경 캔들 (선들이 주인공이 되도록 낮은 투명도 유지)
    function drawSubtleCandles(ctx, dataset, xForIdx, yForVal, currentX, candleW, theme) {
      ctx.save();
      for (let i = 0; i < dataset.count; i++) {
        const c = dataset.candles[i];
        const x = xForIdx(i);
        const yH = yForVal(c.high);
        const yL = yForVal(c.low);
        const yO = yForVal(c.open);
        const yC = yForVal(c.close);
        const top = Math.min(yO, yC);
        const bodyH = Math.max(2, Math.abs(yC - yO));
        const col = c.isUp ? COLORS.up : COLORS.down;

        ctx.globalAlpha = x <= currentX + 2 ? theme.candleActiveAlpha : theme.candleFutureAlpha;
        ctx.strokeStyle = col;
        ctx.fillStyle = col;
        ctx.lineWidth = 1.1;

        ctx.beginPath();
        ctx.moveTo(x, yH);
        ctx.lineTo(x, yL);
        ctx.stroke();

        drawRoundRect(ctx, x - candleW / 2, top, candleW, bodyH, 1.2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 정밀 폴리라인(고밀도 64~86포인트이므로 매끈하면서도 선형 교점과 0.1px 이내 완벽 일치)
    function strokePolyline(ctx, pts, color, lineWidth, clipX, h, theme, isMa120 = false) {
      if (pts.length < 2) return;
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, Math.max(0, clipX), h);
      ctx.clip();

      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) {
        ctx.lineTo(pts[i].x, pts[i].y);
      }
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      if (theme.dark && isMa120) {
        ctx.strokeStyle = theme.ma120Halo;
        ctx.lineWidth = lineWidth + 2.2;
        ctx.stroke();
      }

      ctx.strokeStyle = color;
      ctx.lineWidth = lineWidth;
      if (theme.dark) {
        ctx.shadowColor = isMa120 ? theme.ma120Glow : color;
        ctx.shadowBlur = isMa120 ? 7 : 5;
      }
      ctx.stroke();
      ctx.restore();
    }

    function drawAll4MAs(ctx, ptsMap, currentX, h, theme, scale = 1) {
      strokePolyline(ctx, ptsMap.ma120, COLORS.ma120, 2.8 * scale, currentX + 1, h, theme, true);
      strokePolyline(ctx, ptsMap.ma60,  COLORS.ma60,  2.9 * scale, currentX + 1, h, theme, false);
      strokePolyline(ctx, ptsMap.ma20,  COLORS.ma20,  3.2 * scale, currentX + 1, h, theme, false);
      strokePolyline(ctx, ptsMap.ma5,   COLORS.ma5,   3.5 * scale, currentX + 1, h, theme, false);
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

    function drawMovingTips(ctx, ptsMap, currentX, theme, visible = true, compact = false) {
      if (!visible) return;
      const rScale = compact ? 0.78 : 1;
      ctx.save();
      [
        { pts: ptsMap.ma120, c: COLORS.ma120, r: 3.4 * rScale },
        { pts: ptsMap.ma60,  c: COLORS.ma60,  r: 3.4 * rScale },
        { pts: ptsMap.ma20,  c: COLORS.ma20,  r: 3.7 * rScale },
        { pts: ptsMap.ma5,   c: COLORS.ma5,   r: 4.1 * rScale }
      ].forEach((item) => {
        const y = getYAtX(item.pts, currentX);
        ctx.beginPath();
        ctx.arc(currentX, y, item.r, 0, Math.PI * 2);
        ctx.fillStyle = item.c;
        ctx.strokeStyle = theme.dotStroke;
        ctx.lineWidth = 1.6;
        ctx.fill();
        ctx.stroke();
      });
      ctx.restore();
    }

    /**
     * 정확한 교점 (cx, cy) 위에 골든크로스 ▲(빨강) / 데드크로스 ▼(파랑) + 파동 링 그리기
     */
    function drawCrossTriangleMarker(ctx, cx, cy, type, pulseSec, theme, scale = 1, alpha = 1) {
      if (alpha <= 0.02) return;
      const isGolden = type === 'golden';
      const color = isGolden ? COLORS.up : COLORS.down;

      ctx.save();
      ctx.globalAlpha = alpha;

      // 동심원 파동 링 2겹
      for (let k = 0; k < 2; k++) {
        const phase = ((pulseSec + k * 0.5) % 1.35) / 1.35;
        const r = (7 + phase * 16) * scale;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.strokeStyle = color;
        ctx.globalAlpha = alpha * (1 - phase) * (theme.dark ? 0.85 : 0.72);
        ctx.lineWidth = 2.2 * scale;
        ctx.stroke();
      }

      // 중심 배경 원
      ctx.globalAlpha = alpha * (theme.dark ? 0.28 : 0.18);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(cx, cy, 11.5 * scale, 0, Math.PI * 2);
      ctx.fill();

      // 정확한 교점 중심 삼각형 ▲ 또는 ▼
      ctx.globalAlpha = alpha;
      const triR = 7.4 * scale;
      ctx.beginPath();
      if (isGolden) {
        ctx.moveTo(cx, cy - triR);
        ctx.lineTo(cx + triR * 0.92, cy + triR * 0.72);
        ctx.lineTo(cx - triR * 0.92, cy + triR * 0.72);
      } else {
        ctx.moveTo(cx, cy + triR);
        ctx.lineTo(cx + triR * 0.92, cy - triR * 0.72);
        ctx.lineTo(cx - triR * 0.92, cy - triR * 0.72);
      }
      ctx.closePath();

      ctx.fillStyle = color;
      ctx.strokeStyle = theme.dotStroke;
      ctx.lineWidth = 2.1 * scale;
      ctx.lineJoin = 'round';
      if (theme.dark) {
        ctx.shadowColor = color;
        ctx.shadowBlur = 9;
      }
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // 일반 강조 펄스 도트 (60일선 막힘/버팀, 60/120일선 돌파 표시용)
    function drawPulseDot(ctx, cx, cy, color, pulseSec, theme, scale = 1, alpha = 1) {
      if (alpha <= 0.02) return;
      ctx.save();
      for (let k = 0; k < 2; k++) {
        const phase = ((pulseSec + k * 0.5) % 1.35) / 1.35;
        const r = (6 + phase * 14) * scale;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.strokeStyle = color;
        ctx.globalAlpha = alpha * (1 - phase) * (theme.dark ? 0.85 : 0.72);
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      ctx.globalAlpha = alpha;
      ctx.fillStyle = color;
      ctx.strokeStyle = theme.dotStroke;
      ctx.lineWidth = 2.1;
      ctx.beginPath();
      ctx.arc(cx, cy, 5.2 * scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // 굵은 방향 화살표
    function drawThickArrow(ctx, x1, y1, x2, y2, color, theme, progress = 1, width = 3.8) {
      if (progress <= 0.02) return;
      const curX = x1 + (x2 - x1) * progress;
      const curY = y1 + (y2 - y1) * progress;
      const angle = Math.atan2(y2 - y1, x2 - x1);
      const headLen = 10;

      ctx.save();
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = width;
      ctx.lineCap = 'round';
      if (theme.dark) {
        ctx.shadowColor = color;
        ctx.shadowBlur = 7;
      }
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(curX, curY);
      ctx.stroke();

      if (progress > 0.62) {
        ctx.globalAlpha = Math.min(1, (progress - 0.62) / 0.25);
        ctx.beginPath();
        ctx.moveTo(curX, curY);
        ctx.lineTo(curX - headLen * Math.cos(angle - 0.52), curY - headLen * Math.sin(angle - 0.52));
        ctx.lineTo(curX - headLen * Math.cos(angle + 0.52), curY - headLen * Math.sin(angle + 0.52));
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    // 경계 클램핑 말풍선 배지 (모바일에서도 절대 잘리지 않음)
    function drawCalloutBadge(ctx, text, anchorX, anchorY, direction, bgColor, canvasW, canvasH, theme, options = {}) {
      const fontSize = options.fontSize || 12;
      const padX = options.padX || 10;
      const badgeH = options.height || 25;
      const offset = options.offset !== undefined ? options.offset : 15;
      const textColor = options.textColor || '#FFFFFF';
      const borderColor = options.borderColor || (theme.dark ? 'rgba(255,255,255,0.16)' : null);
      const alpha = options.alpha !== undefined ? options.alpha : 1;
      if (alpha <= 0.02) return;

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = `800 ${fontSize}px 'Pretendard', 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif`;
      const textW = ctx.measureText(text).width;
      const badgeW = Math.min(canvasW - 10, textW + padX * 2);

      let bx = anchorX - badgeW / 2;
      bx = Math.max(5, Math.min(canvasW - badgeW - 5, bx));

      let by;
      if (direction === 'above') {
        by = Math.max(5, anchorY - offset - badgeH);
      } else if (direction === 'below') {
        by = Math.min(canvasH - badgeH - 5, anchorY + offset);
      } else {
        by = Math.max(5, Math.min(canvasH - badgeH - 5, anchorY - badgeH / 2));
      }

      if (!options.noPointer && (direction === 'above' || direction === 'below')) {
        const tipX = Math.max(bx + 10, Math.min(bx + badgeW - 10, anchorX));
        ctx.fillStyle = bgColor;
        ctx.beginPath();
        if (direction === 'above') {
          const baseY = by + badgeH - 1;
          ctx.moveTo(tipX - 5, baseY);
          ctx.lineTo(tipX + 5, baseY);
          ctx.lineTo(tipX, Math.min(anchorY - 4, baseY + 7));
        } else {
          const baseY = by + 1;
          ctx.moveTo(tipX - 5, baseY);
          ctx.lineTo(tipX + 5, baseY);
          ctx.lineTo(tipX, Math.max(anchorY + 4, baseY - 7));
        }
        ctx.closePath();
        ctx.fill();
      }

      ctx.shadowColor = theme.badgeShadow;
      ctx.shadowBlur = 9;
      ctx.shadowOffsetY = 2;
      drawRoundRect(ctx, bx, by, badgeW, badgeH, badgeH / 2);
      ctx.fillStyle = bgColor;
      ctx.fill();

      ctx.shadowColor = 'transparent';
      if (borderColor) {
        ctx.strokeStyle = borderColor;
        ctx.lineWidth = options.borderColor ? 1.5 : 1;
        ctx.stroke();
      }

      ctx.fillStyle = textColor;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, bx + badgeW / 2, by + badgeH / 2 + 0.5, badgeW - 8);
      ctx.restore();
    }

    // 우측 세로 정렬 4종 순서 배지 (5 / 20 / 60 / 120 — 겹침 방지 완화 포함)
    function drawOrderedRightBadges(ctx, items, anchorX, badgeX, minY, maxY, theme, alpha = 1, compact = false) {
      if (alpha <= 0.02) return;
      const badgeH = compact ? 17 : 20;
      const badgeW = compact ? 30 : 35;
      const minGap = badgeH + 3;

      const sorted = items.map((it) => ({ ...it, drawY: it.y })).sort((a, b) => a.drawY - b.drawY);

      for (let iter = 0; iter < 6; iter++) {
        for (let i = 1; i < sorted.length; i++) {
          const diff = sorted[i].drawY - sorted[i - 1].drawY;
          if (diff < minGap) {
            const push = (minGap - diff) / 2;
            sorted[i - 1].drawY -= push;
            sorted[i].drawY += push;
          }
        }
        if (sorted[0].drawY < minY + badgeH / 2) sorted[0].drawY = minY + badgeH / 2;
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
        ctx.strokeStyle = it.color;
        ctx.globalAlpha = alpha * 0.52;
        ctx.lineWidth = 1.1;
        ctx.setLineDash([2, 2]);
        ctx.beginPath();
        ctx.moveTo(anchorX + 2, it.y);
        ctx.lineTo(badgeX - 2, it.drawY);
        ctx.stroke();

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
        ctx.font = `800 ${compact ? 10 : 11.2}px 'Pretendard', 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(it.label, badgeX + badgeW / 2, it.drawY + 0.5);
      });
      ctx.restore();
    }

    /**
     * ============================================================================
     * 4. 전역 상태 · 딥링크 파서 · 단일 rAF 루프 · ResizeObserver · 다크모드
     * ============================================================================
     */
    const appState = {
      currentPage: 1,
      isPaused: false,
      freezeKeyActive: false,
      animStartTime: 0,
      pausedElapsed: 0,
      rafId: null,
      activeRenderers: [],
      resizeObserver: null,

      // 페이지별 세부 탭 및 단계 상태
      p1Tab: 'compare',   // 'compare' | 'bull' | 'bear'
      p2Tab: 'same',      // 'same' | 'diff'
      p2Step: 0,
      p3Tab: 'matrix',    // 'matrix' | 'bullGolden' | 'bearGolden' | 'bullDead' | 'bearDead'
      p4Tab: 'bearGolden',// 'bearGolden' | 'bullDead' | 'both'
      p4Step: 0,
      p5Tab: 'up',        // 'up' | 'down'
      p5Step: 0,
      quizAnswers: { q1: null, q2: null, q3: null }
    };

    const pageViewport = $id('page-viewport');
    const pillNav = $id('pill-nav');
    const footerPageCounter = $id('footer-page-counter');
    const btnPrev = $id('btn-prev');
    const btnNext = $id('btn-next');
    const btnNextLabel = $id('btn-next-label');
    const btnCloseModal = $id('btn-close-modal');
    const toastBanner = $id('toast-banner');

    let toastTimer = null;
    function showToast(msg) {
      toastBanner.textContent = msg;
      toastBanner.classList.add('show');
      if (toastTimer) clearTimeout(toastTimer);
      toastTimer = setTimeout(() => {
        toastBanner.classList.remove('show');
      }, 2100);
    }

    // URL 쿼리/해시 파싱 (?page=1..6&tab=... / #why, #order, #matrix, #tricky, #turn, #quiz)
    function applyDeepLinkFromUrl() {
      try {
        const params = new URLSearchParams(window.location.search);
        const hashRaw = (window.location.hash || '').replace(/^#/, '').toLowerCase();
        const hashMap = { why: 1, order: 2, matrix: 3, tricky: 4, turn: 5, quiz: 6 };

        let targetPage = null;
        if (params.has('page')) {
          const p = parseInt(params.get('page'), 10);
          if (!isNaN(p) && p >= 1 && p <= 6) targetPage = p;
        }
        if (targetPage === null && hashRaw && hashMap[hashRaw]) {
          targetPage = hashMap[hashRaw];
        }
        if (targetPage !== null) appState.currentPage = targetPage;

        const tabParam = params.get('tab');
        if (tabParam) {
          if (appState.currentPage === 1 && ['compare', 'bull', 'bear'].includes(tabParam)) appState.p1Tab = tabParam;
          else if (appState.currentPage === 2 && ['same', 'diff'].includes(tabParam)) appState.p2Tab = tabParam;
          else if (appState.currentPage === 3 && ['matrix', 'bullGolden', 'bearGolden', 'bullDead', 'bearDead'].includes(tabParam)) appState.p3Tab = tabParam;
          else if (appState.currentPage === 4 && ['bearGolden', 'bullDead', 'both'].includes(tabParam)) appState.p4Tab = tabParam;
          else if (appState.currentPage === 5 && ['up', 'down'].includes(tabParam)) appState.p5Tab = tabParam;
        }
      } catch (e) {
        // 무시
      }
    }

    /* ---------------------- 다크모드: 앱의 <html class="dark"> 를 그대로 따른다 ---------------------- */
    function renderCurrentFrameImmediately() {
      if (appState.activeRenderers.length === 0) return;
      const t = appState.isPaused ? appState.pausedElapsed : (performance.now() - appState.animStartTime);
      for (let i = 0; i < appState.activeRenderers.length; i++) {
        appState.activeRenderers[i](t);
      }
    }

    function rerenderForTheme() {
      if (appState.activeRenderers.length > 0) {
        const t = appState.isPaused ? appState.pausedElapsed : (performance.now() - appState.animStartTime);
        appState.activeRenderers.forEach((fn) => fn(t));
      }
    }
    const themeObserver = new MutationObserver(rerenderForTheme);
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    cleanups.push(() => themeObserver.disconnect());

    /* ---------------------- 단일 rAF 루프 & ResizeObserver ---------------------- */
    function stopAnimation() {
      if (appState.rafId !== null) {
        cancelAnimationFrame(appState.rafId);
        appState.rafId = null;
      }
    }

    function detachResizeObserver() {
      if (appState.resizeObserver) {
        appState.resizeObserver.disconnect();
        appState.resizeObserver = null;
      }
    }

    function observeActiveCanvases() {
      detachResizeObserver();
      if (typeof ResizeObserver === 'undefined') return;
      const boxes = pageViewport.querySelectorAll('.canvas-box');
      if (boxes.length === 0) return;
      appState.resizeObserver = new ResizeObserver(() => {
        renderCurrentFrameImmediately();
      });
      boxes.forEach((box) => appState.resizeObserver.observe(box));
    }

    function startAnimation(initialElapsed = 0) {
      stopAnimation();
      appState.isPaused = false;
      appState.freezeKeyActive = false;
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

      renderCurrentFrameImmediately();
      appState.rafId = requestAnimationFrame(tick);
    }

    function pauseAt(targetElapsed, isFreezeToggle = false) {
      stopAnimation();
      appState.isPaused = true;
      appState.freezeKeyActive = isFreezeToggle;
      appState.pausedElapsed = targetElapsed;
      updatePlaybackControlsUI();
      renderCurrentFrameImmediately();
    }

    function togglePausePlay() {
      if (appState.activeRenderers.length === 0) return;
      if (appState.isPaused) {
        startAnimation(appState.pausedElapsed);
      } else {
        stopAnimation();
        appState.isPaused = true;
        appState.freezeKeyActive = false;
        updatePlaybackControlsUI();
      }
    }

    function replayAnimation() {
      if (appState.activeRenderers.length === 0) return;
      appState.p2Step = 0;
      appState.p4Step = 0;
      appState.p5Step = 0;
      startAnimation(0);
    }

    function updatePlaybackControlsUI() {
      const pauseBtn = $id('btn-pause-play');
      const freezeBtn = $id('btn-freeze-key');

      if (pauseBtn) {
        if (appState.isPaused) {
          pauseBtn.className = 'ctrl-btn paused-state';
          pauseBtn.innerHTML = '<span>▶ 재생</span>';
        } else {
          pauseBtn.className = 'ctrl-btn secondary';
          pauseBtn.innerHTML = '<span>⏸ 일시정지</span>';
        }
      }

      if (freezeBtn) {
        if (appState.freezeKeyActive) {
          freezeBtn.className = 'ctrl-btn warn-active';
          freezeBtn.innerHTML = '<span>★ 멈춤 해제</span>';
        } else {
          freezeBtn.className = 'ctrl-btn warn';
          freezeBtn.innerHTML = '<span>★ 핵심 멈춤</span>';
        }
      }
    }

    // 공통 범례 바 (1~5페이지 상단)
    function renderCommonLegendHtml() {
      return `
        <div class="legend-bar" aria-label="차트 선과 신호 범례">
          <span class="legend-item"><span class="legend-line" style="background:${COLORS.ma5}"></span>5일</span>
          <span class="legend-item"><span class="legend-line" style="background:${COLORS.ma20}"></span>20일</span>
          <span class="legend-item"><span class="legend-line" style="background:${COLORS.ma60}"></span>60일</span>
          <span class="legend-item"><span class="legend-line" style="background:${COLORS.ma120}"></span>120일</span>
          <span class="legend-item"><span class="legend-tri-up">▲</span>골든크로스</span>
          <span class="legend-item"><span class="legend-tri-down">▼</span>데드크로스</span>
        </div>
      `;
    }

    function renderPlaybackBarHtml(includeFreezeToggle = true) {
      if (includeFreezeToggle) {
        return `
          <div class="playback-bar cols-3">
            <button type="button" id="btn-pause-play" class="ctrl-btn secondary"><span>⏸ 일시정지</span></button>
            <button type="button" id="btn-freeze-key" class="ctrl-btn warn"><span>★ 핵심 멈춤</span></button>
            <button type="button" id="btn-replay" class="ctrl-btn primary"><span>↺ 다시 보기</span></button>
          </div>
        `;
      }
      return `
        <div class="playback-bar cols-2">
          <button type="button" id="btn-pause-play" class="ctrl-btn secondary"><span>⏸ 일시정지</span></button>
          <button type="button" id="btn-replay" class="ctrl-btn primary"><span>↺ 다시 보기</span></button>
        </div>
      `;
    }

    function bindPlaybackBar(freezeElapsedMs = null, onFreezeOn = null, freezeToast = '핵심 장면에 멈췄어요') {
      const btnPause = $id('btn-pause-play');
      const btnReplay = $id('btn-replay');
      const btnFreeze = $id('btn-freeze-key');
      if (btnPause) btnPause.addEventListener('click', togglePausePlay);
      if (btnReplay) btnReplay.addEventListener('click', replayAnimation);
      if (btnFreeze && freezeElapsedMs !== null) {
        btnFreeze.addEventListener('click', () => {
          if (appState.freezeKeyActive) {
            startAnimation(appState.pausedElapsed);
            showToast('애니메이션을 이어서 보여드려요');
          } else {
            if (onFreezeOn) onFreezeOn();
            pauseAt(freezeElapsedMs, true);
            showToast(freezeToast);
          }
        });
      }
    }

    function highlightStepButtons(selector, activeStep, activeClassFn) {
      pageViewport.querySelectorAll(selector).forEach((btn) => {
        const s = parseInt(btn.dataset.step, 10);
        btn.classList.remove('active-up', 'active-down', 'active-warn', 'active-ok', 'active-purple');
        if (s === activeStep) btn.classList.add(activeClassFn(s));
      });
    }

    /**
     * ============================================================================
     * 5. 공통 4조합 차트 렌더러 팩토리 (1·3·4페이지에서 재사용)
     *    - 정확한 교점(cx, cy) 계산 + 1.25초 멈칫 + 바닥/천장 띠 음영 + 우측 순서 배지
     * ============================================================================
     */
    function createComboChartRenderer(canvasId, comboKey, options = {}) {
      const canvas = $id(canvasId);
      if (!canvas) return null;

      const compact = !!options.compact;
      const showStepSync = options.onAutoStep || null;

      const dataset = DATASETS[comboKey];
      const isBullOrder = comboKey === 'bullGolden' || comboKey === 'bullDead';
      const primaryCross = dataset.crosses.find((c) =>
        (comboKey === 'bullGolden' || comboKey === 'bearGolden') ? c.type === 'golden' : c.type === 'dead'
      ) || dataset.crosses[0];

      // 헷갈리는 두 조합(bearGolden, bullDead)은 60일선 반응 순간을 2차 핵심으로 멈칫
      const isTricky = comboKey === 'bearGolden' || comboKey === 'bullDead';
      const reactIdx = comboKey === 'bearGolden' ? dataset.ceilingHitIdx : (comboKey === 'bullDead' ? dataset.floorHoldIdx : null);

      const T_CROSS = 1850;
      const T_CROSS_HOLD = 3100; // 1.25초 멈칫
      const T_REACT = isTricky ? 4150 : 4800;
      const T_REACT_HOLD = isTricky ? 5400 : 4800; // 헷갈리는 조합은 60일선 막힘/버팀에서도 1.25초 멈칫
      const T_END = isTricky ? 6600 : 5200;
      const T_CYCLE = isTricky ? 8800 : 7500;

      let lastStep = -1;

      const renderer = (rawElapsed) => {
        const elapsed = rawElapsed % T_CYCLE;
        const theme = getCanvasTheme();
        const { ctx, w, h } = syncCanvasSize(canvas);
        fillChartBg(ctx, w, h, theme);

        const padL = compact ? 8 : 12;
        const padR = compact ? 38 : 48;
        const padT = compact ? 14 : 18;
        const padB = compact ? 12 : 16;
        const plotW = w - padL - padR;
        const plotH = h - padT - padB;
        const minV = dataset.minV - 5;
        const maxV = dataset.maxV + 6;

        const xForIdx = (i) => padL + (i / (dataset.count - 1)) * plotW;
        const yForVal = (v) => padT + ((maxV - v) / (maxV - minV)) * plotH;

        const ptsMap = {
          ma5:   dataset.ma5.map((v, i) => ({ x: xForIdx(i), y: yForVal(v) })),
          ma20:  dataset.ma20.map((v, i) => ({ x: xForIdx(i), y: yForVal(v) })),
          ma60:  dataset.ma60.map((v, i) => ({ x: xForIdx(i), y: yForVal(v) })),
          ma120: dataset.ma120.map((v, i) => ({ x: xForIdx(i), y: yForVal(v) }))
        };

        const cx = xForIdx(primaryCross.index);
        const cy = yForVal(primaryCross.value);
        const rx = reactIdx !== null ? xForIdx(reactIdx) : cx;

        let currentX = padL;
        let autoStep = 1;

        if (!isTricky) {
          if (elapsed < T_CROSS) {
            currentX = padL + (cx - padL) * easeOutCubic(elapsed / T_CROSS);
            autoStep = 1;
          } else if (elapsed < T_CROSS_HOLD) {
            currentX = cx;
            autoStep = 2;
          } else {
            const pAfter = easeInOutQuad(Math.min(1, (elapsed - T_CROSS_HOLD) / (T_END - T_CROSS_HOLD)));
            currentX = cx + (padL + plotW - cx) * pAfter;
            autoStep = 3;
          }
        } else {
          if (elapsed < T_CROSS) {
            currentX = padL + (cx - padL) * easeOutCubic(elapsed / T_CROSS);
            autoStep = 1;
          } else if (elapsed < T_CROSS_HOLD) {
            currentX = cx;
            autoStep = 2;
          } else if (elapsed < T_REACT) {
            currentX = cx + (rx - cx) * easeInOutQuad((elapsed - T_CROSS_HOLD) / (T_REACT - T_CROSS_HOLD));
            autoStep = 2;
          } else if (elapsed < T_REACT_HOLD) {
            currentX = rx;
            autoStep = 3;
          } else {
            const pAfter = easeInOutQuad(Math.min(1, (elapsed - T_REACT_HOLD) / (T_END - T_REACT_HOLD)));
            currentX = rx + (padL + plotW - rx) * pAfter;
            autoStep = 3;
          }
        }

        if (showStepSync && !appState.isPaused && autoStep !== lastStep) {
          lastStep = autoStep;
          showStepSync(autoStep);
        }

        drawSoftGrid(ctx, padL, w - padR + 4, padT, plotH, theme, compact ? 2 : 3);

        // 60·120일선 바닥(정배열) / 천장(역배열) 음영 강조
        const zoneColor = isBullOrder
          ? (comboKey === 'bullDead' ? theme.floorZoneGreen : theme.floorZoneFill)
          : theme.ceilingZoneFill;
        drawLongBandZone(ctx, ptsMap.ma60, ptsMap.ma120, currentX + 1, h, zoneColor, 1);

        // 은은한 배경 캔들
        drawSubtleCandles(ctx, dataset, xForIdx, yForVal, currentX, Math.max(2.2, (plotW / dataset.count) * 0.52), theme);

        // 4개 이동평균선 (주인공)
        drawAll4MAs(ctx, ptsMap, currentX, h, theme, compact ? 0.78 : 1.05);
        drawMovingTips(ctx, ptsMap, currentX, theme, elapsed < T_END - 80, compact);

        // 우측 4개 선 순서 배지
        const endRefX = Math.max(padL + plotW * 0.25, currentX);
        const badgeItems = MA_META.map((m) => ({ ...m, y: getYAtX(ptsMap[m.key], endRefX) }));
        drawOrderedRightBadges(ctx, badgeItems, endRefX, w - padR + 6, padT, padT + plotH, theme, 0.95, compact);

        // 60·120일선 영역 보조 안내 (비컴팩트 모드에서 초반 표시)
        if (!compact && elapsed > 350 && elapsed < T_CROSS + 200) {
          const zAlpha = Math.min(1, (elapsed - 350) / 360);
          const midIdx = 14;
          const midY = (yForVal(dataset.ma60[midIdx]) + yForVal(dataset.ma120[midIdx])) / 2;
          drawCalloutBadge(
            ctx,
            isBullOrder ? '아래 60·120일선 받침' : '위 60·120일선 천장',
            xForIdx(midIdx) + 18,
            midY,
            'center',
            isBullOrder ? '#059669' : COLORS.down,
            w - padR,
            h,
            theme,
            { fontSize: 11.4, height: 22, noPointer: true, alpha: zAlpha }
          );
        }

        // 핵심 ①: 정확한 교점 (cx, cy) 위에 빨강 ▲ 또는 파랑 ▼ + 파동 링
        if (elapsed >= T_CROSS) {
          const aCross = Math.min(1, (elapsed - T_CROSS) / 360);
          drawCrossTriangleMarker(
            ctx,
            cx,
            cy,
            primaryCross.type,
            (elapsed - T_CROSS) / 1000,
            theme,
            compact ? 0.78 : 1.04,
            aCross
          );

          if (!compact) {
            const crossBadgeText =
              comboKey === 'bullGolden' ? '흐름도 위, 신호도 위! ▲' :
              comboKey === 'bearDead'   ? '흐름도 아래, 신호도 아래! ▼' :
              comboKey === 'bearGolden' ? '골든크로스 ▲ (하지만 위가 천장)' :
                                          '데드크로스 ▼ (하지만 아래가 바닥)';

            const showCrossBadge = !isTricky || elapsed < T_REACT;
            if (showCrossBadge) {
              drawCalloutBadge(
                ctx,
                crossBadgeText,
                cx,
                cy,
                primaryCross.type === 'golden' ? 'above' : 'below',
                primaryCross.type === 'golden' ? COLORS.up : COLORS.down,
                w - padR + 8,
                h,
                theme,
                { fontSize: 12, height: 25, offset: 15, alpha: aCross }
              );
            }
          }
        }

        // 핵심 ② (결과 화살표 및 60일선 천장 막힘 / 바닥 버팀 강조)
        if (comboKey === 'bullGolden' && elapsed >= T_CROSS_HOLD + 200) {
          const pArr = easeOutCubic(Math.min(1, (elapsed - (T_CROSS_HOLD + 200)) / 700));
          drawThickArrow(ctx, cx + 12, cy - 10, xForIdx(56), yForVal(dataset.ma5[56]) - 4, COLORS.up, theme, pArr, compact ? 2.8 : 4.2);
        } else if (comboKey === 'bearDead' && elapsed >= T_CROSS_HOLD + 200) {
          const pArr = easeOutCubic(Math.min(1, (elapsed - (T_CROSS_HOLD + 200)) / 700));
          drawThickArrow(ctx, cx + 12, cy + 10, xForIdx(56), yForVal(dataset.ma5[56]) + 4, COLORS.down, theme, pArr, compact ? 2.8 : 4.2);
        } else if (comboKey === 'bearGolden' && elapsed >= T_REACT) {
          const aR = Math.min(1, (elapsed - T_REACT) / 360);
          const ry = yForVal(dataset.ma5[reactIdx]);
          const r60y = yForVal(dataset.ma60[reactIdx]);

          // 60일선 천장 벽 강조 표시
          ctx.save();
          ctx.globalAlpha = aR;
          ctx.strokeStyle = COLORS.ma60;
          ctx.lineWidth = compact ? 3 : 4;
          ctx.beginPath();
          ctx.moveTo(rx - 14, r60y - 2);
          ctx.lineTo(rx + 14, r60y + 2);
          ctx.stroke();
          ctx.restore();

          drawPulseDot(ctx, rx, ry, COLORS.ma60, (elapsed - T_REACT) / 1000, theme, compact ? 0.72 : 0.96, aR);

          if (!compact) {
            const msg = options.overrideReactLabel || '60일선 천장에 막힘!';
            drawCalloutBadge(ctx, msg, rx, r60y, 'above', COLORS.ma60, w - padR + 10, h, theme, {
              fontSize: 12.2, height: 26, offset: 12, alpha: aR
            });
          } else {
            drawCalloutBadge(ctx, '60일선 막힘', rx, r60y, 'above', COLORS.ma60, w - padR + 8, h, theme, {
              fontSize: 10.2, height: 20, padX: 6, offset: 7, alpha: aR
            });
          }

          if (elapsed >= T_REACT_HOLD + 150) {
            const pDn = easeOutCubic(Math.min(1, (elapsed - (T_REACT_HOLD + 150)) / 650));
            drawThickArrow(ctx, rx + 8, ry + 8, xForIdx(56), yForVal(dataset.ma5[56]) - 4, COLORS.down, theme, pDn, compact ? 2.6 : 4.0);
          }
        } else if (comboKey === 'bullDead' && elapsed >= T_REACT) {
          const aR = Math.min(1, (elapsed - T_REACT) / 360);
          const ry = yForVal(dataset.ma5[reactIdx]);
          const r60y = yForVal(dataset.ma60[reactIdx]);

          // 60일선 바닥 받침 강조 표시
          ctx.save();
          ctx.globalAlpha = aR;
          ctx.strokeStyle = COLORS.ma60;
          ctx.lineWidth = compact ? 3 : 4;
          ctx.beginPath();
          ctx.moveTo(rx - 14, r60y + 2);
          ctx.lineTo(rx + 14, r60y - 2);
          ctx.stroke();
          ctx.restore();

          drawPulseDot(ctx, rx, ry, COLORS.ma20, (elapsed - T_REACT) / 1000, theme, compact ? 0.72 : 0.96, aR);

          if (!compact) {
            const msg = options.overrideReactLabel || '60일선 위에서 버팀 · 눌림목';
            drawCalloutBadge(ctx, msg, rx, r60y, 'below', '#059669', w - padR + 10, h, theme, {
              fontSize: 12.2, height: 26, offset: 12, alpha: aR
            });
          } else {
            drawCalloutBadge(ctx, '60일선 버팀', rx, r60y, 'below', '#059669', w - padR + 8, h, theme, {
              fontSize: 10.2, height: 20, padX: 6, offset: 7, alpha: aR
            });
          }

          if (elapsed >= T_REACT_HOLD + 150) {
            const pUp = easeOutCubic(Math.min(1, (elapsed - (T_REACT_HOLD + 150)) / 650));
            drawThickArrow(ctx, rx + 8, ry - 8, xForIdx(56), yForVal(dataset.ma5[56]) + 4, COLORS.up, theme, pUp, compact ? 2.6 : 4.0);
          }
        }
      };

      // 외부에서 단계 점프/핵심 멈춤 시 사용할 타임스탬프 첨부
      renderer.times = { T_CROSS, T_CROSS_HOLD, T_REACT, T_REACT_HOLD, T_END, T_CYCLE };
      return renderer;
    }

    /**
     * ============================================================================
     * 6. 6페이지별 화면 구성 및 렌더러 (Page 1 ~ Page 6)
     * ============================================================================
     */

    /* ------------------------- PAGE 1: 왜 함께 보나 ------------------------- */
    function renderPage1() {
      const tab = appState.p1Tab; // 'compare' | 'bull' | 'bear'
      const isCompare = tab === 'compare';

      pageViewport.innerHTML = `
        <div class="page-enter">
          <span class="section-kicker tint-up">1단계 · 왜 함께 보나</span>
          <h2 class="page-heading">배열은 날씨, 크로스는 출발 신호예요</h2>
          <div class="summary-banner">
            <strong class="text-strong">배열은 날씨</strong>, <strong class="text-strong">크로스는 출발 신호</strong>예요. 날씨를 먼저 보고 나서 신호를 믿을지 정해요.
          </div>

          <div class="seg-tabs cols-3">
            <button type="button" data-p1-tab="compare" class="seg-tab-btn p1-tab ${tab === 'compare' ? 'active' : ''}">한눈에 비교</button>
            <button type="button" data-p1-tab="bull" class="seg-tab-btn p1-tab ${tab === 'bull' ? 'active up' : ''}">오르는 판에서 ▲</button>
            <button type="button" data-p1-tab="bear" class="seg-tab-btn p1-tab ${tab === 'bear' ? 'active warn' : ''}">내리는 판에서 ▲</button>
          </div>

          ${renderCommonLegendHtml()}

          <div class="charts-stack">
            ${(isCompare || tab === 'bull') ? `
              <div class="chart-card">
                <div class="chart-card-head">
                  <div class="chart-card-title">
                    <span class="chart-dot" style="background:${COLORS.up}"></span>
                    <span>정배열 + 골든크로스 ▲</span>
                  </div>
                  <span class="chart-pill-tag tint-up">흐름도 위, 신호도 위!</span>
                </div>
                <div class="canvas-box ${isCompare ? 'h-compare' : 'h-single'}">
                  <canvas id="canvas-p1-bull" class="chart-canvas" aria-label="정배열에서 골든크로스 후 힘 있게 상승하는 차트"></canvas>
                </div>
              </div>
            ` : ''}

            ${(isCompare || tab === 'bear') ? `
              <div class="chart-card">
                <div class="chart-card-head">
                  <div class="chart-card-title">
                    <span class="chart-dot" style="background:${COLORS.ma5}"></span>
                    <span>역배열 + 골든크로스 ▲</span>
                  </div>
                  <span class="chart-pill-tag tint-warn">위가 막혀 금방 꺾여요</span>
                </div>
                <div class="canvas-box ${isCompare ? 'h-compare' : 'h-single'}">
                  <canvas id="canvas-p1-bear" class="chart-canvas" aria-label="역배열에서 골든크로스 후 위쪽 60일선에 막혀 꺾이는 차트"></canvas>
                </div>
              </div>
            ` : ''}
          </div>

          ${renderPlaybackBarHtml(true)}

          <div class="tip-box">
            크로스만 보면 신호가 자주 나오고 금방 뒤집히는 경우가 많아요. <strong class="text-strong">같은 골든크로스(▲)라도</strong> 먼저 배열로 오르는 판인지 내리는 판인지 살펴보면 헛신호를 크게 줄일 수 있어요.
          </div>
        </div>
      `;

      pageViewport.querySelectorAll('.p1-tab').forEach((btn) => {
        btn.addEventListener('click', () => {
          appState.p1Tab = btn.dataset.p1Tab;
          mountCurrentPage();
        });
      });

      appState.activeRenderers = [];
      let freezeTime = 2450;

      if (isCompare || tab === 'bull') {
        const rBull = createComboChartRenderer('canvas-p1-bull', 'bullGolden');
        if (rBull) {
          appState.activeRenderers.push(rBull);
          freezeTime = rBull.times.T_CROSS + 600;
        }
      }
      if (isCompare || tab === 'bear') {
        const rBear = createComboChartRenderer('canvas-p1-bear', 'bearGolden', {
          overrideReactLabel: '위가 막혀 금방 꺾여요'
        });
        if (rBear) {
          appState.activeRenderers.push(rBear);
          if (tab === 'bear') freezeTime = rBear.times.T_REACT + 550;
        }
      }

      bindPlaybackBar(freezeTime, null, '배열에 따라 결과가 갈리는 핵심 장면에 멈췄어요');
    }

    /* ------------------------- PAGE 2: 보는 순서 (2단계 체크법) ------------------------- */
    function renderPage2() {
      const tab = appState.p2Tab; // 'same' | 'diff'
      const isSame = tab === 'same';
      const dataset = isSame ? DATASETS.bullGolden : DATASETS.bearGolden;
      const cross = dataset.crosses.find((c) => c.type === 'golden') || dataset.crosses[0];

      // 3단계 타임라인: ① 배열 스캔(1.25초 멈칫) -> ② 크로스 교점 ▲(1.25초 멈칫) -> ③ 결론 화살표
      const T1_SCAN = 1150, T1_HOLD = 2400;
      const T2_CROSS = 3350, T2_HOLD = 4650;
      const T3_END = 6200, T_CYCLE = 8500;

      pageViewport.innerHTML = `
        <div class="page-enter">
          <span class="section-kicker tint-ok">2단계 · 보는 순서</span>
          <h2 class="page-heading">딱 두 단계로 확인해요</h2>

          <div class="two-step-cards">
            <div class="mini-guide-card">
              <span class="mini-guide-step">1단계 · 큰 흐름</span>
              <p>먼저 <strong class="text-strong">배열</strong>로 큰 흐름을 봐요. <span class="accent-up">정배열</span>이면 오르는 판, <span class="accent-down">역배열</span>이면 내리는 판이에요.</p>
            </div>
            <div class="mini-guide-card">
              <span class="mini-guide-step">2단계 · 타이밍</span>
              <p>그다음 <strong class="text-strong">크로스</strong>가 흐름과 <span class="accent-ok">같은 방향</span>이면 믿을 만하고, <span class="accent-warn">반대 방향</span>이면 조심해요.</p>
            </div>
          </div>

          <div class="seg-tabs cols-2">
            <button type="button" data-p2-tab="same" class="seg-tab-btn p2-tab ${isSame ? 'active up' : ''}">같은 방향 (믿을 만해요)</button>
            <button type="button" data-p2-tab="diff" class="seg-tab-btn p2-tab ${!isSame ? 'active warn' : ''}">반대 방향 (조심해요)</button>
          </div>

          <div class="step-btn-grid cols-3">
            <button type="button" data-step="1" class="step-jump-btn p2-step-btn">① 배열(흐름) 확인</button>
            <button type="button" data-step="2" class="step-jump-btn p2-step-btn">② 크로스 방향 확인</button>
            <button type="button" data-step="3" class="step-jump-btn p2-step-btn">③ 결론 확인</button>
          </div>

          ${renderCommonLegendHtml()}

          <div class="chart-card">
            <div class="chart-card-head">
              <div class="chart-card-title">
                <span class="chart-dot" style="background:${isSame ? COLORS.up : COLORS.ma5}"></span>
                <span>${isSame ? '오르는 판(정배열) + 오름 신호(▲)' : '내리는 판(역배열) + 오름 신호(▲)'}</span>
              </div>
              <span class="chart-pill-tag ${isSame ? 'tint-up' : 'tint-warn'}">${isSame ? '같은 방향 ✓' : '반대 방향 ⚠'}</span>
            </div>
            <div class="canvas-box h-single">
              <canvas id="canvas-p2" class="chart-canvas" aria-label="배열 먼저 확인 후 크로스 방향을 비교하는 2단계 애니메이션 차트"></canvas>
            </div>
          </div>

          ${renderPlaybackBarHtml(true)}

          <div class="tip-box ${isSame ? 'tint-up' : 'tint-warn'}" id="p2-step-tip"></div>
        </div>
      `;

      pageViewport.querySelectorAll('.p2-tab').forEach((btn) => {
        btn.addEventListener('click', () => {
          appState.p2Tab = btn.dataset.p2Tab;
          appState.p2Step = 0;
          mountCurrentPage();
        });
      });

      const stepTint = (s) => (s === 1 ? 'active-purple' : s === 2 ? 'active-up' : (isSame ? 'active-ok' : 'active-warn'));

      function updateP2Tip(step) {
        const box = $id('p2-step-tip');
        if (!box) return;
        if (step === 1) {
          box.className = 'tip-box';
          box.innerHTML = isSame
            ? '<div class="tip-title">① 먼저 배열(큰 흐름) 확인</div>60·120일선이 아래에서 받쳐 주는 <strong class="accent-up">오르는 판(정배열 흐름)</strong>이에요.'
            : '<div class="tip-title">① 먼저 배열(큰 흐름) 확인</div>120→60→20→5 순서로 60·120일선이 위에서 누르는 <strong class="accent-down">내리는 판(역배열)</strong>이에요.';
        } else if (step === 2) {
          box.className = 'tip-box tint-up';
          box.innerHTML = '<div class="tip-title">② 그다음 크로스 방향 확인</div>5일선(주황)이 20일선(초록)을 아래에서 위로 뚫으며 <strong class="accent-up">골든크로스(▲)</strong>가 나왔어요.';
        } else {
          box.className = `tip-box ${isSame ? 'tint-ok' : 'tint-warn'}`;
          box.innerHTML = isSame
            ? '<div class="tip-title">③ 결론 — 큰 흐름 ↑ + 크로스 ↑ (같은 방향 ✓)</div>흐름과 신호가 같은 위쪽이에요. 이럴 때 나오는 골든크로스가 가장 믿을 만해요.'
            : '<div class="tip-title">③ 결론 — 큰 흐름 ↓ + 크로스 ↑ (반대 방향 ⚠)</div>신호는 위쪽이지만 큰 흐름이 아래쪽이에요. 위쪽 60일선 천장에 막힐 수 있으니 조심해서 지켜봐요.';
        }
      }

      pageViewport.querySelectorAll('.p2-step-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const s = parseInt(btn.dataset.step, 10);
          appState.p2Step = s;
          highlightStepButtons('.p2-step-btn', s, stepTint);
          updateP2Tip(s);
          const jumpMap = { 1: T1_SCAN + 550, 2: T2_CROSS + 600, 3: T3_END };
          pauseAt(jumpMap[s], s === 2);
        });
      });

      bindPlaybackBar(T2_CROSS + 600, () => {
        appState.p2Step = 2;
        highlightStepButtons('.p2-step-btn', 2, stepTint);
        updateP2Tip(2);
      }, '크로스 교점 확인 장면에 멈췄어요');

      highlightStepButtons('.p2-step-btn', appState.p2Step || 1, stepTint);
      updateP2Tip(appState.p2Step || 1);

      const canvas = $id('canvas-p2');
      const scanIdx = 14;
      let lastAutoStep = -1;

      appState.activeRenderers = [(rawElapsed) => {
        const elapsed = rawElapsed % T_CYCLE;
        const theme = getCanvasTheme();
        const { ctx, w, h } = syncCanvasSize(canvas);
        fillChartBg(ctx, w, h, theme);

        const padL = 12, padR = 48, padT = 20, padB = 18;
        const plotW = w - padL - padR;
        const plotH = h - padT - padB;
        const minV = dataset.minV - 5;
        const maxV = dataset.maxV + 6;

        const xForIdx = (i) => padL + (i / (dataset.count - 1)) * plotW;
        const yForVal = (v) => padT + ((maxV - v) / (maxV - minV)) * plotH;

        const ptsMap = {
          ma5:   dataset.ma5.map((v, i) => ({ x: xForIdx(i), y: yForVal(v) })),
          ma20:  dataset.ma20.map((v, i) => ({ x: xForIdx(i), y: yForVal(v) })),
          ma60:  dataset.ma60.map((v, i) => ({ x: xForIdx(i), y: yForVal(v) })),
          ma120: dataset.ma120.map((v, i) => ({ x: xForIdx(i), y: yForVal(v) }))
        };

        const scanX = xForIdx(scanIdx);
        const cx = xForIdx(cross.index);
        const cy = yForVal(cross.value);

        let currentX;
        let autoStep = 1;
        if (elapsed < T1_SCAN) {
          currentX = padL + (scanX - padL) * easeOutCubic(elapsed / T1_SCAN);
          autoStep = 1;
        } else if (elapsed < T1_HOLD) {
          currentX = scanX;
          autoStep = 1;
        } else if (elapsed < T2_CROSS) {
          currentX = scanX + (cx - scanX) * easeInOutQuad((elapsed - T1_HOLD) / (T2_CROSS - T1_HOLD));
          autoStep = 2;
        } else if (elapsed < T2_HOLD) {
          currentX = cx;
          autoStep = 2;
        } else {
          const p3 = easeInOutQuad(Math.min(1, (elapsed - T2_HOLD) / (T3_END - T2_HOLD)));
          currentX = cx + (padL + plotW - cx) * p3;
          autoStep = 3;
        }

        if (!appState.isPaused && autoStep !== lastAutoStep) {
          lastAutoStep = autoStep;
          highlightStepButtons('.p2-step-btn', autoStep, stepTint);
          updateP2Tip(autoStep);
        }

        drawSoftGrid(ctx, padL, w - padR + 4, padT, plotH, theme, 3);

        // 60·120일선 바닥/천장 반투명 띠 강조
        drawLongBandZone(
          ctx,
          ptsMap.ma60,
          ptsMap.ma120,
          currentX + 1,
          h,
          isSame ? theme.floorZoneFill : theme.ceilingZoneFill,
          1
        );

        drawSubtleCandles(ctx, dataset, xForIdx, yForVal, currentX, Math.max(2.6, (plotW / dataset.count) * 0.52), theme);
        drawAll4MAs(ctx, ptsMap, currentX, h, theme, 1.06);
        drawMovingTips(ctx, ptsMap, currentX, theme, elapsed < T3_END - 80, false);

        // ① 구간: 세로 스캔선 + 4개 선 순서 배지
        if (elapsed >= T1_SCAN) {
          const a1 = Math.min(1, (elapsed - T1_SCAN) / 360);
          ctx.save();
          ctx.globalAlpha = elapsed < T2_CROSS ? a1 : 0.32;
          ctx.strokeStyle = theme.scanLine;
          ctx.lineWidth = 1.8;
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.moveTo(scanX, padT - 4);
          ctx.lineTo(scanX, padT + plotH + 4);
          ctx.stroke();
          ctx.restore();

          if (elapsed < T2_CROSS) {
            MA_META.forEach((m) => {
              drawPulseDot(ctx, scanX, yForVal(dataset[m.key][scanIdx]), m.color, (elapsed - T1_SCAN) / 1000, theme, 0.72, a1);
            });
            const badgeY = isSame ? yForVal(dataset.ma120[scanIdx]) : yForVal(dataset.ma120[scanIdx]);
            drawCalloutBadge(
              ctx,
              isSame ? '① 큰 흐름: 오르는 판 (아래 받침)' : '① 큰 흐름: 내리는 판 (위 천장)',
              scanX + 44,
              badgeY,
              isSame ? 'below' : 'above',
              isSame ? COLORS.up : COLORS.down,
              w - padR + 6,
              h,
              theme,
              { fontSize: 11.8, height: 25, offset: 12, alpha: a1 }
            );
          }

          const refX = elapsed < T1_HOLD ? scanX : currentX;
          const badgeItems = MA_META.map((m) => ({ ...m, y: getYAtX(ptsMap[m.key], refX) }));
          drawOrderedRightBadges(ctx, badgeItems, refX, w - padR + 6, padT, padT + plotH, theme, a1, false);
        }

        // ② 구간: 정확한 교점 위에 빨강 ▲ + 파동 링
        if (elapsed >= T2_CROSS) {
          const a2 = Math.min(1, (elapsed - T2_CROSS) / 360);
          drawCrossTriangleMarker(ctx, cx, cy, 'golden', (elapsed - T2_CROSS) / 1000, theme, 1.06, a2);
          if (elapsed < T2_HOLD + 250) {
            drawCalloutBadge(ctx, '② 크로스 신호: 위쪽 ▲', cx, cy, 'above', COLORS.up, w - padR + 8, h, theme, {
              fontSize: 12.2, height: 26, offset: 16, alpha: a2
            });
          }
        }

        // ③ 구간: 큰 흐름 화살표 vs 크로스 방향 화살표 + 결론 배지
        if (elapsed >= T2_HOLD + 220) {
          const p3 = easeOutCubic(Math.min(1, (elapsed - (T2_HOLD + 220)) / 700));
          // 큰 흐름 화살표 (60·120일선 방향)
          drawThickArrow(
            ctx,
            xForIdx(26),
            yForVal(dataset.ma60[26]) + (isSame ? 10 : -10),
            xForIdx(52),
            yForVal(dataset.ma60[52]) + (isSame ? 10 : -10),
            isSame ? COLORS.up : COLORS.down,
            theme,
            p3,
            3.4
          );
          // 크로스 이후 주가 흐름 화살표
          drawThickArrow(
            ctx,
            cx + 10,
            cy - 6,
            xForIdx(isSame ? 56 : 55),
            yForVal(dataset.ma5[isSame ? 56 : 55]),
            isSame ? COLORS.up : COLORS.down,
            theme,
            p3,
            4.2
          );

          drawCalloutBadge(
            ctx,
            isSame ? '③ 같은 방향 ✓ (흐름 ↑ · 신호 ↑)' : '③ 반대 방향 ⚠ (흐름 ↓ · 신호 ↑)',
            w * 0.48,
            padT + 14,
            'center',
            isSame ? '#059669' : COLORS.ma5,
            w - padR + 14,
            h,
            theme,
            {
              fontSize: 12.2,
              height: 27,
              noPointer: true,
              textColor: isSame ? '#FFFFFF' : '#0F172A',
              alpha: p3
            }
          );
        }
      }];
    }

    /* ------------------------- PAGE 3: 네 가지 조합 (핵심 2x2) ------------------------- */
    function renderPage3() {
      const tab = appState.p3Tab; // 'matrix' | 'bullGolden' | 'bearGolden' | 'bullDead' | 'bearDead'
      const isMatrix = tab === 'matrix';
      const orderKeys = ['bullGolden', 'bearGolden', 'bullDead', 'bearDead'];

      pageViewport.innerHTML = `
        <div class="page-enter">
          <span class="section-kicker tint-purple">3단계 · 네 가지 조합</span>
          <h2 class="page-heading">네 가지 조합 한눈에 비교해요</h2>
          <div class="summary-banner">
            같은 크로스라도 <strong class="text-strong">배열에 따라 뜻이 완전히 달라져요.</strong> 카드를 누르면 크게 볼 수 있어요.
          </div>

          <div class="seg-tabs-scroll" role="tablist" aria-label="조합 보기 전환">
            <button type="button" data-p3-tab="matrix" class="seg-tab-btn p3-tab ${tab === 'matrix' ? 'active' : ''}">2×2 한눈에 비교</button>
            <button type="button" data-p3-tab="bullGolden" class="seg-tab-btn p3-tab ${tab === 'bullGolden' ? 'active up' : ''}">정배열+골든</button>
            <button type="button" data-p3-tab="bearGolden" class="seg-tab-btn p3-tab ${tab === 'bearGolden' ? 'active warn' : ''}">역배열+골든</button>
            <button type="button" data-p3-tab="bullDead" class="seg-tab-btn p3-tab ${tab === 'bullDead' ? 'active ok' : ''}">정배열+데드</button>
            <button type="button" data-p3-tab="bearDead" class="seg-tab-btn p3-tab ${tab === 'bearDead' ? 'active down' : ''}">역배열+데드</button>
          </div>

          ${renderCommonLegendHtml()}

          ${isMatrix ? `
            <div class="matrix-grid">
              ${orderKeys.map((k) => {
                const info = COMBO_INFO[k];
                return `
                  <button type="button" class="matrix-card" data-open-combo="${k}" aria-label="${info.title} 크게 보기">
                    <div class="matrix-card-top">
                      <div class="matrix-title-row">
                        <span class="matrix-name">${info.title}</span>
                        <span class="matrix-zoom-hint">크게 ›</span>
                      </div>
                      <span class="matrix-verdict ${info.tintClass}">${info.verdict}</span>
                    </div>
                    <div class="canvas-box h-matrix">
                      <canvas id="canvas-p3-${k}" class="chart-canvas" aria-label="${info.title} 미니 차트"></canvas>
                    </div>
                    <p class="matrix-desc">${info.desc}</p>
                  </button>
                `;
              }).join('')}
            </div>
          ` : (() => {
            const info = COMBO_INFO[tab];
            return `
              <div class="chart-card">
                <div class="chart-card-head">
                  <div class="chart-card-title">
                    <span class="chart-dot" style="background:${info.accent}"></span>
                    <span>${info.title}</span>
                  </div>
                  <span class="chart-pill-tag ${info.tintClass}">${info.verdict}</span>
                </div>
                <div class="canvas-box h-single">
                  <canvas id="canvas-p3-single" class="chart-canvas" aria-label="${info.title} 확대 차트"></canvas>
                </div>
              </div>
              <div class="tip-box ${info.tintClass}">
                <div class="tip-title">${info.title} · ${info.verdict}</div>
                ${info.desc}
              </div>
            `;
          })()}

          ${renderPlaybackBarHtml(!isMatrix)}
        </div>
      `;

      pageViewport.querySelectorAll('.p3-tab').forEach((btn) => {
        btn.addEventListener('click', () => {
          appState.p3Tab = btn.dataset.p3Tab;
          mountCurrentPage();
        });
      });

      // 2x2 카드 클릭 시 해당 조합 크게 보기로 즉시 전환
      pageViewport.querySelectorAll('.matrix-card').forEach((card) => {
        card.addEventListener('click', () => {
          appState.p3Tab = card.dataset.openCombo;
          mountCurrentPage();
        });
      });

      appState.activeRenderers = [];
      let freezeTime = 2450;

      if (isMatrix) {
        orderKeys.forEach((k) => {
          const r = createComboChartRenderer(`canvas-p3-${k}`, k, { compact: true });
          if (r) appState.activeRenderers.push(r);
        });
        bindPlaybackBar(null);
      } else {
        const rSingle = createComboChartRenderer('canvas-p3-single', tab, { compact: false });
        if (rSingle) {
          appState.activeRenderers.push(rSingle);
          const isTricky = tab === 'bearGolden' || tab === 'bullDead';
          freezeTime = isTricky ? (rSingle.times.T_REACT + 550) : (rSingle.times.T_CROSS + 600);
        }
        bindPlaybackBar(freezeTime, null, '핵심 신호 장면에 멈췄어요');
      }
    }

    /* ------------------------- PAGE 4: 헷갈리는 두 가지 ------------------------- */
    function renderPage4() {
      const tab = appState.p4Tab; // 'bearGolden' | 'bullDead' | 'both'
      const isBoth = tab === 'both';
      const isBearG = tab === 'bearGolden';

      pageViewport.innerHTML = `
        <div class="page-enter">
          <span class="section-kicker tint-warn">4단계 · 헷갈리는 두 가지</span>
          <h2 class="page-heading">반대 방향 조합, 60일선을 꼭 봐요</h2>
          <div class="summary-banner">
            큰 흐름과 크로스 방향이 반대일 때는 <strong class="accent-purple">보라색 60일선</strong>에서 막히는지, 버티는지가 핵심이에요.
          </div>

          <div class="seg-tabs cols-3">
            <button type="button" data-p4-tab="bearGolden" class="seg-tab-btn p4-tab ${tab === 'bearGolden' ? 'active warn' : ''}">역배열 + 골든</button>
            <button type="button" data-p4-tab="bullDead" class="seg-tab-btn p4-tab ${tab === 'bullDead' ? 'active ok' : ''}">정배열 + 데드</button>
            <button type="button" data-p4-tab="both" class="seg-tab-btn p4-tab ${tab === 'both' ? 'active' : ''}">둘 다 비교</button>
          </div>

          ${!isBoth ? `
            <div class="step-btn-grid cols-3">
              ${isBearG ? `
                <button type="button" data-step="1" class="step-jump-btn p4-step-btn">① 역배열 (위 천장)</button>
                <button type="button" data-step="2" class="step-jump-btn p4-step-btn">② 골든크로스 ▲</button>
                <button type="button" data-step="3" class="step-jump-btn p4-step-btn">③ 60일선 밑 막힘</button>
              ` : `
                <button type="button" data-step="1" class="step-jump-btn p4-step-btn">① 정배열 (아래 바닥)</button>
                <button type="button" data-step="2" class="step-jump-btn p4-step-btn">② 데드크로스 ▼</button>
                <button type="button" data-step="3" class="step-jump-btn p4-step-btn">③ 60일선 위 버팀</button>
              `}
            </div>
          ` : ''}

          ${renderCommonLegendHtml()}

          <div class="charts-stack">
            ${(isBoth || isBearG) ? `
              <div class="chart-card">
                <div class="chart-card-head">
                  <div class="chart-card-title">
                    <span class="chart-dot" style="background:${COLORS.ma5}"></span>
                    <span>역배열 + 골든크로스 ▲</span>
                  </div>
                  <span class="chart-pill-tag tint-warn">잠깐 반등일 수 있어요</span>
                </div>
                <div class="canvas-box ${isBoth ? 'h-compare' : 'h-single'}">
                  <canvas id="canvas-p4-bg" class="chart-canvas" aria-label="역배열에서 골든크로스 후 60일선 바로 밑에서 막히는 차트"></canvas>
                </div>
              </div>
            ` : ''}

            ${(isBoth || tab === 'bullDead') ? `
              <div class="chart-card">
                <div class="chart-card-head">
                  <div class="chart-card-title">
                    <span class="chart-dot" style="background:${COLORS.ma20}"></span>
                    <span>정배열 + 데드크로스 ▼</span>
                  </div>
                  <span class="chart-pill-tag tint-ok">잠시 쉬어가는 중일 수 있어요</span>
                </div>
                <div class="canvas-box ${isBoth ? 'h-compare' : 'h-single'}">
                  <canvas id="canvas-p4-bd" class="chart-canvas" aria-label="정배열에서 데드크로스 후 60일선 바로 위에서 버티고 반등하는 차트"></canvas>
                </div>
              </div>
            ` : ''}
          </div>

          ${renderPlaybackBarHtml(!isBoth)}

          <div class="tip-box ${isBoth ? '' : (isBearG ? 'tint-warn' : 'tint-ok')}">
            ${isBoth ? `
              <p><strong class="accent-warn">● 역배열 + 골든크로스:</strong> 5일선이 올라가다 위쪽 <strong class="accent-purple">60일선 바로 밑에서 막혀</strong> 다시 내려가기 쉬워요. 60·120일선을 넘는지 지켜봐요.</p>
              <p style="margin-top:6px;"><strong class="accent-ok">● 정배열 + 데드크로스:</strong> 5일선이 내려가다 아래쪽 <strong class="accent-purple">60일선 바로 위에서 버티고</strong> 다시 오르기도 해요(눌림목). 단, 60일선마저 아래로 깨지면 조심해요.</p>
            ` : isBearG ? `
              <div class="tip-title">잠깐 반등일 수 있어요</div>
              5일선이 20일선을 위로 뚫더라도, 위에 있는 <strong class="accent-purple">60일선·120일선이 천장처럼 눌러요.</strong> 골든크로스만 보고 서두르지 말고 그 선들을 넘는지 지켜봐요.
            ` : `
              <div class="tip-title">잠시 쉬어가는 중일 수 있어요 (눌림목)</div>
              정배열 흐름에서는 데드크로스가 나와도 아래 <strong class="accent-purple">20·60일선 근처에서 버티면</strong> 다시 고개를 들기도 해요. <strong>단, 60일선마저 아래로 깨지면 조심해요.</strong>
            `}
          </div>
        </div>
      `;

      pageViewport.querySelectorAll('.p4-tab').forEach((btn) => {
        btn.addEventListener('click', () => {
          appState.p4Tab = btn.dataset.p4Tab;
          appState.p4Step = 0;
          mountCurrentPage();
        });
      });

      const stepTint = (s) => {
        if (isBearG) return s === 1 ? 'active-down' : s === 2 ? 'active-up' : 'active-purple';
        return s === 1 ? 'active-up' : s === 2 ? 'active-down' : 'active-ok';
      };

      appState.activeRenderers = [];
      let mainRenderer = null;

      if (isBoth || isBearG) {
        const rBg = createComboChartRenderer('canvas-p4-bg', 'bearGolden', {
          overrideReactLabel: '60일선 천장에 막힘!',
          onAutoStep: !isBoth ? (s) => highlightStepButtons('.p4-step-btn', s, stepTint) : null
        });
        if (rBg) {
          appState.activeRenderers.push(rBg);
          if (!isBoth) mainRenderer = rBg;
        }
      }

      if (isBoth || tab === 'bullDead') {
        const rBd = createComboChartRenderer('canvas-p4-bd', 'bullDead', {
          overrideReactLabel: '60일선 위에서 버팀 · 눌림목',
          onAutoStep: !isBoth ? (s) => highlightStepButtons('.p4-step-btn', s, stepTint) : null
        });
        if (rBd) {
          appState.activeRenderers.push(rBd);
          if (!isBoth) mainRenderer = rBd;
        }
      }

      if (!isBoth && mainRenderer) {
        const t = mainRenderer.times;
        pageViewport.querySelectorAll('.p4-step-btn').forEach((btn) => {
          btn.addEventListener('click', () => {
            const s = parseInt(btn.dataset.step, 10);
            appState.p4Step = s;
            highlightStepButtons('.p4-step-btn', s, stepTint);
            const jumpMap = { 1: t.T_CROSS - 450, 2: t.T_CROSS + 600, 3: t.T_REACT + 600 };
            pauseAt(jumpMap[s], s === 3);
          });
        });

        highlightStepButtons('.p4-step-btn', appState.p4Step || 1, stepTint);
        bindPlaybackBar(t.T_REACT + 600, () => {
          appState.p4Step = 3;
          highlightStepButtons('.p4-step-btn', 3, stepTint);
        }, isBearG ? '60일선 바로 밑에서 막히는 순간에 멈췄어요' : '60일선 바로 위에서 버티는 순간에 멈췄어요');
      } else {
        bindPlaybackBar(null);
      }
    }

    /* ------------------------- PAGE 5: 진짜로 흐름이 바뀌는 때 ------------------------- */
    function renderPage5() {
      const tab = appState.p5Tab; // 'up' | 'down'
      const isUp = tab === 'up';
      const ds = isUp ? DATASETS.turnUp : DATASETS.turnDown;

      // 실제 SMA(5,20,60,120)에서 동적으로 계산된 교차 지점 추출
      const cross20 = ds.crosses.find((c) => c.type === (isUp ? 'golden' : 'dead')) || ds.crosses[0];
      const cross60 = ds.cross60.find((c) => c.type === (isUp ? 'golden' : 'dead')) || ds.cross60[0];
      const cross120 = ds.cross120.find((c) => c.type === (isUp ? 'golden' : 'dead')) || ds.cross120[0];

      // 4단계 타임라인(오름 전환) / 3단계 타임라인(내림 전환)
      const T1 = 1350, T1_HOLD = 2500;
      const T2 = 3400, T2_HOLD = 4450;
      const T3 = 5350, T3_HOLD = 6400;
      const T4_END = 7900, T_CYCLE = 10400;

      pageViewport.innerHTML = `
        <div class="page-enter">
          <span class="section-kicker ${isUp ? 'tint-up' : 'tint-down'}">5단계 · 진짜 흐름 전환</span>
          <h2 class="page-heading">선들이 차례로 풀릴 때 진짜 바뀌어요</h2>
          <div class="summary-banner">
            크로스 하나만으로는 아직 몰라요. 뒤에 선들이 <strong class="${isUp ? 'accent-up' : 'accent-down'}">${isUp ? '5→20→60→120 정배열로 차례로 풀릴 때' : '120→60→20→5 역배열로 차례로 풀릴 때'}</strong> 진짜 흐름이 바뀐 거예요.
          </div>

          <div class="seg-tabs cols-2">
            <button type="button" data-p5-tab="up" class="seg-tab-btn p5-tab ${isUp ? 'active up' : ''}">오름으로 바뀔 때<br/>(역배열 → 정배열)</button>
            <button type="button" data-p5-tab="down" class="seg-tab-btn p5-tab ${!isUp ? 'active down' : ''}">내림으로 굳어질 때<br/>(정배열 → 역배열)</button>
          </div>

          ${isUp ? `
            <div class="step-btn-grid cols-4">
              <button type="button" data-step="1" class="step-jump-btn p5-step-btn">① 골든크로스 ▲</button>
              <button type="button" data-step="2" class="step-jump-btn p5-step-btn">② 60일선 돌파</button>
              <button type="button" data-step="3" class="step-jump-btn p5-step-btn">③ 120일선 돌파</button>
              <button type="button" data-step="4" class="step-jump-btn p5-step-btn">④ 정배열 완성</button>
            </div>
          ` : `
            <div class="step-btn-grid cols-3">
              <button type="button" data-step="1" class="step-jump-btn p5-step-btn">① 데드크로스 ▼</button>
              <button type="button" data-step="2" class="step-jump-btn p5-step-btn">② 60·120일 이탈</button>
              <button type="button" data-step="3" class="step-jump-btn p5-step-btn">③ 역배열 굳어짐</button>
            </div>
          `}

          ${renderCommonLegendHtml()}

          <div class="chart-card">
            <div class="chart-card-head">
              <div class="chart-card-title">
                <span class="chart-dot" style="background:${isUp ? COLORS.up : COLORS.down}"></span>
                <span>${isUp ? '역배열 → 정배열 전환 4단계' : '정배열 → 역배열 전환 3단계'}</span>
              </div>
              <span class="chart-pill-tag ${isUp ? 'tint-up' : 'tint-down'}">${isUp ? '5→20→60→120 완성' : '120→60→20→5 굳어짐'}</span>
            </div>
            <div class="canvas-box h-tall">
              <canvas id="canvas-p5" class="chart-canvas" aria-label="이동평균선 추세 전환 단계별 애니메이션 차트"></canvas>
            </div>
          </div>

          ${renderPlaybackBarHtml(true)}

          <div class="tip-box" id="p5-step-tip"></div>
        </div>
      `;

      pageViewport.querySelectorAll('.p5-tab').forEach((btn) => {
        btn.addEventListener('click', () => {
          appState.p5Tab = btn.dataset.p5Tab;
          appState.p5Step = 0;
          mountCurrentPage();
        });
      });

      const stepTint = (s) => {
        if (isUp) return s === 1 ? 'active-warn' : s === 2 ? 'active-purple' : s === 3 ? 'active-ok' : 'active-up';
        return s === 1 ? 'active-warn' : s === 2 ? 'active-purple' : 'active-down';
      };

      function updateP5Tip(step) {
        const box = $id('p5-step-tip');
        if (!box) return;
        if (isUp) {
          if (step === 1) {
            box.className = 'tip-box tint-warn';
            box.innerHTML = '<div class="tip-title">① 골든크로스 ▲ — 아직은 첫 신호예요</div>역배열 바닥에서 5일선이 20일선을 위로 넘었어요. 아직 위에 60·120일선이 남아 있어 더 지켜봐야 해요.';
          } else if (step === 2) {
            box.className = 'tip-box';
            box.innerHTML = '<div class="tip-title">② 60일선 돌파 — 첫 번째 천장을 넘었어요</div>5일선이 보라색 60일선 위로 올라서며, 그동안 막혀 있던 첫 번째 벽을 뚫어냈어요.';
          } else if (step === 3) {
            box.className = 'tip-box tint-ok';
            box.innerHTML = '<div class="tip-title">③ 120일선 돌파 — 긴 선까지 모두 넘었어요</div>가장 위에 있던 회청색 120일선까지 넘어가며 큰 흐름이 위쪽으로 기울기 시작해요.';
          } else {
            box.className = 'tip-box tint-up';
            box.innerHTML = '<div class="tip-title">④ 정배열 완성 — 진짜 흐름 전환 완성!</div>위에서부터 <strong class="accent-up">5 → 20 → 60 → 120</strong> 순서로 가지런히 풀리며 함께 올라가요. 이때 진짜 흐름이 바뀐 거예요.';
          }
        } else {
          if (step === 1) {
            box.className = 'tip-box tint-warn';
            box.innerHTML = '<div class="tip-title">① 데드크로스 ▼ 발생</div>정배열 위쪽에서 5일선이 20일선을 아래로 뚫었어요. 아직 60·120일선에서 버틸 수 있는지 확인이 필요해요.';
          } else if (step === 2) {
            box.className = 'tip-box';
            box.innerHTML = '<div class="tip-title">② 60·120일선 차례로 이탈</div>받쳐 주던 60일선과 120일선마저 차례로 아래로 깨지면 쉬어가는 수준을 넘어 하락으로 돌아서요.';
          } else {
            box.className = 'tip-box tint-down';
            box.innerHTML = '<div class="tip-title">③ 역배열로 풀림 — 내리는 흐름이 굳어졌어요</div>위에서부터 <strong class="accent-down">120 → 60 → 20 → 5</strong> 순서로 역배열이 완성되면 내리는 흐름이 굳어진 상태예요.';
          }
        }
      }

      pageViewport.querySelectorAll('.p5-step-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const s = parseInt(btn.dataset.step, 10);
          appState.p5Step = s;
          highlightStepButtons('.p5-step-btn', s, stepTint);
          updateP5Tip(s);
          const jumpMap = isUp
            ? { 1: T1 + 500, 2: T2 + 500, 3: T3 + 500, 4: T4_END }
            : { 1: T1 + 500, 2: T3 + 400, 3: T4_END };
          pauseAt(jumpMap[s], s === (isUp ? 4 : 3));
        });
      });

      bindPlaybackBar(T4_END, () => {
        const lastS = isUp ? 4 : 3;
        appState.p5Step = lastS;
        highlightStepButtons('.p5-step-btn', lastS, stepTint);
        updateP5Tip(lastS);
      }, isUp ? '정배열(5→20→60→120) 완성 장면에 멈췄어요' : '역배열(120→60→20→5) 완성 장면에 멈췄어요');

      highlightStepButtons('.p5-step-btn', appState.p5Step || 1, stepTint);
      updateP5Tip(appState.p5Step || 1);

      const canvas = $id('canvas-p5');
      let lastAutoStep = -1;

      appState.activeRenderers = [(rawElapsed) => {
        const elapsed = rawElapsed % T_CYCLE;
        const theme = getCanvasTheme();
        const { ctx, w, h } = syncCanvasSize(canvas);
        fillChartBg(ctx, w, h, theme);

        const padL = 12, padR = 48, padT = 20, padB = 18;
        const plotW = w - padL - padR;
        const plotH = h - padT - padB;
        const minV = ds.minV - 5;
        const maxV = ds.maxV + 6;

        const xForIdx = (i) => padL + (i / (ds.count - 1)) * plotW;
        const yForVal = (v) => padT + ((maxV - v) / (maxV - minV)) * plotH;

        const ptsMap = {
          ma5:   ds.ma5.map((v, i) => ({ x: xForIdx(i), y: yForVal(v) })),
          ma20:  ds.ma20.map((v, i) => ({ x: xForIdx(i), y: yForVal(v) })),
          ma60:  ds.ma60.map((v, i) => ({ x: xForIdx(i), y: yForVal(v) })),
          ma120: ds.ma120.map((v, i) => ({ x: xForIdx(i), y: yForVal(v) }))
        };

        const x1 = xForIdx(cross20.index);
        const y1 = yForVal(cross20.value);
        const x2 = xForIdx(cross60.index);
        const y2 = yForVal(cross60.value);
        const x3 = xForIdx(cross120.index);
        const y3 = yForVal(cross120.value);

        let currentX;
        let autoStep = 1;
        if (elapsed < T1) {
          currentX = padL + (x1 - padL) * easeOutCubic(elapsed / T1);
          autoStep = 1;
        } else if (elapsed < T1_HOLD) {
          currentX = x1;
          autoStep = 1;
        } else if (elapsed < T2) {
          currentX = x1 + (x2 - x1) * easeInOutQuad((elapsed - T1_HOLD) / (T2 - T1_HOLD));
          autoStep = 2;
        } else if (elapsed < T2_HOLD) {
          currentX = x2;
          autoStep = 2;
        } else if (elapsed < T3) {
          currentX = x2 + (x3 - x2) * easeInOutQuad((elapsed - T2_HOLD) / (T3 - T2_HOLD));
          autoStep = isUp ? 3 : 2;
        } else if (elapsed < T3_HOLD) {
          currentX = x3;
          autoStep = isUp ? 3 : 2;
        } else {
          const p4 = easeInOutQuad(Math.min(1, (elapsed - T3_HOLD) / (T4_END - T3_HOLD)));
          currentX = x3 + (padL + plotW - x3) * p4;
          autoStep = isUp ? 4 : 3;
        }

        if (!appState.isPaused && autoStep !== lastAutoStep) {
          lastAutoStep = autoStep;
          highlightStepButtons('.p5-step-btn', autoStep, stepTint);
          updateP5Tip(autoStep);
        }

        drawSoftGrid(ctx, padL, w - padR + 4, padT, plotH, theme, 3);
        drawSubtleCandles(ctx, ds, xForIdx, yForVal, currentX, Math.max(2.2, (plotW / ds.count) * 0.52), theme);
        drawAll4MAs(ctx, ptsMap, currentX, h, theme, 1.04);
        drawMovingTips(ctx, ptsMap, currentX, theme, elapsed < T4_END - 80, false);

        // ① 골든크로스 ▲ / 데드크로스 ▼ (정확한 교점)
        if (elapsed >= T1) {
          const a1 = Math.min(1, (elapsed - T1) / 340);
          drawCrossTriangleMarker(ctx, x1, y1, isUp ? 'golden' : 'dead', (elapsed - T1) / 1000, theme, 0.96, a1);
          if (elapsed < T2) {
            drawCalloutBadge(
              ctx,
              isUp ? '① 골든크로스 ▲ (첫 신호)' : '① 데드크로스 ▼ 발생',
              x1,
              y1,
              isUp ? 'below' : 'above',
              isUp ? COLORS.up : COLORS.down,
              w - padR + 8,
              h,
              theme,
              { fontSize: 11.8, height: 24, offset: 15, alpha: a1 }
            );
          }
        }

        // ② 60일선 돌파/이탈
        if (elapsed >= T2) {
          const a2 = Math.min(1, (elapsed - T2) / 340);
          drawPulseDot(ctx, x2, y2, COLORS.ma60, (elapsed - T2) / 1000, theme, 0.9, a2);
          if (elapsed < T3) {
            drawCalloutBadge(
              ctx,
              isUp ? '② 60일선 돌파 (첫 천장 통과)' : '② 60일선 아래로 이탈',
              x2,
              y2,
              isUp ? 'above' : 'below',
              COLORS.ma60,
              w - padR + 8,
              h,
              theme,
              { fontSize: 11.8, height: 24, offset: 14, alpha: a2 }
            );
          }
        }

        // ③ 120일선 돌파/이탈
        if (elapsed >= T3) {
          const a3 = Math.min(1, (elapsed - T3) / 340);
          drawPulseDot(ctx, x3, y3, COLORS.ma120, (elapsed - T3) / 1000, theme, 0.92, a3);
          if (elapsed < T3_HOLD + 350) {
            drawCalloutBadge(
              ctx,
              isUp ? '③ 120일선까지 모두 돌파!' : '② 120일선마저 이탈!',
              x3,
              y3,
              isUp ? 'above' : 'below',
              theme.neutralBadge,
              w - padR + 8,
              h,
              theme,
              { fontSize: 11.8, height: 24, offset: 14, alpha: a3 }
            );
          }
        }

        // ④ 정배열 완성 / ③ 역배열 굳어짐 (우측 4종 순서 배지 + 완성 강조)
        if (elapsed >= T3_HOLD + 350) {
          const a4 = easeOutCubic(Math.min(1, (elapsed - (T3_HOLD + 350)) / 550));
          const endRefX = currentX;
          const badgeItems = MA_META.map((m) => ({ ...m, y: getYAtX(ptsMap[m.key], endRefX) }));
          drawOrderedRightBadges(ctx, badgeItems, endRefX, w - padR + 6, padT, padT + plotH, theme, a4, false);

          drawCalloutBadge(
            ctx,
            isUp ? '④ 진짜 흐름 전환 완성! (5→20→60→120)' : '③ 내리는 흐름 굳어짐 (120→60→20→5)',
            xForIdx(62),
            isUp ? padT + 14 : h - 22,
            'center',
            isUp ? COLORS.up : COLORS.down,
            w - padR + 8,
            h,
            theme,
            { fontSize: 12, height: 26, noPointer: true, alpha: a4 }
          );
        }
      }];
    }

    /* ------------------------- PAGE 6: 실전 퀴즈 & 마지막 주의 ------------------------- */
    function renderPage6() {
      const { q1, q2, q3 } = appState.quizAnswers;
      const solved = (q1 ? 1 : 0) + (q2 ? 1 : 0) + (q3 ? 1 : 0);
      const correctCount = (q1 === '2' ? 1 : 0) + (q2 === '2' ? 1 : 0) + (q3 === '2' ? 1 : 0);

      pageViewport.innerHTML = `
        <div class="page-enter">
          <div class="quiz-top-row">
            <span class="section-kicker" style="background:var(--btn-primary-bg);color:var(--btn-primary-text);margin-bottom:0;">6단계 · 실전 퀴즈</span>
            <div class="quiz-status-wrap">
              <span class="quiz-score-label ${solved === 3 ? 'done' : ''}">
                ${solved === 3 ? `점수 ${correctCount} / 3` : `진행 ${solved} / 3`}
              </span>
              ${solved > 0 ? '<button type="button" id="btn-reset-quiz" class="btn-reset-quiz">↺ 다시 풀기</button>' : ''}
            </div>
          </div>
          <h2 class="page-heading">배열과 크로스, 함께 읽어 봐요</h2>

          <!-- ==================== 문제 1: 역배열 + 골든크로스 ==================== -->
          <article class="quiz-card">
            <p class="quiz-q-text">
              <span class="accent-warn">Q1.</span> 위에서 60·120일선이 내려오는 중에 골든크로스(▲)가 나왔어요. 어떻게 볼까요?
            </p>
            <!-- 라이트/다크모드 CSS 변수 실시간 연동 SVG 1 (교점 (200, 80)에 정확히 빨강 ▲) -->
            <div class="quiz-svg-box">
              <svg viewBox="0 0 340 138" role="img" aria-label="120일선과 60일선이 위에서 내려오는 역배열에서 5일선이 20일선을 위로 뚫은 차트">
                <line x1="12" y1="36" x2="294" y2="36" stroke="var(--border-main)" stroke-dasharray="3 4"/>
                <line x1="12" y1="70" x2="294" y2="70" stroke="var(--border-main)" stroke-dasharray="3 4"/>
                <line x1="12" y1="104" x2="294" y2="104" stroke="var(--border-main)" stroke-dasharray="3 4"/>

                <!-- 위쪽 60·120일선 천장 음영 -->
                <path d="M 14 16 L 292 36 L 292 56 L 14 34 Z" fill="#1E88E5" fill-opacity="0.11"/>

                <!-- 120일(회청), 60일(보라), 20일(초록), 5일(주황) -->
                <path d="M 14 16 L 292 36" fill="none" stroke="#64748B" stroke-width="3" stroke-linecap="round"/>
                <path d="M 14 34 L 292 56" fill="none" stroke="#8B5CF6" stroke-width="3" stroke-linecap="round"/>
                <path d="M 14 62 Q 110 72, 200 80 T 292 84" fill="none" stroke="#10B981" stroke-width="3.2" stroke-linecap="round"/>
                <!-- 5일선: (200, 80)에서 정확히 20일선과 교차해 위로 통과하지만 60일선(y≈54) 아래 유지 -->
                <path d="M 14 84 Q 95 112, 155 104 L 200 80 Q 236 62, 276 62" fill="none" stroke="#F59E0B" stroke-width="3.5" stroke-linecap="round"/>

                <!-- 정확한 교점 (200, 80)에 빨강 ▲ + 링 -->
                <circle cx="200" cy="80" r="12" fill="#E53935" fill-opacity="0.18" stroke="#E53935" stroke-width="1.6"/>
                <polygon points="200,72 207,85 193,85" fill="#E53935" stroke="var(--bg-card)" stroke-width="1.6" stroke-linejoin="round"/>

                <!-- 우측 4개 선 배지 -->
                <rect x="298" y="27" width="32" height="17" rx="8.5" fill="#64748B"/>
                <text x="314" y="39" text-anchor="middle" fill="#FFFFFF" font-size="10.2" font-weight="800">120</text>
                <rect x="298" y="47" width="32" height="17" rx="8.5" fill="#8B5CF6"/>
                <text x="314" y="59" text-anchor="middle" fill="#FFFFFF" font-size="10.2" font-weight="800">60</text>
                <rect x="298" y="66" width="32" height="17" rx="8.5" fill="#F59E0B"/>
                <text x="314" y="78" text-anchor="middle" fill="#FFFFFF" font-size="10.2" font-weight="800">5</text>
                <rect x="298" y="86" width="32" height="17" rx="8.5" fill="#10B981"/>
                <text x="314" y="98" text-anchor="middle" fill="#FFFFFF" font-size="10.2" font-weight="800">20</text>
              </svg>
            </div>
            <div class="quiz-options">
              ${[
                { id: '1', text: '① 골든크로스니까 무조건 지금 바로 사요.' },
                { id: '2', text: '② 잠깐 반등일 수 있으니 위쪽 60일선을 넘는지 지켜봐요.' },
                { id: '3', text: '③ 정배열이 완성된 가장 힘 있는 상승 신호예요.' }
              ].map((opt) => {
                let cls = '';
                if (q1 === opt.id) cls = opt.id === '2' ? 'correct' : 'wrong';
                else if (q1 && opt.id === '2') cls = 'reveal-correct';
                return `<button type="button" data-quiz="q1" data-choice="${opt.id}" class="quiz-opt-btn ${cls}">${opt.text}</button>`;
              }).join('')}
            </div>
            ${q1 ? `
              <div class="quiz-feedback ${q1 === '2' ? 'tint-ok' : 'tint-up'}">
                ${q1 === '2'
                  ? '<strong>정답이에요! 👏</strong> 역배열에서 나온 골든크로스는 위에 있는 <strong>60·120일선이 천장처럼 누를 수 있어요.</strong> 잠깐 반등인지, 천장을 넘는지 지켜보는 게 좋아요.'
                  : '<strong>아쉬워요, 정답은 ②번이에요!</strong> 골든크로스(▲)가 나왔어도 위에서 60·120일선이 내려오는 역배열이에요. 60일선 천장을 넘는지 먼저 지켜봐야 해요.'}
              </div>
            ` : ''}
          </article>

          <!-- ==================== 문제 2: 정배열 + 데드크로스 ==================== -->
          <article class="quiz-card">
            <p class="quiz-q-text">
              <span class="accent-ok">Q2.</span> 정배열 흐름에서 데드크로스(▼)가 나왔어요. 어떻게 볼까요?
            </p>
            <!-- 라이트/다크모드 CSS 변수 실시간 연동 SVG 2 (교점 (184, 58)에 정확히 파랑 ▼) -->
            <div class="quiz-svg-box">
              <svg viewBox="0 0 340 138" role="img" aria-label="60일선과 120일선이 아래에서 받쳐 주는 정배열에서 5일선이 20일선을 아래로 뚫었지만 60일선 바로 위에서 버티는 차트">
                <line x1="12" y1="36" x2="294" y2="36" stroke="var(--border-main)" stroke-dasharray="3 4"/>
                <line x1="12" y1="70" x2="294" y2="70" stroke="var(--border-main)" stroke-dasharray="3 4"/>
                <line x1="12" y1="104" x2="294" y2="104" stroke="var(--border-main)" stroke-dasharray="3 4"/>

                <!-- 아래쪽 60·120일선 바닥 음영 -->
                <path d="M 14 104 L 292 84 L 292 104 L 14 122 Z" fill="#10B981" fill-opacity="0.12"/>

                <!-- 120일(회청), 60일(보라), 20일(초록), 5일(주황) -->
                <path d="M 14 122 L 292 104" fill="none" stroke="#64748B" stroke-width="3" stroke-linecap="round"/>
                <path d="M 14 104 L 292 84" fill="none" stroke="#8B5CF6" stroke-width="3" stroke-linecap="round"/>
                <path d="M 14 78 Q 105 64, 184 58 T 292 54" fill="none" stroke="#10B981" stroke-width="3.2" stroke-linecap="round"/>
                <!-- 5일선: (184, 58)에서 정확히 20일선과 교차 후 60일선(y≈88) 바로 위 (232, 76)에서 버티며 다시 고개를 듦 -->
                <path d="M 14 54 Q 95 28, 148 36 L 184 58 Q 222 80, 246 74 Q 270 68, 290 60" fill="none" stroke="#F59E0B" stroke-width="3.5" stroke-linecap="round"/>

                <!-- 정확한 교점 (184, 58)에 파랑 ▼ + 링 -->
                <circle cx="184" cy="58" r="12" fill="#1E88E5" fill-opacity="0.18" stroke="#1E88E5" stroke-width="1.6"/>
                <polygon points="184,66 191,53 177,53" fill="#1E88E5" stroke="var(--bg-card)" stroke-width="1.6" stroke-linejoin="round"/>

                <!-- 60일선 위 버팀 강조 -->
                <circle cx="238" cy="76" r="8" fill="#10B981" fill-opacity="0.22" stroke="#10B981" stroke-width="1.6" stroke-dasharray="3 2"/>

                <!-- 우측 4개 선 배지 -->
                <rect x="298" y="39" width="32" height="17" rx="8.5" fill="#10B981"/>
                <text x="314" y="51" text-anchor="middle" fill="#FFFFFF" font-size="10.2" font-weight="800">20</text>
                <rect x="298" y="59" width="32" height="17" rx="8.5" fill="#F59E0B"/>
                <text x="314" y="71" text-anchor="middle" fill="#FFFFFF" font-size="10.2" font-weight="800">5</text>
                <rect x="298" y="79" width="32" height="17" rx="8.5" fill="#8B5CF6"/>
                <text x="314" y="91" text-anchor="middle" fill="#FFFFFF" font-size="10.2" font-weight="800">60</text>
                <rect x="298" y="99" width="32" height="17" rx="8.5" fill="#64748B"/>
                <text x="314" y="111" text-anchor="middle" fill="#FFFFFF" font-size="10.2" font-weight="800">120</text>
              </svg>
            </div>
            <div class="quiz-options">
              ${[
                { id: '1', text: '① 데드크로스니까 무조건 내리는 흐름으로 끝났어요.' },
                { id: '2', text: '② 잠시 쉬어가는 중(눌림목)일 수 있어요. 20·60일선 근처에서 버티는지 봐요.' },
                { id: '3', text: '③ 흐름과 신호가 모두 아래쪽이라 가장 약한 신호예요.' }
              ].map((opt) => {
                let cls = '';
                if (q2 === opt.id) cls = opt.id === '2' ? 'correct' : 'wrong';
                else if (q2 && opt.id === '2') cls = 'reveal-correct';
                return `<button type="button" data-quiz="q2" data-choice="${opt.id}" class="quiz-opt-btn ${cls}">${opt.text}</button>`;
              }).join('')}
            </div>
            ${q2 ? `
              <div class="quiz-feedback ${q2 === '2' ? 'tint-ok' : 'tint-up'}">
                ${q2 === '2'
                  ? '<strong>정확해요! 👏</strong> 60·120일선이 아래에서 받쳐 주는 정배열에서는 데드크로스가 나와도 <strong>잠시 쉬어가는 눌림목</strong>일 수 있어요. 20·60일선 근처에서 버티는지 먼저 확인해요.'
                  : '<strong>아쉬워요, 정답은 ②번이에요!</strong> 큰 흐름이 오르는 판(정배열)이므로 데드크로스만 보고 무조건 끝났다고 단정하지 말고, 20·60일선에서 버티는지 살펴봐요.'}
              </div>
            ` : ''}
          </article>

          <!-- ==================== 문제 3: 진짜 흐름 전환 ==================== -->
          <article class="quiz-card">
            <p class="quiz-q-text">
              <span class="accent-up">Q3.</span> 내리던 흐름이 진짜로 오르는 흐름으로 바뀌었다고 보려면 어떤 모습이 좋을까요?
            </p>
            <!-- 라이트/다크모드 CSS 변수 실시간 연동 SVG 3 (역배열 -> 교점 (104, 96) 빨강 ▲ -> 60·120 돌파 -> 5→20→60→120 정배열 완성) -->
            <div class="quiz-svg-box">
              <svg viewBox="0 0 340 138" role="img" aria-label="역배열에서 골든크로스 후 60일선과 120일선을 차례로 넘어 5 20 60 120 정배열로 풀리는 흐름 차트">
                <line x1="12" y1="36" x2="294" y2="36" stroke="var(--border-main)" stroke-dasharray="3 4"/>
                <line x1="12" y1="70" x2="294" y2="70" stroke="var(--border-main)" stroke-dasharray="3 4"/>
                <line x1="12" y1="104" x2="294" y2="104" stroke="var(--border-main)" stroke-dasharray="3 4"/>

                <!-- 120일선(회청): 왼쪽 맨 위(y=40) -> 서서히 평평 -> 오른쪽 맨 아래(y=96) -->
                <path d="M 14 40 Q 120 68, 290 96" fill="none" stroke="#64748B" stroke-width="3" stroke-linecap="round"/>
                <!-- 60일선(보라): 왼쪽 두번째(y=58) -> 오른쪽 세번째(y=74) -->
                <path d="M 14 58 Q 120 84, 185 84 T 290 74" fill="none" stroke="#8B5CF6" stroke-width="3" stroke-linecap="round"/>
                <!-- 20일선(초록): 왼쪽 세번째(y=82) -> (104, 96)에서 5일선과 교차 -> 오른쪽 두번째(y=48) -->
                <path d="M 14 82 Q 62 98, 104 96 Q 178 88, 290 48" fill="none" stroke="#10B981" stroke-width="3.2" stroke-linecap="round"/>
                <!-- 5일선(주황): 왼쪽 맨 아래(y=106) -> (104, 96) 정확히 돌파 -> 60·120 통과 -> 오른쪽 맨 위(y=22) -->
                <path d="M 14 106 Q 64 118, 104 96 Q 158 64, 212 42 T 290 22" fill="none" stroke="#F59E0B" stroke-width="3.5" stroke-linecap="round"/>

                <!-- 정확한 교점 (104, 96)에 빨강 ▲ -->
                <circle cx="104" cy="96" r="10.5" fill="#E53935" fill-opacity="0.18" stroke="#E53935" stroke-width="1.5"/>
                <polygon points="104,89 110.5,100 97.5,100" fill="#E53935" stroke="var(--bg-card)" stroke-width="1.4" stroke-linejoin="round"/>

                <!-- 우측 5->20->60->120 정배열 배지 -->
                <rect x="298" y="13" width="32" height="17" rx="8.5" fill="#F59E0B"/>
                <text x="314" y="25" text-anchor="middle" fill="#FFFFFF" font-size="10.2" font-weight="800">5</text>
                <rect x="298" y="39" width="32" height="17" rx="8.5" fill="#10B981"/>
                <text x="314" y="51" text-anchor="middle" fill="#FFFFFF" font-size="10.2" font-weight="800">20</text>
                <rect x="298" y="65" width="32" height="17" rx="8.5" fill="#8B5CF6"/>
                <text x="314" y="77" text-anchor="middle" fill="#FFFFFF" font-size="10.2" font-weight="800">60</text>
                <rect x="298" y="88" width="32" height="17" rx="8.5" fill="#64748B"/>
                <text x="314" y="100" text-anchor="middle" fill="#FFFFFF" font-size="10.2" font-weight="800">120</text>
              </svg>
            </div>
            <div class="quiz-options">
              ${[
                { id: '1', text: '① 역배열에서 골든크로스가 딱 한 번 나오자마자 바로 믿어요.' },
                { id: '2', text: '② 골든크로스 뒤에 선들이 차례로 5→20→60→120 정배열로 풀릴 때예요.' },
                { id: '3', text: '③ 선들이 방향 없이 서로 뒤엉켜 있을 때예요.' }
              ].map((opt) => {
                let cls = '';
                if (q3 === opt.id) cls = opt.id === '2' ? 'correct' : 'wrong';
                else if (q3 && opt.id === '2') cls = 'reveal-correct';
                return `<button type="button" data-quiz="q3" data-choice="${opt.id}" class="quiz-opt-btn ${cls}">${opt.text}</button>`;
              }).join('')}
            </div>
            ${q3 ? `
              <div class="quiz-feedback ${q3 === '2' ? 'tint-ok' : 'tint-up'}">
                ${q3 === '2'
                  ? '<strong>완벽해요! 👏</strong> 골든크로스는 첫 출발 신호일 뿐이에요. 그 뒤에 60일선·120일선까지 넘어 <strong>5→20→60→120 정배열로 풀릴 때</strong> 진짜 흐름 전환으로 봐요.'
                  : '<strong>아쉬워요, 정답은 ②번이에요!</strong> 골든크로스 한 번만으로는 아직 부족하고, 선들이 차례로 <strong>5→20→60→120 정배열로 풀릴 때</strong> 진짜로 흐름이 바뀐 거예요.'}
              </div>
            ` : ''}
          </article>

          <!-- ==================== 마지막 주의 · 꼭 기억해요 ==================== -->
          <section class="summary-card">
            <h3 class="summary-head">
              <span class="summary-check-icon">✓</span>
              <span>마지막 주의 · 꼭 기억해요</span>
            </h3>
            <ol class="summary-list">
              <li>
                <span class="summary-num">1</span>
                <span><strong style="color:#FFFFFF;">배열로 큰 흐름을 먼저 보고</strong>, 크로스가 같은 방향인지 확인해요.</span>
              </li>
              <li>
                <span class="summary-num">2</span>
                <span><strong style="color:#FFFFFF;">평균선은 지난 가격으로 만들어서 늘 조금 늦게 따라와요.</strong> 신호가 나와도 이미 많이 움직인 뒤일 수 있어요.</span>
              </li>
              <li>
                <span class="summary-num">3</span>
                <span><strong style="color:#FFFFFF;">이 가이드는 신호를 얼마나 믿을지 정하는 법</strong>이지, 지금 사라·팔라는 뜻이 아니에요.</span>
              </li>
            </ol>
          </section>
        </div>
      `;

      pageViewport.querySelectorAll('.quiz-opt-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          appState.quizAnswers[btn.dataset.quiz] = btn.dataset.choice;
          renderPage6();
        });
      });

      const resetBtn = $id('btn-reset-quiz');
      if (resetBtn) {
        resetBtn.addEventListener('click', () => {
          appState.quizAnswers = { q1: null, q2: null, q3: null };
          renderPage6();
          showToast('퀴즈를 처음부터 다시 풀 수 있어요');
        });
      }

      appState.activeRenderers = [];
    }

    /**
     * ============================================================================
     * 7. 상단 탭 · 하단 내비게이션 · 스와이프 · 키보드 · 딥링크 제어
     * ============================================================================
     */
    function renderTopNavAndFooter() {
      pillNav.innerHTML = PAGES_META.map((p) => {
        const active = p.id === appState.currentPage;
        return `<button type="button" data-page="${p.id}" class="nav-pill ${active ? 'active' : ''}" aria-current="${active ? 'page' : 'false'}">${p.pill}</button>`;
      }).join('');

      pillNav.querySelectorAll('.nav-pill').forEach((btn) => {
        btn.addEventListener('click', () => goToPage(parseInt(btn.dataset.page, 10)));
      });

      const activePill = pillNav.querySelector(`[data-page="${appState.currentPage}"]`);
      if (activePill) {
        activePill.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
      }

      footerPageCounter.textContent = `${appState.currentPage} / 6`;
      btnPrev.disabled = appState.currentPage <= 1;
      btnNextLabel.textContent = appState.currentPage === 6 ? '1단계로 ↺' : '다음 ▶';
    }

    function mountCurrentPage() {
      stopAnimation();
      detachResizeObserver();
      appState.activeRenderers = [];
      appState.freezeKeyActive = false;
      renderTopNavAndFooter();

      try {
        switch (appState.currentPage) {
          case 1: renderPage1(); break;
          case 2: renderPage2(); break;
          case 3: renderPage3(); break;
          case 4: renderPage4(); break;
          case 5: renderPage5(); break;
          case 6: renderPage6(); break;
        }
        observeActiveCanvases();
        if (appState.activeRenderers.length > 0) {
          startAnimation(0);
        }
      } catch (err) {
        console.error('페이지 렌더링 오류:', err);
      }
    }

    function goToPage(pageNum) {
      const target = Math.max(1, Math.min(6, pageNum));
      if (target === appState.currentPage) return;
      appState.currentPage = target;
      appState.p2Step = 0;
      appState.p4Step = 0;
      appState.p5Step = 0;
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

    // 키보드 좌우 화살표 이동
    on(window, 'keydown', (e) => {
      if (e.key === 'ArrowRight' && appState.currentPage < 6) goToPage(appState.currentPage + 1);
      else if (e.key === 'ArrowLeft' && appState.currentPage > 1) goToPage(appState.currentPage - 1);
    });

    // 터치 좌우 스와이프 이동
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

    on(window, 'resize', () => {
      renderCurrentFrameImmediately();
    });

    btnCloseModal.addEventListener('click', () => onClose());

    mountCurrentPage();
  
  return () => {
    stopAnimation();
    if (toastTimer) clearTimeout(toastTimer);
    cleanups.forEach((fn) => fn());
    root.innerHTML = '';
  };
}
