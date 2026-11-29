/* eslint-disable */
// 원본: 제미나이가 만든 「수평 지지·저항 & 매물대」 6단계 가이드(HTML)를 앱 팝업 안에서 돌도록 옮긴 것.
// 그림·문구는 원본 그대로. 바꾼 점: root 안에서만 DOM 을 찾고, 자체 밝게/어둡게 버튼 대신 앱의
// <html class="dark"> 를 따르며(바뀌면 그림도 다시 그림), 닫으면 애니메이션·이벤트를 모두 정리한다.

/**
 * @param {HTMLElement} root
 * @param {{ onClose: () => void }} opts
 * @returns {() => void} 정리 함수
 */
export function mountSrGuide(root, { onClose }) {
  root.innerHTML = `<div class="popup-shell" id="app-modal" role="dialog" aria-labelledby="modal-main-title">
    <!-- 알림 토스트 (alert 미사용) -->
    <div id="toast-banner" class="toast-banner" aria-live="polite">안내</div>

    <!-- ================================================================
         1. 상단 헤더 & 6단계 탭 바
         ================================================================ -->
    <header class="popup-header">
      <div class="header-top">
        <div class="header-title-wrap">
          <div class="header-meta-row">
            <span class="badge-help">차트 도움말 · 3/9</span>
            <span class="badge-page-num" id="page-counter-badge">1 / 6</span>
          </div>
          <h1 class="modal-title" id="modal-main-title">수평 지지·저항 &amp; 매물대</h1>
        </div>

        <div class="header-actions">
          <button type="button" id="btn-close-modal" class="btn-close" aria-label="도움말 닫기">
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
         2. 동적 페이지 본문 영역 (터치 스와이프 지원)
         ================================================================ -->
    <section class="page-viewport" id="page-viewport"></section>

    <!-- ================================================================
         3. 하단 고정 내비게이션 (도트 + 이전/다음 버튼)
         ================================================================ -->
    <footer class="popup-footer">
      <div class="footer-dots" id="footer-dots" aria-hidden="true"></div>
      <div class="footer-nav-row">
        <button type="button" id="btn-prev" class="nav-btn prev">
          <span>◀ 이전</span>
        </button>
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
     * 1. 한국 주식 고정 색상 상수 (절대 변경 금지)
     *    - 상승·양봉·지지선(바닥 반등): #E53935 (빨강)
     *    - 하락·음봉·저항선(천장 막힘): #1E88E5 (파랑)
     *    - 보합·일반 매물대: #6B7280 (회색)
     *    - 최다 매물대 강조: #F59E0B (주황)
     * ============================================================================
     */
    const COLORS = {
      up: '#E53935',
      down: '#1E88E5',
      gray: '#6B7280',
      orange: '#F59E0B',
      ok: '#10B981'
    };

    const THEME_STORAGE_KEY = 'chart_guide_theme';

    const PAGES_META = [
      { id: 1, pill: '1. 지지·저항' },
      { id: 2, pill: '2. 매물대' },
      { id: 3, pill: '3. 역할 전환' },
      { id: 4, pill: '4. 분할 대응' },
      { id: 5, pill: '5. 속임수 주의' },
      { id: 6, pill: '6. 실전 퀴즈' }
    ];

    function isDarkMode() {
      return document.documentElement.classList.contains('dark');
    }

    /**
     * 현재 라이트/다크 테마에 따른 Canvas 드로잉 팔레트 반환
     * - 테마 전환 시 애니메이션을 초기화하지 않고 즉시 이 팔레트로 재렌더링
     */
    function getCanvasTheme() {
      const dark = isDarkMode();
      return {
        dark,
        bg: dark ? '#0F172A' : '#F8FAFC',
        grid: dark ? 'rgba(148, 163, 184, 0.16)' : '#E2E8F0',
        divider: dark ? '#26344B' : '#CBD5E1',
        textMain: dark ? '#F8FAFC' : '#0F172A',
        textMuted: dark ? '#94A3B8' : '#64748B',
        dotStroke: dark ? '#0F172A' : '#F8FAFC',
        badgeShadow: dark ? 'rgba(0, 0, 0, 0.55)' : 'rgba(15, 23, 42, 0.16)',

        // 캔들 투명도 (진행 전 미래 캔들은 매우 연하게 가이드만, 지나간 캔들은 선명하게)
        candleFutureAlpha: dark ? 0.11 : 0.08,

        // 매물대 막대 & 주황 띠 색상
        vpBarNormal: dark ? 'rgba(148, 163, 184, 0.34)' : 'rgba(107, 114, 128, 0.28)',
        vpBarNormalStroke: dark ? 'rgba(148, 163, 184, 0.50)' : 'rgba(107, 114, 128, 0.40)',
        vpBarPeak: '#F59E0B',
        vpZoneTint: dark ? 'rgba(245, 158, 11, 0.15)' : 'rgba(245, 158, 11, 0.12)',
        vpZoneBorder: dark ? 'rgba(245, 158, 11, 0.42)' : 'rgba(245, 158, 11, 0.36)',

        // 거래량 막대 색상
        volFuture: dark ? 'rgba(148, 163, 184, 0.16)' : '#E2E8F0',
        volUpNormal: dark ? 'rgba(229, 57, 53, 0.50)' : 'rgba(229, 57, 53, 0.38)',
        volDownNormal: dark ? 'rgba(30, 136, 229, 0.50)' : 'rgba(30, 136, 229, 0.38)',
        volWeak: dark ? 'rgba(148, 163, 184, 0.46)' : 'rgba(107, 114, 128, 0.45)',

        // 수평선 라벨 배경
        linePillBg: dark ? 'rgba(15, 23, 42, 0.92)' : 'rgba(255, 255, 255, 0.95)',
        watchShade: dark ? 'rgba(148, 163, 184, 0.12)' : 'rgba(100, 116, 139, 0.10)',
        neutralBadge: dark ? '#334155' : '#475569'
      };
    }

    /**
     * ============================================================================
     * 2. 페이지별 정밀 합성 OHLC 캔들 · 거래량 · 매물대 데이터셋 생성기
     *    - 모든 터치 포인트(부딪힘/버팀/돌파/속임수 꼬리)가 목표 수평선에 정확히 맞닿음
     *    - 실제 종목명·가격(원)·날짜는 절대 표시하지 않음
     * ============================================================================
     */
    function buildCandlesFromPath(closes, options = {}) {
      const {
        seed = 1,
        wickUp = 2.0,
        wickDn = 2.0,
        overrides = {},
        volumes = null
      } = options;

      const uPat = [1.0, 0.7, 1.3, 0.85, 1.15, 0.75, 1.25, 0.9];
      const lPat = [0.85, 1.2, 0.75, 1.1, 0.9, 1.3, 0.8, 1.05];

      return closes.map((close, i) => {
        const prev = i === 0 ? close - 1.8 : closes[i - 1];
        let open = prev + (close >= prev ? -0.3 : 0.3);
        if (Math.abs(close - open) < 1.1) {
          open = close + (close >= prev ? -1.4 : 1.4);
        }
        let isUp = close >= open;
        let high = Math.max(open, close) + wickUp * uPat[(i + seed) % uPat.length];
        let low = Math.min(open, close) - wickDn * lPat[(i + seed * 2) % lPat.length];
        let vol = volumes && volumes[i] !== undefined ? volumes[i] : 26 + ((i * 11 + seed * 7) % 18);

        if (overrides[i]) {
          const ov = overrides[i];
          if (ov.open !== undefined) open = ov.open;
          if (ov.close !== undefined) close = ov.close;
          if (ov.high !== undefined) high = ov.high;
          if (ov.low !== undefined) low = ov.low;
          if (ov.vol !== undefined) vol = ov.vol;
          isUp = close >= open;
        }

        // 고가/저가 정합성 보장
        high = Math.max(high, open, close);
        low = Math.min(low, open, close);

        return { index: i, open, close, high, low, isUp, vol };
      });
    }

    const DATASETS = (() => {
      // ------------------------------------------------------------------------
      // [Page 1A] 저항선(천장 = 74): 정확히 3번(index 5, 13, 21) 같은 천장에 부딪힘
      // ------------------------------------------------------------------------
      const p1ResLevel = 74;
      const p1ResCloses = [
        44, 49, 55, 62, 68, 72.5, 64, 57, 52, 50,
        56, 63, 69, 72.8, 63, 55, 48, 52, 59, 66,
        71, 72.6, 62, 53, 46, 41
      ];
      const p1ResCandles = buildCandlesFromPath(p1ResCloses, {
        seed: 1,
        overrides: {
          5:  { open: 68.5, close: 71.5, high: p1ResLevel, low: 67.5 },
          6:  { open: 71.0, close: 64.0, high: 72.0, low: 62.5 },
          13: { open: 69.0, close: 72.0, high: p1ResLevel, low: 68.0 },
          14: { open: 71.5, close: 63.0, high: 72.5, low: 61.5 },
          21: { open: 70.0, close: 71.8, high: p1ResLevel, low: 69.0 },
          22: { open: 71.2, close: 61.5, high: 72.0, low: 60.0 }
        }
      });

      // ------------------------------------------------------------------------
      // [Page 1B] 지지선(바닥 = 28): 정확히 3번(index 5, 13, 21) 같은 바닥에서 버팀
      // ------------------------------------------------------------------------
      const p1SupLevel = 28;
      const p1SupCloses = p1ResCloses.map((v) => 102 - v);
      const p1SupCandles = buildCandlesFromPath(p1SupCloses, {
        seed: 2,
        overrides: {
          5:  { open: 33.5, close: 30.5, high: 34.5, low: p1SupLevel },
          6:  { open: 31.0, close: 38.0, high: 39.5, low: 30.0 },
          13: { open: 33.0, close: 30.0, high: 34.0, low: p1SupLevel },
          14: { open: 30.5, close: 39.0, high: 40.5, low: 29.5 },
          21: { open: 32.0, close: 30.2, high: 33.0, low: p1SupLevel },
          22: { open: 30.8, close: 40.5, high: 42.0, low: 30.0 }
        }
      });

      // ------------------------------------------------------------------------
      // [Page 2A] 위에 매물대 (천장 역할): 주황 피크 구간 = 68~76 (중심 72)
      // ------------------------------------------------------------------------
      const p2TopBins = [
        { lo: 16, hi: 24, weight: 0.22 },
        { lo: 24, hi: 32, weight: 0.34 },
        { lo: 32, hi: 40, weight: 0.28 },
        { lo: 40, hi: 48, weight: 0.44 },
        { lo: 48, hi: 56, weight: 0.38 },
        { lo: 56, hi: 64, weight: 0.50 },
        { lo: 64, hi: 72, weight: 0.68, nearPeak: true },
        { lo: 72, hi: 80, weight: 1.00, isPeak: true }, // 최다 매물대(주황)
        { lo: 80, hi: 88, weight: 0.46 },
        { lo: 88, hi: 96, weight: 0.20 }
      ];
      const p2TopCandles = buildCandlesFromPath(
        [30, 34, 38, 36, 41, 46, 51, 56, 61, 66, 71, 74.5, 73.2, 67, 60, 53, 47, 43],
        {
          seed: 3,
          overrides: {
            11: { open: 70.0, close: 74.0, high: 76.8, low: 69.0 }, // 주황 매물대 진입
            12: { open: 74.2, close: 72.0, high: 77.2, low: 70.8 }, // 멈칫 후 윗꼬리
            13: { open: 71.8, close: 64.5, high: 72.5, low: 63.0 }  // 매도 쏟아짐
          }
        }
      );

      // ------------------------------------------------------------------------
      // [Page 2B] 아래에 매물대 (바닥 역할): 주황 피크 구간 = 24~32 (중심 28)
      // ------------------------------------------------------------------------
      const p2BotBins = [
        { lo: 16, hi: 24, weight: 0.36 },
        { lo: 24, hi: 32, weight: 1.00, isPeak: true }, // 최다 매물대(주황)
        { lo: 32, hi: 40, weight: 0.64, nearPeak: true },
        { lo: 40, hi: 48, weight: 0.42 },
        { lo: 48, hi: 56, weight: 0.36 },
        { lo: 56, hi: 64, weight: 0.46 },
        { lo: 64, hi: 72, weight: 0.32 },
        { lo: 72, hi: 80, weight: 0.28 },
        { lo: 80, hi: 88, weight: 0.22 },
        { lo: 88, hi: 96, weight: 0.16 }
      ];
      const p2BotCandles = buildCandlesFromPath(
        [78, 74, 70, 72, 66, 60, 54, 48, 42, 36, 31, 28.5, 29.8, 36, 44, 51, 58, 63],
        {
          seed: 4,
          overrides: {
            11: { open: 32.0, close: 28.5, high: 33.0, low: 25.8 }, // 주황 매물대 도달
            12: { open: 28.2, close: 31.2, high: 32.5, low: 25.6 }, // 받쳐주는 매수
            13: { open: 31.5, close: 39.0, high: 40.5, low: 30.8 }  // 반등!
          }
        }
      );

      // ------------------------------------------------------------------------
      // [Page 3A] 천장 → 바닥 변신 (기준선 = 54)
      // - ① 4, 10번 봉 천장 막힘 / ② 14번 봉 거래량 2.5배 장대양봉 돌파 / ③ 19번 봉 새 바닥 지지 반등
      // ------------------------------------------------------------------------
      const p3UpLevel = 54;
      const p3UpCandles = buildCandlesFromPath(
        [32, 37, 43, 49, 52.5, 45, 39, 41, 46, 50, 52.8, 47, 49, 52, 66, 72, 74, 67, 60, 56, 63, 71, 78, 84],
        {
          seed: 5,
          volumes: [24, 28, 30, 32, 34, 26, 22, 24, 27, 30, 33, 25, 34, 44, 96, 78, 52, 34, 30, 48, 62, 66, 60, 58],
          overrides: {
            4:  { open: 49.0, close: 52.2, high: p3UpLevel, low: 48.0 },
            10: { open: 50.0, close: 52.5, high: p3UpLevel, low: 49.0 },
            14: { open: 51.5, close: 66.5, high: 68.5, low: 50.8, vol: 98 }, // 거래량 폭발 돌파!
            19: { open: 58.0, close: 56.8, high: 59.5, low: p3UpLevel + 0.2, vol: 52 }, // 새 바닥 터치
            20: { open: 57.0, close: 65.0, high: 66.5, low: 56.0, vol: 66 } // 재상승
          }
        }
      );

      // ------------------------------------------------------------------------
      // [Page 3B] 바닥 → 천장 변신 (기준선 = 50)
      // - ① 4, 10번 봉 바닥 버팀 / ② 14번 봉 거래량 증가 음봉 이탈 / ③ 19번 봉 새 천장 충돌 하락
      // ------------------------------------------------------------------------
      const p3DnLevel = 50;
      const p3DnCandles = buildCandlesFromPath(
        [72, 67, 61, 55, 51.5, 59, 65, 63, 58, 54, 51.2, 57, 55, 52, 38, 32, 30, 37, 44, 48, 41, 33, 26, 20],
        {
          seed: 6,
          volumes: [24, 26, 28, 31, 34, 27, 23, 24, 27, 30, 33, 26, 32, 42, 94, 76, 50, 34, 32, 46, 62, 65, 58, 54],
          overrides: {
            4:  { open: 55.0, close: 51.8, high: 56.0, low: p3DnLevel },
            10: { open: 54.0, close: 51.5, high: 55.0, low: p3DnLevel },
            14: { open: 52.5, close: 37.5, high: 53.2, low: 35.8, vol: 96 }, // 바닥 무너짐!
            19: { open: 45.0, close: 47.2, high: p3DnLevel - 0.2, low: 44.0, vol: 48 }, // 새 천장 충돌
            20: { open: 47.0, close: 39.0, high: 48.0, low: 37.5, vol: 64 } // 재하락
          }
        }
      );

      // ------------------------------------------------------------------------
      // [Page 4] 분할 대응 종합 차트 (바닥 = 28, 천장 = 72, 천장 부근 주황 매물대)
      // ------------------------------------------------------------------------
      const p4Sup = 28;
      const p4Res = 72;
      const p4Bins = [
        { lo: 16, hi: 24, weight: 0.25 },
        { lo: 24, hi: 32, weight: 0.56 }, // 바닥 부근 보조 매물대
        { lo: 32, hi: 40, weight: 0.30 },
        { lo: 40, hi: 48, weight: 0.36 },
        { lo: 48, hi: 56, weight: 0.40 },
        { lo: 56, hi: 64, weight: 0.54 },
        { lo: 64, hi: 72, weight: 0.72, nearPeak: true },
        { lo: 72, hi: 80, weight: 1.00, isPeak: true }, // 천장 부근 최다 매물대(주황)
        { lo: 80, hi: 88, weight: 0.32 }
      ];
      const p4Candles = buildCandlesFromPath(
        [52, 44, 36, 30.5, 34, 41, 49, 57, 65, 70.5, 63, 55, 46, 38, 30.5, 36, 44, 53, 62, 69.5, 70.5],
        {
          seed: 7,
          overrides: {
            3:  { open: 35.0, close: 31.2, high: 36.0, low: p4Sup },       // 첫 바닥
            9:  { open: 66.0, close: 70.2, high: p4Res, low: 65.0 },       // 첫 천장
            14: { open: 35.0, close: 31.8, high: 36.0, low: p4Sup + 0.2 }, // ① 바닥 버팀 확인!
            15: { open: 32.0, close: 39.0, high: 40.5, low: 31.2 },        // 양봉 반등
            19: { open: 64.0, close: 70.2, high: p4Res + 0.4, low: 63.0 }, // ② 천장·매물대 도달
            20: { open: 70.2, close: 69.8, high: p4Res + 1.2, low: 67.5 }  // ③ 방향 확인 구간
          }
        }
      );

      // ------------------------------------------------------------------------
      // [Page 5A] 속임수 돌파 (천장 = 62): 꼬리만 위로 삐죽 + 거래량 미미 -> 다시 급락
      // ------------------------------------------------------------------------
      const p5ResLevel = 62;
      const p5FakeCandles = buildCandlesFromPath(
        [36, 42, 49, 56, 60.5, 53, 47, 50, 55, 59, 60.8, 56, 59, 59.5, 52, 45, 39, 34, 30],
        {
          seed: 8,
          volumes: [28, 30, 32, 34, 36, 26, 24, 26, 28, 30, 32, 24, 22, 23, 38, 42, 36, 32, 30],
          overrides: {
            4:  { open: 56.5, close: 60.2, high: p5ResLevel, low: 55.5 },
            10: { open: 57.5, close: 60.5, high: p5ResLevel, low: 56.5 },
            13: { open: 58.5, close: 59.8, high: 76.5, low: 57.2, vol: 22 }, // 긴 윗꼬리 + 거래량 부족!
            14: { open: 59.2, close: 50.5, high: 60.5, low: 49.0, vol: 42 }  // 다시 밀려 내려옴
          }
        }
      );

      // ------------------------------------------------------------------------
      // [Page 5B] 진짜 돌파 (천장 = 62): 몸통 전체 확실히 돌파 마감 + 빨간 거래량 폭발
      // ------------------------------------------------------------------------
      const p5RealCandles = buildCandlesFromPath(
        [36, 42, 49, 56, 60.5, 53, 47, 50, 55, 59, 60.8, 56, 59, 73.5, 78, 82, 85, 88, 90],
        {
          seed: 9,
          volumes: [28, 30, 32, 34, 36, 26, 24, 26, 28, 30, 32, 26, 38, 96, 80, 66, 58, 54, 52],
          overrides: {
            4:  { open: 56.5, close: 60.2, high: p5ResLevel, low: 55.5 },
            10: { open: 57.5, close: 60.5, high: p5ResLevel, low: 56.5 },
            13: { open: 60.2, close: 74.5, high: 76.5, low: 59.5, vol: 98 }, // 장대양봉 확실히 돌파 + 거래량 폭발!
            14: { open: 74.8, close: 79.5, high: 81.5, low: 73.5, vol: 78 }
          }
        }
      );

      return {
        p1ResLevel, p1ResCandles,
        p1SupLevel, p1SupCandles,
        p2TopBins, p2TopCandles,
        p2BotBins, p2BotCandles,
        p3UpLevel, p3UpCandles,
        p3DnLevel, p3DnCandles,
        p4Sup, p4Res, p4Bins, p4Candles,
        p5ResLevel, p5FakeCandles, p5RealCandles
      };
    })();

    /**
     * ============================================================================
     * 3. Canvas 드로잉 공용 유틸리티 (DPR 스케일링 · 경계 클램핑 · 다크모드 동기화)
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

    // 레티나 DPR 스케일링 동기화
    function syncCanvasSize(canvas) {
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      const rect = canvas.getBoundingClientRect();
      const cssW = Math.max(240, Math.round(rect.width));
      const cssH = Math.max(150, Math.round(rect.height));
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

    // 한국식 캔들 순차 렌더링 (drawnCount: 실수, 예: 12.4봉까지 표시)
    function drawSequentialCandles(ctx, candles, xForIdx, yForVal, drawnCount, candleW, theme, options = {}) {
      const highlightIdx = options.highlightIdx !== undefined ? options.highlightIdx : -1;
      const showGhostFuture = options.showGhostFuture !== false;

      for (let i = 0; i < candles.length; i++) {
        const c = candles[i];
        const x = xForIdx(i);
        const yH = yForVal(c.high);
        const yL = yForVal(c.low);
        const yO = yForVal(c.open);
        const yC = yForVal(c.close);
        const top = Math.min(yO, yC);
        const bodyH = Math.max(3, Math.abs(yC - yO));
        const col = c.isUp ? COLORS.up : COLORS.down;

        const appear = Math.max(0, Math.min(1, drawnCount - i));
        if (appear <= 0 && !showGhostFuture) continue;

        ctx.save();
        if (appear <= 0) {
          ctx.globalAlpha = theme.candleFutureAlpha;
        } else {
          ctx.globalAlpha = 0.25 + 0.75 * appear;
        }

        // 강조 캔들 배경 후광
        if (i === highlightIdx && appear >= 0.8) {
          ctx.save();
          ctx.fillStyle = col;
          ctx.globalAlpha = theme.dark ? 0.22 : 0.14;
          drawRoundRect(ctx, x - candleW * 0.95, yH - 4, candleW * 1.9, (yL - yH) + 8, 6);
          ctx.fill();
          ctx.restore();
        }

        ctx.strokeStyle = col;
        ctx.fillStyle = col;
        ctx.lineWidth = Math.max(1.5, candleW * 0.22);

        // 꼬리(심지)
        ctx.beginPath();
        ctx.moveTo(x, yH);
        ctx.lineTo(x, yL);
        ctx.stroke();

        // 몸통
        drawRoundRect(ctx, x - candleW / 2, top, candleW, bodyH, 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // 수평 지지선/저항선 + 라벨 알약 (sweepProgress: 0~1 좌->우로 쫙 그어짐)
    function drawHorizontalLevel(ctx, xStart, xEnd, y, color, label, labelAlign, sweepProgress, theme, options = {}) {
      if (sweepProgress <= 0.01) return;
      const curEnd = xStart + (xEnd - xStart) * Math.min(1, sweepProgress);
      const isDashed = options.dashed !== false;
      const lineWidth = options.lineWidth || 2.6;
      const labelPos = options.labelPos || 'above'; // 'above' | 'below'

      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = lineWidth;
      if (isDashed) ctx.setLineDash([7, 5]);
      if (theme.dark) {
        ctx.shadowColor = color;
        ctx.shadowBlur = 7;
      }
      ctx.beginPath();
      ctx.moveTo(xStart, y);
      ctx.lineTo(curEnd, y);
      ctx.stroke();
      ctx.restore();

      if (label && sweepProgress > 0.25) {
        const alpha = Math.min(1, (sweepProgress - 0.25) / 0.35);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.font = `800 12px 'Pretendard', 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif`;
        const tw = ctx.measureText(label).width;
        const pw = tw + 16;
        const ph = 22;

        let px = labelAlign === 'right' ? (xEnd - pw - 4) : (xStart + 4);
        px = Math.max(6, Math.min(ctx.canvas.width / (Math.min(window.devicePixelRatio || 1, 2.5)) - pw - 6, px));
        const py = labelPos === 'above' ? Math.max(6, y - ph - 5) : y + 5;

        drawRoundRect(ctx, px, py, pw, ph, 11);
        ctx.fillStyle = theme.linePillBg;
        ctx.fill();
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.6;
        ctx.stroke();

        ctx.fillStyle = color;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, px + pw / 2, py + ph / 2 + 0.5);
        ctx.restore();
      }
    }

    // 오른쪽 끝에서 왼쪽으로 뻗어 나오는 가로 매물대 막대 + 최다 매물대 주황 띠
    function drawVolumeProfile(ctx, bins, yForVal, chartLeft, chartRight, maxBarWidth, growProgress, theme, options = {}) {
      const showLegend = options.showLegend !== false;
      const pulseSec = options.pulseSec || 0;
      const p = easeOutCubic(Math.min(1, growProgress));

      // 1) 최다 매물대(주황) 은은한 수평 띠를 차트 왼쪽 끝까지 깔아줌
      const peakBin = bins.find((b) => b.isPeak);
      if (peakBin && p > 0.05) {
        const yTop = yForVal(peakBin.hi);
        const yBot = yForVal(peakBin.lo);
        ctx.save();
        ctx.globalAlpha = p;
        ctx.fillStyle = theme.vpZoneTint;
        ctx.fillRect(chartLeft, yTop, chartRight - chartLeft, yBot - yTop);

        ctx.strokeStyle = theme.vpZoneBorder;
        ctx.lineWidth = 1.2;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(chartLeft, yTop);
        ctx.lineTo(chartRight, yTop);
        ctx.moveTo(chartLeft, yBot);
        ctx.lineTo(chartRight, yBot);
        ctx.stroke();
        ctx.restore();
      }

      // 2) 오른쪽 끝에서 왼쪽으로 자라나는 가로 막대들
      bins.forEach((b, idx) => {
        const yTop = yForVal(b.hi) + 1.5;
        const yBot = yForVal(b.lo) - 1.5;
        const barH = Math.max(4, yBot - yTop);
        // 아래에서 위로 살짝 시차 성장
        const localP = easeOutCubic(Math.max(0, Math.min(1, (growProgress - idx * 0.025) / 0.72)));
        const barW = Math.max(4, b.weight * maxBarWidth * localP);
        const bx = chartRight - barW;

        ctx.save();
        if (b.isPeak) {
          // 최다 매물대 주황색 반짝임
          const glow = 0.85 + 0.15 * Math.sin(pulseSec * 5.2);
          ctx.fillStyle = theme.vpBarPeak;
          ctx.globalAlpha = glow;
          if (theme.dark) {
            ctx.shadowColor = COLORS.orange;
            ctx.shadowBlur = 10;
          }
          drawRoundRect(ctx, bx, yTop, barW, barH, 4);
          ctx.fill();
        } else {
          ctx.fillStyle = theme.vpBarNormal;
          ctx.strokeStyle = theme.vpBarNormalStroke;
          ctx.lineWidth = 1;
          drawRoundRect(ctx, bx, yTop, barW, barH, 3);
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();
      });

      // 3) 우측 상단 '지난 6개월 거래량' 작은 범례
      if (showLegend) {
        ctx.save();
        ctx.font = `700 11.5px 'Pretendard', 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif`;
        ctx.fillStyle = theme.textMuted;
        ctx.textAlign = 'right';
        ctx.textBaseline = 'top';
        ctx.fillText('지난 6개월 거래량 ◀', chartRight - 2, 6);
        ctx.restore();
      }
    }

    // 동심원 펄스 강조 마커
    function drawPulseMarker(ctx, cx, cy, color, pulseSec, theme, scale = 1) {
      ctx.save();
      for (let k = 0; k < 2; k++) {
        const phase = ((pulseSec + k * 0.5) % 1.35) / 1.35;
        const r = (7 + phase * 16) * scale;
        const alpha = (1 - phase) * (theme.dark ? 0.86 : 0.72);
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.strokeStyle = color;
        ctx.globalAlpha = alpha;
        ctx.lineWidth = 2.4;
        ctx.stroke();
      }
      ctx.globalAlpha = theme.dark ? 0.28 : 0.18;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(cx, cy, 11 * scale, 0, Math.PI * 2);
      ctx.fill();

      ctx.globalAlpha = 1;
      ctx.fillStyle = color;
      ctx.strokeStyle = theme.dotStroke;
      ctx.lineWidth = 2.3;
      ctx.beginPath();
      ctx.arc(cx, cy, 5.4 * scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // 숫자 동그라미 마커 (①, ②, ③)
    function drawStepCircleBadge(ctx, cx, cy, numText, color, theme, alpha = 1, soft = false) {
      if (alpha <= 0.02) return;
      ctx.save();
      ctx.globalAlpha = alpha;
      const r = 10.5;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fillStyle = soft ? theme.linePillBg : color;
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = soft ? 1.8 : 2;
      ctx.stroke();

      ctx.fillStyle = soft ? color : '#FFFFFF';
      ctx.font = `800 11.5px 'Pretendard', 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(numText, cx, cy + 0.5);
      ctx.restore();
    }

    // 굵은 방향 화살표
    function drawThickArrow(ctx, x1, y1, x2, y2, color, theme, progress = 1, width = 4.4) {
      if (progress <= 0.02) return;
      const curX = x1 + (x2 - x1) * progress;
      const curY = y1 + (y2 - y1) * progress;
      const angle = Math.atan2(y2 - y1, x2 - x1);
      const headLen = 11.5;

      ctx.save();
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = width;
      ctx.lineCap = 'round';
      if (theme.dark) {
        ctx.shadowColor = color;
        ctx.shadowBlur = 8;
      }

      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(curX, curY);
      ctx.stroke();

      if (progress > 0.6) {
        ctx.globalAlpha = Math.min(1, (progress - 0.6) / 0.25);
        ctx.beginPath();
        ctx.moveTo(curX, curY);
        ctx.lineTo(curX - headLen * Math.cos(angle - 0.52), curY - headLen * Math.sin(angle - 0.52));
        ctx.lineTo(curX - headLen * Math.cos(angle + 0.52), curY - headLen * Math.sin(angle + 0.52));
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    // 경계 클램핑 말풍선 배지 (잘림 및 화면 밖 이탈 원천 방지)
    function drawCalloutBadge(ctx, text, anchorX, anchorY, direction, bgColor, canvasW, canvasH, theme, options = {}) {
      const fontSize = options.fontSize || 12.5;
      const padX = options.padX || 11;
      const badgeH = options.height || 27;
      const offset = options.offset !== undefined ? options.offset : 18;
      const textColor = options.textColor || '#FFFFFF';
      const borderColor = options.borderColor || (theme.dark ? 'rgba(255,255,255,0.18)' : null);
      const alpha = options.alpha !== undefined ? options.alpha : 1;
      if (alpha <= 0.02) return;

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = `800 ${fontSize}px 'Pretendard', 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif`;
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

      // 말풍선 꼬리
      if (!options.noPointer && (direction === 'above' || direction === 'below')) {
        const tipX = Math.max(bx + 11, Math.min(bx + badgeW - 11, anchorX));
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

    // 하단 거래량 막대 패널 공용 렌더러 (Page 3, Page 5)
    function drawVolumePane(ctx, candles, xForIdx, drawnCount, barW, splitY, h, padL, rightX, theme, options = {}) {
      const surgeIndices = options.surgeIndices || [];
      const weakIndices = options.weakIndices || [];
      const volTop = splitY + 18;
      const volH = h - volTop - 8;

      // 구분선 + 거래량 라벨
      ctx.save();
      ctx.strokeStyle = theme.divider;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(padL, splitY);
      ctx.lineTo(rightX, splitY);
      ctx.stroke();

      ctx.font = `800 11.5px 'Pretendard', 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif`;
      ctx.fillStyle = theme.textMuted;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText('거래량', padL, splitY + 4);
      ctx.restore();

      for (let i = 0; i < candles.length; i++) {
        const c = candles[i];
        const x = xForIdx(i);
        const appear = Math.max(0, Math.min(1, drawnCount - i));
        const bH = Math.max(3, (c.vol / 100) * volH * (appear > 0 ? Math.max(0.25, appear) : 1));

        ctx.save();
        if (appear <= 0) {
          ctx.fillStyle = theme.volFuture;
        } else if (surgeIndices.includes(i)) {
          ctx.fillStyle = c.isUp ? COLORS.up : COLORS.down;
          ctx.globalAlpha = 0.96;
        } else if (weakIndices.includes(i)) {
          ctx.fillStyle = theme.volWeak;
        } else {
          ctx.fillStyle = c.isUp ? theme.volUpNormal : theme.volDownNormal;
        }

        drawRoundRect(ctx, x - barW / 2, volTop + volH - bH, barW, bH, 2);
        ctx.fill();
        ctx.restore();
      }

      return { volTop, volH };
    }

    /**
     * ============================================================================
     * 4. 전역 앱 상태 및 애니메이션 · 테마 실시간 동기화 엔진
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
      p1Mode: 'compare',   // 'compare' | 'res' | 'sup'
      p1Step: 0,
      p2Mode: 'top',       // 'top' | 'bot'
      p2Step: 0,
      p3Mode: 'up',        // 'up' | 'dn'
      p3Step: 0,
      p4Step: 0,
      p5Mode: 'compare',   // 'compare' | 'fake' | 'real'
      quizAnswers: { q1: null, q2: null }
    };

    const pageViewport = $id('page-viewport');
    const pillNav = $id('pill-nav');
    const footerDots = $id('footer-dots');
    const pageCounterBadge = $id('page-counter-badge');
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

      renderCurrentFrameImmediately();
      appState.rafId = requestAnimationFrame(tick);
    }

    function pauseAt(targetElapsed) {
      stopAnimation();
      appState.isPaused = true;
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
        pauseBtn.className = 'ctrl-btn paused-state';
        pauseBtn.innerHTML = '<span>▶ 계속 보기</span>';
      } else {
        pauseBtn.className = 'ctrl-btn secondary';
        pauseBtn.innerHTML = '<span>⏸ 일시정지</span>';
      }
    }

    function renderPlaybackBarHtml(includeFreeze = false) {
      if (includeFreeze) {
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

    function bindPlaybackBar(freezeElapsedMs = null, onFreezeCb = null) {
      const btnPause = $id('btn-pause-play');
      const btnReplay = $id('btn-replay');
      const btnFreeze = $id('btn-freeze-key');
      if (btnPause) btnPause.addEventListener('click', togglePausePlay);
      if (btnReplay) btnReplay.addEventListener('click', replayAnimation);
      if (btnFreeze && freezeElapsedMs !== null) {
        btnFreeze.addEventListener('click', () => {
          if (onFreezeCb) onFreezeCb();
          pauseAt(freezeElapsedMs);
          showToast('두 번 이상 부딪혀 선이 확인되는 순간에 멈췄어요');
        });
      }
    }

    function highlightStepButtons(selector, activeStep, activeClassFn) {
      pageViewport.querySelectorAll(selector).forEach((btn) => {
        const s = parseInt(btn.dataset.step, 10);
        btn.classList.remove('active-up', 'active-down', 'active-warn', 'active-ok');
        if (s === activeStep) {
          btn.classList.add(activeClassFn(s));
        }
      });
    }

    /**
     * ============================================================================
     * 5. 페이지별 UI 및 절차적 애니메이션 렌더러 (Page 1 ~ Page 6)
     * ============================================================================
     */

    /* ------------------------- PAGE 1: 저항선(천장) & 지지선(바닥) ------------------------- */
    function renderPage1() {
      const mode = appState.p1Mode; // 'compare' | 'res' | 'sup'
      const isCompare = mode === 'compare';

      // 타임라인 (ms): 1차 터치(5번 봉) -> 2차 터치(13번 봉, 1.2초 멈칫) -> 3차 터치(21번 봉) -> 끝
      const T_TOUCH1 = 1000;
      const T_TOUCH2 = 2200;
      const T_HOLD2 = 3450; // 약 1.25초 멈칫
      const T_TOUCH3 = 4800;
      const T_END = 5800;
      const T_CYCLE = 8200;

      pageViewport.innerHTML = `
        <div class="page-enter">
          <span class="section-kicker tint-up">1단계 · 기본 개념</span>
          <h2 class="page-heading">저항선(천장) &amp; 지지선(바닥)</h2>
          <p class="page-lead">
            같은 높이에서 두 번 이상 막히면 <span class="accent-down">천장(저항선)</span>, 두 번 이상 버티면 <span class="accent-up">바닥(지지선)</span>이에요.
          </p>

          <div class="seg-tabs cols-3">
            <button type="button" data-p1-mode="compare" class="seg-tab-btn p1-tab ${mode === 'compare' ? 'active' : ''}">한눈에 비교</button>
            <button type="button" data-p1-mode="res" class="seg-tab-btn p1-tab ${mode === 'res' ? 'active down' : ''}">저항선(천장) 크게</button>
            <button type="button" data-p1-mode="sup" class="seg-tab-btn p1-tab ${mode === 'sup' ? 'active up' : ''}">지지선(바닥) 크게</button>
          </div>

          ${!isCompare ? `
            <div class="step-btn-grid">
              <button type="button" data-step="1" class="step-jump-btn p1-step-btn">① 첫 부딪힘</button>
              <button type="button" data-step="2" class="step-jump-btn p1-step-btn">② 선 확인</button>
              <button type="button" data-step="3" class="step-jump-btn p1-step-btn">③ 반복 확인</button>
            </div>
          ` : ''}

          <div class="legend-bar">
            <span class="legend-item"><span class="legend-swatch dashed" style="border-color:${COLORS.down}"></span>저항선 (천장)</span>
            <span class="legend-item"><span class="legend-swatch dashed" style="border-color:${COLORS.up}"></span>지지선 (바닥)</span>
            <span class="legend-item"><span class="legend-box" style="background:${COLORS.up}"></span>오름(양봉)</span>
            <span class="legend-item"><span class="legend-box" style="background:${COLORS.down}"></span>내림(음봉)</span>
          </div>

          <div class="charts-stack">
            ${(isCompare || mode === 'res') ? `
              <div class="chart-card">
                <div class="chart-card-head">
                  <div class="chart-card-title">
                    <span class="chart-dot" style="background:${COLORS.down}"></span>
                    <span>저항선 (천장)</span>
                  </div>
                  <span class="chart-pill-tag tint-down">같은 높이 반복 막힘 ↓</span>
                </div>
                <div class="canvas-box ${isCompare ? 'h-compare' : 'h-single'}">
                  <canvas id="canvas-p1-res" class="chart-canvas" aria-label="저항선 천장 반복 막힘 애니메이션 차트"></canvas>
                </div>
              </div>
            ` : ''}

            ${(isCompare || mode === 'sup') ? `
              <div class="chart-card">
                <div class="chart-card-head">
                  <div class="chart-card-title">
                    <span class="chart-dot" style="background:${COLORS.up}"></span>
                    <span>지지선 (바닥)</span>
                  </div>
                  <span class="chart-pill-tag tint-up">같은 높이 반복 버팀 ↑</span>
                </div>
                <div class="canvas-box ${isCompare ? 'h-compare' : 'h-single'}">
                  <canvas id="canvas-p1-sup" class="chart-canvas" aria-label="지지선 바닥 반복 버팀 애니메이션 차트"></canvas>
                </div>
              </div>
            ` : ''}
          </div>

          ${renderPlaybackBarHtml(!isCompare)}

          <div class="tip-box">
            한 번 스친 자리는 우연일 수 있어요. <strong class="text-strong">두 번 이상 반복해서 부딪힌 자리</strong>가 진짜 의미 있는 선이에요.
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

      const activeClassFn = () => (mode === 'res' ? 'active-down' : 'active-up');
      pageViewport.querySelectorAll('.p1-step-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const s = parseInt(btn.dataset.step, 10);
          appState.p1Step = s;
          highlightStepButtons('.p1-step-btn', s, activeClassFn);
          const jumpMap = { 1: T_TOUCH1 + 150, 2: T_TOUCH2 + 700, 3: T_END };
          pauseAt(jumpMap[s]);
        });
      });

      bindPlaybackBar(!isCompare ? T_TOUCH2 + 700 : null, () => {
        appState.p1Step = 2;
        highlightStepButtons('.p1-step-btn', 2, activeClassFn);
      });

      if (!isCompare) highlightStepButtons('.p1-step-btn', appState.p1Step || 1, activeClassFn);

      let lastAutoStep = -1;

      const makeP1Renderer = (canvasId, candles, levelVal, isRes) => {
        const canvas = $id(canvasId);
        if (!canvas) return null;
        const accent = isRes ? COLORS.down : COLORS.up;
        const lineLabel = isRes ? '저항선 (천장)' : '지지선 (바닥)';

        return (rawElapsed) => {
          const elapsed = rawElapsed % T_CYCLE;
          const theme = getCanvasTheme();
          const { ctx, w, h } = syncCanvasSize(canvas);
          fillChartBg(ctx, w, h, theme);

          const padL = 16, padR = 16, padT = 22, padB = 22;
          const plotW = w - padL - padR;
          const plotH = h - padT - padB;
          const minV = isRes ? 32 : 14;
          const maxV = isRes ? 90 : 72;

          const xForIdx = (i) => padL + (i / (candles.length - 1)) * plotW;
          const yForVal = (v) => padT + ((maxV - v) / (maxV - minV)) * plotH;

          // 타임라인에 따른 캔들 진행 수 계산 (2번째 부딪힘에서 약 1.25초 멈칫)
          let drawnCount = 0;
          let autoStep = 1;
          if (elapsed < T_TOUCH1) {
            drawnCount = 6 * easeOutCubic(elapsed / T_TOUCH1);
            autoStep = 1;
          } else if (elapsed < T_TOUCH2) {
            drawnCount = 6 + 8 * easeInOutQuad((elapsed - T_TOUCH1) / (T_TOUCH2 - T_TOUCH1));
            autoStep = 1;
          } else if (elapsed < T_HOLD2) {
            drawnCount = 14;
            autoStep = 2;
          } else if (elapsed < T_TOUCH3) {
            drawnCount = 14 + 8 * easeInOutQuad((elapsed - T_HOLD2) / (T_TOUCH3 - T_HOLD2));
            autoStep = 2;
          } else {
            drawnCount = 22 + (candles.length - 22) * easeOutCubic(Math.min(1, (elapsed - T_TOUCH3) / (T_END - T_TOUCH3)));
            autoStep = 3;
          }

          if (!isCompare && !appState.isPaused && autoStep !== lastAutoStep) {
            lastAutoStep = autoStep;
            highlightStepButtons('.p1-step-btn', autoStep, activeClassFn);
          }

          drawSoftGrid(ctx, padL, w - padR, padT, plotH, theme, 3);

          const levelY = yForVal(levelVal);
          const x1 = xForIdx(5);
          const x2 = xForIdx(13);
          const x3 = xForIdx(21);

          // 2번째 부딪힘 순간부터 수평 점선이 쫙 그어짐!
          if (elapsed >= T_TOUCH2) {
            const sweepP = easeOutCubic(Math.min(1, (elapsed - T_TOUCH2) / 560));
            drawHorizontalLevel(ctx, padL, w - padR, levelY, accent, lineLabel, 'left', sweepP, theme, {
              labelPos: isRes ? 'above' : 'below',
              lineWidth: isCompare ? 2.5 : 3
            });
          }

          const candleW = Math.max(6, (plotW / candles.length) * 0.56);
          drawSequentialCandles(ctx, candles, xForIdx, yForVal, drawnCount, candleW, theme);

          // ① 첫 번째 부딪힘 (연한 표시만)
          if (drawnCount >= 5.5) {
            const a1 = Math.min(1, (drawnCount - 5.5) / 1.0);
            drawStepCircleBadge(ctx, x1, levelY + (isRes ? -14 : 14), '1', accent, theme, a1, true);
          }

          // ② 두 번째 부딪힘 (선 확인 + 1.25초 멈칫 + 강조 배지)
          if (elapsed >= T_TOUCH2) {
            const a2 = Math.min(1, (elapsed - T_TOUCH2) / 360);
            drawPulseMarker(ctx, x2, levelY, accent, (elapsed - T_TOUCH2) / 1000, theme, isCompare ? 0.85 : 1.0);
            drawStepCircleBadge(ctx, x2, levelY + (isRes ? -14 : 14), '2', accent, theme, a2, false);

            // 2차 멈칫 동안 혹은 3차 이전까지 강조 말풍선
            const msg2 = isRes ? '같은 높이 2번 막힘!' : '같은 높이 2번 버팀!';
            drawCalloutBadge(ctx, msg2, x2, levelY + (isRes ? 8 : -8), isRes ? 'below' : 'above', accent, w, h, theme, {
              fontSize: isCompare ? 12 : 13.2,
              height: isCompare ? 25 : 28,
              offset: isCompare ? 14 : 18,
              alpha: a2
            });
          }

          // ③ 세 번째 부딪힘 (동심원 펄스 + 방향 화살표 + "또 막힘!" / "또 버팀!")
          if (elapsed >= T_TOUCH3) {
            const p3 = easeOutCubic(Math.min(1, (elapsed - T_TOUCH3) / 550));
            drawPulseMarker(ctx, x3, levelY, accent, (elapsed - T_TOUCH3) / 1000, theme, isCompare ? 0.88 : 1.05);
            drawStepCircleBadge(ctx, x3, levelY + (isRes ? -14 : 14), '3', accent, theme, p3, false);

            const arrowLen = isCompare ? 36 : 52;
            drawThickArrow(
              ctx,
              x3 + 8,
              levelY + (isRes ? 8 : -8),
              x3 + 26,
              levelY + (isRes ? arrowLen : -arrowLen),
              accent,
              theme,
              p3,
              isCompare ? 4 : 4.8
            );

            drawCalloutBadge(ctx, isRes ? '또 막힘! ↓' : '또 버팀! ↑', x3 + 8, levelY + (isRes ? -16 : 16), isRes ? 'above' : 'below', accent, w, h, theme, {
              fontSize: isCompare ? 12 : 13,
              height: isCompare ? 24 : 27,
              offset: isCompare ? 12 : 16,
              alpha: p3
            });
          }
        };
      };

      appState.activeRenderers = [];
      if (isCompare || mode === 'res') {
        const r1 = makeP1Renderer('canvas-p1-res', DATASETS.p1ResCandles, DATASETS.p1ResLevel, true);
        if (r1) appState.activeRenderers.push(r1);
      }
      if (isCompare || mode === 'sup') {
        const r2 = makeP1Renderer('canvas-p1-sup', DATASETS.p1SupCandles, DATASETS.p1SupLevel, false);
        if (r2) appState.activeRenderers.push(r2);
      }
    }

    /* ------------------------- PAGE 2: 매물대 (거래가 가장 많이 몰린 가격대) ------------------------- */
    function renderPage2() {
      const mode = appState.p2Mode; // 'top' | 'bot'
      const isTop = mode === 'top';

      // 3단계 타임라인: ① 매물대 쌓임 -> ② 주황 구간 접근 -> ③ 멈칫(1.2초)·반응
      const T1 = 1500, T1_HOLD = 2250;
      const T2 = 3850, T2_HOLD = 5100; // 약 1.25초 멈칫
      const T3 = 6400, T_CYCLE = 8900;

      pageViewport.innerHTML = `
        <div class="page-enter">
          <span class="section-kicker tint-warn">2단계 · 매물대 이해</span>
          <h2 class="page-heading">매물대 — 예전에 가장 많이 사고판 가격대</h2>
          <p class="page-lead">
            오른쪽 가로 막대가 길수록 예전에 거래가 몰린 가격대예요. <span class="accent-warn">주황색 구간</span>에서는 주가가 멈칫하기 쉬워요.
          </p>

          <div class="seg-tabs cols-2">
            <button type="button" data-p2-mode="top" class="seg-tab-btn p2-tab ${isTop ? 'active down' : ''}">위에 매물대 (천장 역할)</button>
            <button type="button" data-p2-mode="bot" class="seg-tab-btn p2-tab ${!isTop ? 'active up' : ''}">아래에 매물대 (바닥 역할)</button>
          </div>

          <div class="step-btn-grid">
            <button type="button" data-step="1" class="step-jump-btn p2-step-btn">① 매물대 쌓임</button>
            <button type="button" data-step="2" class="step-jump-btn p2-step-btn">② 주황 구간 접근</button>
            <button type="button" data-step="3" class="step-jump-btn p2-step-btn">③ 멈칫 · 반응</button>
          </div>

          <div class="legend-bar">
            <span class="legend-item"><span class="legend-box" style="background:${COLORS.orange}"></span>가장 많이 거래된 구간</span>
            <span class="legend-item"><span class="legend-box" style="background:${COLORS.gray};opacity:0.55"></span>일반 매물대</span>
          </div>

          <div class="chart-card">
            <div class="chart-card-head">
              <div class="chart-card-title">
                <span class="chart-dot" style="background:${COLORS.orange}"></span>
                <span>${isTop ? '위쪽 주황 매물대 (본전 매도 벽)' : '아래쪽 주황 매물대 (매수 받침대)'}</span>
              </div>
              <span class="chart-pill-tag ${isTop ? 'tint-down' : 'tint-up'}">${isTop ? '천장 막힘 ↓' : '바닥 버팀 ↑'}</span>
            </div>
            <div class="canvas-box h-single">
              <canvas id="canvas-p2" class="chart-canvas" aria-label="오른쪽에서 왼쪽으로 뻗은 가로 매물대 애니메이션 차트"></canvas>
            </div>
          </div>

          ${renderPlaybackBarHtml(false)}

          <div class="tip-box ${isTop ? 'tint-down' : 'tint-up'}">
            ${isTop
              ? '<div class="tip-title">💡 위에 주황 매물대가 있을 때</div>주가가 그 가격까지 올라오면 <strong>"드디어 본전이다!"</strong> 하고 팔려는 사람이 쏟아져 주가가 멈칫하거나 다시 내려가기 쉬워요.'
              : '<div class="tip-title">💡 아래에 주황 매물대가 있을 때</div>예전에 많이 사들인 가격대까지 내려오면 <strong>"이 가격이면 싸다!"</strong> 하고 받쳐주는 매수가 들어와 바닥처럼 버티기 쉬워요.'}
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

      const stepTint = (s) => (s === 1 ? 'active-warn' : s === 2 ? 'active-warn' : (isTop ? 'active-down' : 'active-up'));
      pageViewport.querySelectorAll('.p2-step-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const s = parseInt(btn.dataset.step, 10);
          appState.p2Step = s;
          highlightStepButtons('.p2-step-btn', s, stepTint);
          const jumpMap = { 1: T1 + 200, 2: T2 + 550, 3: T3 };
          pauseAt(jumpMap[s]);
        });
      });

      bindPlaybackBar();
      highlightStepButtons('.p2-step-btn', appState.p2Step || 1, stepTint);

      const canvas = $id('canvas-p2');
      const bins = isTop ? DATASETS.p2TopBins : DATASETS.p2BotBins;
      const candles = isTop ? DATASETS.p2TopCandles : DATASETS.p2BotCandles;
      const peakBin = bins.find((b) => b.isPeak);
      let lastAutoStep = -1;

      appState.activeRenderers = [(rawElapsed) => {
        const elapsed = rawElapsed % T_CYCLE;
        const theme = getCanvasTheme();
        const { ctx, w, h } = syncCanvasSize(canvas);
        fillChartBg(ctx, w, h, theme);

        const padL = 14, padR = 12, padT = 24, padB = 18;
        const vpMaxW = Math.round((w - padL - padR) * 0.28);
        const candleAreaW = (w - padL - padR) - vpMaxW - 10;
        const plotH = h - padT - padB;
        const minV = 14, maxV = 98;

        const xForIdx = (i) => padL + (i / (candles.length - 1)) * candleAreaW;
        const yForVal = (v) => padT + ((maxV - v) / (maxV - minV)) * plotH;

        let vpGrow = 1;
        let drawnCount = 0;
        let autoStep = 1;

        if (elapsed < T1) {
          vpGrow = elapsed / T1;
          drawnCount = 0;
          autoStep = 1;
        } else if (elapsed < T1_HOLD) {
          vpGrow = 1;
          drawnCount = 0;
          autoStep = 1;
        } else if (elapsed < T2) {
          vpGrow = 1;
          drawnCount = 13 * easeInOutQuad((elapsed - T1_HOLD) / (T2 - T1_HOLD));
          autoStep = 2;
        } else if (elapsed < T2_HOLD) {
          vpGrow = 1;
          drawnCount = 13; // 주황 구간 도달 직후 약 1.25초 멈칫!
          autoStep = 3;
        } else {
          vpGrow = 1;
          drawnCount = 13 + (candles.length - 13) * easeOutCubic(Math.min(1, (elapsed - T2_HOLD) / (T3 - T2_HOLD)));
          autoStep = 3;
        }

        if (!appState.isPaused && autoStep !== lastAutoStep) {
          lastAutoStep = autoStep;
          highlightStepButtons('.p2-step-btn', autoStep, stepTint);
        }

        drawSoftGrid(ctx, padL, w - padR, padT, plotH, theme, 3);

        // 오른쪽 끝에서 왼쪽으로 자라나는 매물대
        drawVolumeProfile(ctx, bins, yForVal, padL, w - padR, vpMaxW, vpGrow, theme, {
          pulseSec: elapsed / 1000
        });

        // ① 최다 매물대 주황 막대 말풍선
        const peakMidY = yForVal((peakBin.lo + peakBin.hi) / 2);
        if (vpGrow > 0.72) {
          const aPeak = Math.min(1, (vpGrow - 0.72) / 0.28);
          drawCalloutBadge(ctx, '거래 가장 많음', w - padR - vpMaxW * 0.52, peakMidY, isTop ? 'above' : 'below', COLORS.orange, w, h, theme, {
            fontSize: 12,
            height: 25,
            offset: 18,
            textColor: '#0F172A',
            alpha: aPeak
          });
        }

        // ② 캔들 진행
        const candleW = Math.max(7, (candleAreaW / candles.length) * 0.56);
        drawSequentialCandles(ctx, candles, xForIdx, yForVal, drawnCount, candleW, theme, {
          showGhostFuture: false,
          highlightIdx: elapsed >= T2 ? 12 : -1
        });

        // ③ 주황 구간 도달 멈칫 + 펄스 + 화살표 반응
        if (elapsed >= T2) {
          const hitX = xForIdx(12);
          const hitY = peakMidY;
          const accent = isTop ? COLORS.down : COLORS.up;
          const aHit = Math.min(1, (elapsed - T2) / 380);

          drawPulseMarker(ctx, hitX, hitY, COLORS.orange, (elapsed - T2) / 1000, theme, 1.0);

          // 멈칫 강조 후 되돌림/반등 화살표
          const arrowP = elapsed >= T2_HOLD ? easeOutCubic(Math.min(1, (elapsed - T2_HOLD) / 600)) : 0;
          if (arrowP > 0.02) {
            drawThickArrow(
              ctx,
              hitX + 10,
              hitY + (isTop ? 10 : -10),
              xForIdx(16),
              yForVal(candles[16].close) + (isTop ? -4 : 4),
              accent,
              theme,
              arrowP,
              4.6
            );
          }

          const reactionText = isTop ? '본전 매도 쏟아짐 → 막힘!' : '받쳐주는 매수 → 버팀!';
          drawCalloutBadge(ctx, reactionText, hitX - 10, hitY, isTop ? 'below' : 'above', accent, w, h, theme, {
            fontSize: 12.5,
            height: 27,
            offset: 22,
            alpha: aHit
          });
        }
      }];
    }

    /* ------------------------- PAGE 3: 실전 응용 ① 역할 전환 (천장 ↔ 바닥) ------------------------- */
    function renderPage3() {
      const mode = appState.p3Mode; // 'up' | 'dn'
      const isUp = mode === 'up';

      // 타임라인: ① 2번 막힘/버팀 -> ② 거래량 돌파(1.25초 멈칫) -> ③ 재접근 시 색·라벨 변신 & 반등/하락
      const T1 = 1750, T1_HOLD = 2400;
      const T2 = 3450, T2_HOLD = 4750; // 약 1.3초 멈칫
      const T3_TOUCH = 5900, T3_END = 7200;
      const T_CYCLE = 9800;

      pageViewport.innerHTML = `
        <div class="page-enter">
          <span class="section-kicker ${isUp ? 'tint-up' : 'tint-down'}">3단계 · 실전 응용 ①</span>
          <h2 class="page-heading">뚫리면 역할이 바뀐다! (천장 ↔ 바닥)</h2>
          <p class="page-lead">
            ${isUp
              ? '여러 번 막히던 <span class="accent-down">천장(저항선)</span>을 거래량과 함께 뚫고 올라가면, 이제 그 자리가 든든한 <span class="accent-up">바닥(지지선)</span>이 돼요.'
              : '여러 번 버티던 <span class="accent-up">바닥(지지선)</span>이 무너지면, 다시 올라올 때 그 자리가 무거운 <span class="accent-down">천장(저항선)</span>으로 바뀌어요.'}
          </p>

          <div class="seg-tabs cols-2">
            <button type="button" data-p3-mode="up" class="seg-tab-btn p3-tab ${isUp ? 'active up' : ''}">천장 → 바닥 변신 (상승)</button>
            <button type="button" data-p3-mode="dn" class="seg-tab-btn p3-tab ${!isUp ? 'active down' : ''}">바닥 → 천장 변신 (하락)</button>
          </div>

          <div class="step-btn-grid">
            <button type="button" data-step="1" class="step-jump-btn p3-step-btn">${isUp ? '① 천장 막힘' : '① 바닥 버팀'}</button>
            <button type="button" data-step="2" class="step-jump-btn p3-step-btn">② 거래량 돌파</button>
            <button type="button" data-step="3" class="step-jump-btn p3-step-btn">③ 역할 변신</button>
          </div>

          <div class="chart-card">
            <div class="chart-card-head">
              <div class="chart-card-title">
                <span class="chart-dot" style="background:${isUp ? COLORS.up : COLORS.down}"></span>
                <span>${isUp ? '옛 천장 → 새 바닥(지지선) 변신' : '옛 바닥 → 새 천장(저항선) 변신'}</span>
              </div>
              <span class="chart-pill-tag ${isUp ? 'tint-up' : 'tint-down'}">${isUp ? '거래량 돌파 ↑' : '바닥 이탈 ↓'}</span>
            </div>
            <div class="canvas-box h-tall">
              <canvas id="canvas-p3" class="chart-canvas" aria-label="저항선과 지지선의 역할 전환과 거래량 연동 차트"></canvas>
            </div>
          </div>

          ${renderPlaybackBarHtml(false)}

          <div class="tip-box ${isUp ? 'tint-up' : 'tint-down'}">
            ${isUp
              ? '<div class="tip-title">✔ 기억해 두세요!</div>천장을 뚫고 올라간 뒤 살짝 내려와 <strong>방금 뚫은 선 위에서 버티는 모습</strong>이 나오면, 상승 흐름이 진짜일 가능성이 훨씬 커져요.'
              : '<div class="tip-title">⚠ 기억해 두세요!</div>믿었던 바닥이 깨지면 "본전 오면 팔아야지" 하는 사람이 몰려, 그 선이 <strong>새로운 천장</strong>으로 바뀌어 반등을 가로막아요.'}
          </div>
        </div>
      `;

      pageViewport.querySelectorAll('.p3-tab').forEach((btn) => {
        btn.addEventListener('click', () => {
          appState.p3Mode = btn.dataset.p3Mode;
          appState.p3Step = 0;
          mountCurrentPage();
        });
      });

      const stepTint = (s) => {
        if (s === 1) return isUp ? 'active-down' : 'active-up';
        if (s === 2) return 'active-warn';
        return isUp ? 'active-up' : 'active-down';
      };

      pageViewport.querySelectorAll('.p3-step-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const s = parseInt(btn.dataset.step, 10);
          appState.p3Step = s;
          highlightStepButtons('.p3-step-btn', s, stepTint);
          const jumpMap = { 1: T1 + 200, 2: T2 + 650, 3: T3_END };
          pauseAt(jumpMap[s]);
        });
      });

      bindPlaybackBar();
      highlightStepButtons('.p3-step-btn', appState.p3Step || 1, stepTint);

      const canvas = $id('canvas-p3');
      const candles = isUp ? DATASETS.p3UpCandles : DATASETS.p3DnCandles;
      const levelVal = isUp ? DATASETS.p3UpLevel : DATASETS.p3DnLevel;
      let lastAutoStep = -1;

      appState.activeRenderers = [(rawElapsed) => {
        const elapsed = rawElapsed % T_CYCLE;
        const theme = getCanvasTheme();
        const { ctx, w, h } = syncCanvasSize(canvas);
        fillChartBg(ctx, w, h, theme);

        const padL = 14, padR = 14, padT = 18;
        const splitY = Math.round(h * 0.70);
        const plotW = w - padL - padR;
        const plotH = splitY - padT - 8;
        const minV = isUp ? 22 : 12;
        const maxV = isUp ? 92 : 82;

        const xForIdx = (i) => padL + (i / (candles.length - 1)) * plotW;
        const yForVal = (v) => padT + ((maxV - v) / (maxV - minV)) * plotH;

        let drawnCount = 0;
        let autoStep = 1;
        if (elapsed < T1) {
          drawnCount = 12 * easeOutCubic(elapsed / T1);
          autoStep = 1;
        } else if (elapsed < T1_HOLD) {
          drawnCount = 12;
          autoStep = 1;
        } else if (elapsed < T2) {
          drawnCount = 12 + 3 * easeInOutQuad((elapsed - T1_HOLD) / (T2 - T1_HOLD));
          autoStep = 2;
        } else if (elapsed < T2_HOLD) {
          drawnCount = 15; // 14번 봉 거래량 돌파 직후 1.3초 멈칫!
          autoStep = 2;
        } else if (elapsed < T3_TOUCH) {
          drawnCount = 15 + 5 * easeInOutQuad((elapsed - T2_HOLD) / (T3_TOUCH - T2_HOLD));
          autoStep = 3;
        } else {
          drawnCount = 20 + (candles.length - 20) * easeOutCubic(Math.min(1, (elapsed - T3_TOUCH) / (T3_END - T3_TOUCH)));
          autoStep = 3;
        }

        if (!appState.isPaused && autoStep !== lastAutoStep) {
          lastAutoStep = autoStep;
          highlightStepButtons('.p3-step-btn', autoStep, stepTint);
        }

        drawSoftGrid(ctx, padL, w - padR, padT, plotH, theme, 3);

        const levelY = yForVal(levelVal);
        const breakX = xForIdx(14);
        const retestX = xForIdx(19);

        // 역할 전환 수평선 연출:
        // 돌파 전 왼쪽 구간은 옛 역할 색, 재테스트 도달 시 오른쪽 구간이 새 역할 색 & 라벨로 변신!
        const oldColor = isUp ? COLORS.down : COLORS.up;
        const newColor = isUp ? COLORS.up : COLORS.down;
        const oldLabel = isUp ? '천장 (저항선)' : '바닥 (지지선)';
        const newLabel = isUp ? '새 바닥 (지지선)' : '새 천장 (저항선)';

        if (elapsed < T3_TOUCH) {
          const sweep = Math.min(1, elapsed / 900);
          drawHorizontalLevel(ctx, padL, w - padR, levelY, oldColor, oldLabel, 'left', sweep, theme, {
            labelPos: isUp ? 'above' : 'below'
          });
        } else {
          const transP = easeOutCubic(Math.min(1, (elapsed - T3_TOUCH) / 500));
          // 왼쪽(돌파 이전): 연해진 옛 선
          ctx.save();
          ctx.globalAlpha = 0.55;
          drawHorizontalLevel(ctx, padL, breakX, levelY, oldColor, oldLabel, 'left', 1, theme, {
            labelPos: isUp ? 'above' : 'below',
            lineWidth: 2.2
          });
          ctx.restore();
          // 오른쪽(돌파 이후): 선명한 새 선으로 변신!
          drawHorizontalLevel(ctx, breakX, w - padR, levelY, newColor, newLabel, 'right', transP, theme, {
            dashed: false,
            lineWidth: 3.1,
            labelPos: isUp ? 'below' : 'above'
          });
        }

        const candleW = Math.max(6.5, (plotW / candles.length) * 0.56);
        drawSequentialCandles(ctx, candles, xForIdx, yForVal, drawnCount, candleW, theme, {
          highlightIdx: elapsed >= T2 ? 14 : -1
        });

        // 하단 거래량 막대
        const { volTop, volH } = drawVolumePane(ctx, candles, xForIdx, drawnCount, candleW, splitY, h, padL, w - padR, theme, {
          surgeIndices: [14, 15]
        });

        // ① 2번 막힘/버팀 표시
        if (drawnCount >= 11) {
          drawStepCircleBadge(ctx, xForIdx(4), levelY + (isUp ? -13 : 13), '1', oldColor, theme, 0.9, true);
          drawStepCircleBadge(ctx, xForIdx(10), levelY + (isUp ? -13 : 13), '2', oldColor, theme, 0.95, false);
        }

        // ② 거래량 돌파 강조 (14번 봉)
        if (elapsed >= T2) {
          const a2 = Math.min(1, (elapsed - T2) / 360);
          const breakY = yForVal(candles[14].close);
          drawPulseMarker(ctx, breakX, levelY, newColor, (elapsed - T2) / 1000, theme, 0.92);

          // 거래량 폭발 점선 박스
          ctx.save();
          ctx.globalAlpha = a2;
          ctx.strokeStyle = newColor;
          ctx.lineWidth = 1.6;
          ctx.setLineDash([4, 3]);
          drawRoundRect(ctx, xForIdx(14) - candleW, volTop - 2, (xForIdx(15) - xForIdx(14)) + candleW * 2, volH + 4, 6);
          ctx.stroke();
          ctx.restore();

          drawCalloutBadge(ctx, '거래량 ↑', xForIdx(14) + 46, volTop + 14, 'center', newColor, w, h, theme, {
            fontSize: 11.5, height: 22, noPointer: true, alpha: a2
          });

          if (elapsed < T3_TOUCH) {
            drawCalloutBadge(ctx, isUp ? '거래량 실려 돌파!' : '바닥 무너짐!', breakX, breakY, isUp ? 'above' : 'below', newColor, w, splitY, theme, {
              fontSize: 12.5, height: 26, offset: 14, alpha: a2
            });
          }
        }

        // ③ 역할 변신 (19번 봉 재테스트 + 새 방향 화살표)
        if (elapsed >= T3_TOUCH) {
          const a3 = easeOutCubic(Math.min(1, (elapsed - T3_TOUCH) / 550));
          drawPulseMarker(ctx, retestX, levelY, newColor, (elapsed - T3_TOUCH) / 1000, theme, 1.0);

          drawThickArrow(
            ctx,
            retestX + 8,
            levelY + (isUp ? -10 : 10),
            xForIdx(22),
            yForVal(candles[22].close),
            newColor,
            theme,
            a3,
            4.5
          );

          drawCalloutBadge(
            ctx,
            isUp ? '옛 천장이 새 바닥으로!' : '옛 바닥이 새 천장으로!',
            retestX - 8,
            levelY + (isUp ? -12 : 12),
            isUp ? 'above' : 'below',
            newColor,
            w,
            splitY,
            theme,
            { fontSize: 12.5, height: 27, offset: 16, alpha: a3 }
          );
        }
      }];
    }

    /* ------------------------- PAGE 4: 실전 응용 ② 분할 대응 종합 차트 ------------------------- */
    function renderPage4() {
      const T1 = 1800, T1_HOLD = 2900;
      const T2 = 4300, T2_HOLD = 5400;
      const T3 = 6600, T_CYCLE = 9200;

      pageViewport.innerHTML = `
        <div class="page-enter">
          <span class="section-kicker tint-ok">4단계 · 실전 응용 ②</span>
          <h2 class="page-heading">바닥·천장·매물대 보고 나누어 대응하기</h2>
          <p class="page-lead">
            <span class="accent-up">바닥</span>에서 버티는 걸 보고 나누어 사고, <span class="accent-down">천장</span>·<span class="accent-warn">주황 매물대</span> 근처에서는 일부 수익을 챙겨요.
          </p>

          <div class="step-btn-grid">
            <button type="button" data-step="1" class="step-jump-btn p4-step-btn">① 바닥 버팀 확인</button>
            <button type="button" data-step="2" class="step-jump-btn p4-step-btn">② 천장·매물대 도달</button>
            <button type="button" data-step="3" class="step-jump-btn p4-step-btn">③ 돌파 확인 후 판단</button>
          </div>

          <div class="legend-bar">
            <span class="legend-item"><span class="legend-swatch dashed" style="border-color:${COLORS.up}"></span>바닥(지지선)</span>
            <span class="legend-item"><span class="legend-swatch dashed" style="border-color:${COLORS.down}"></span>천장(저항선)</span>
            <span class="legend-item"><span class="legend-box" style="background:${COLORS.orange}"></span>최다 매물대</span>
          </div>

          <div class="chart-card">
            <div class="chart-card-head">
              <div class="chart-card-title">
                <span class="chart-dot" style="background:${COLORS.ok}"></span>
                <span>실전 종합 차트 · 단계별 분할 대응</span>
              </div>
              <span class="chart-pill-tag tint-ok">나누어 대응</span>
            </div>
            <div class="canvas-box h-tall">
              <canvas id="canvas-p4" class="chart-canvas" aria-label="지지선 저항선 매물대 종합 분할 대응 애니메이션 차트"></canvas>
            </div>
          </div>

          ${renderPlaybackBarHtml(false)}

          <div class="tip-box" id="p4-step-tip"></div>
        </div>
      `;

      const stepTint = (s) => (s === 1 ? 'active-up' : s === 2 ? 'active-warn' : 'active-down');

      function updateP4Tip(step) {
        const box = $id('p4-step-tip');
        if (!box) return;
        if (step === 1) {
          box.className = 'tip-box tint-up';
          box.innerHTML = '<div class="tip-title">① 바닥 버팀 확인 (일부 매수)</div>예전에 버텼던 빨간 바닥선에서 하락이 멈추고 빨간 봉이 나올 때, 한 번에 다 사지 말고 <strong>일부만 나누어 매수</strong>해요.';
        } else if (step === 2) {
          box.className = 'tip-box tint-warn';
          box.innerHTML = '<div class="tip-title">② 천장 · 주황 매물대 도달 (일부 수익 챙기기)</div>파란 천장선과 주황 매물대가 겹친 곳은 막히기 쉬워요. 욕심을 조금 줄이고 <strong>일부 수익을 챙겨 두면</strong> 마음이 편해져요.';
        } else {
          box.className = 'tip-box tint-down';
          box.innerHTML = '<div class="tip-title">③ 돌파 확인 후 판단 (지켜보기)</div>천장 바로 아래에서 성급히 따라 사지 말고, <strong>거래량과 함께 확실히 뚫고 안착하는지</strong> 아니면 다시 내려오는지 보고 대응해요.';
        }
      }

      pageViewport.querySelectorAll('.p4-step-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const s = parseInt(btn.dataset.step, 10);
          appState.p4Step = s;
          highlightStepButtons('.p4-step-btn', s, stepTint);
          updateP4Tip(s);
          const jumpMap = { 1: T1 + 450, 2: T2 + 450, 3: T3 };
          pauseAt(jumpMap[s]);
        });
      });

      bindPlaybackBar();
      highlightStepButtons('.p4-step-btn', appState.p4Step || 1, stepTint);
      updateP4Tip(appState.p4Step || 1);

      const canvas = $id('canvas-p4');
      const candles = DATASETS.p4Candles;
      let lastAutoStep = -1;

      appState.activeRenderers = [(rawElapsed) => {
        const elapsed = rawElapsed % T_CYCLE;
        const theme = getCanvasTheme();
        const { ctx, w, h } = syncCanvasSize(canvas);
        fillChartBg(ctx, w, h, theme);

        const padL = 14, padR = 12, padT = 24, padB = 18;
        const vpMaxW = Math.round((w - padL - padR) * 0.25);
        const candleAreaW = (w - padL - padR) - vpMaxW - 22;
        const plotH = h - padT - padB;
        const minV = 14, maxV = 92;

        const xForIdx = (i) => padL + (i / (candles.length - 1)) * candleAreaW;
        const yForVal = (v) => padT + ((maxV - v) / (maxV - minV)) * plotH;

        let drawnCount = 0;
        let autoStep = 1;
        if (elapsed < T1) {
          drawnCount = 16 * easeOutCubic(elapsed / T1);
          autoStep = 1;
        } else if (elapsed < T1_HOLD) {
          drawnCount = 16;
          autoStep = 1;
        } else if (elapsed < T2) {
          drawnCount = 16 + 4 * easeInOutQuad((elapsed - T1_HOLD) / (T2 - T1_HOLD));
          autoStep = 2;
        } else if (elapsed < T2_HOLD) {
          drawnCount = 20;
          autoStep = 2;
        } else {
          drawnCount = 20 + (candles.length - 20) * easeOutCubic(Math.min(1, (elapsed - T2_HOLD) / (T3 - T2_HOLD)));
          autoStep = 3;
        }

        if (!appState.isPaused && autoStep !== lastAutoStep) {
          lastAutoStep = autoStep;
          highlightStepButtons('.p4-step-btn', autoStep, stepTint);
          updateP4Tip(autoStep);
        }

        drawSoftGrid(ctx, padL, w - padR, padT, plotH, theme, 3);

        // 오른쪽 매물대 + 주황 최다 매물대 띠
        drawVolumeProfile(ctx, DATASETS.p4Bins, yForVal, padL, w - padR, vpMaxW, Math.min(1, elapsed / 750), theme, {
          pulseSec: elapsed / 1000
        });

        // 빨간 바닥선 + 파란 천장선
        const supY = yForVal(DATASETS.p4Sup);
        const resY = yForVal(DATASETS.p4Res);
        drawHorizontalLevel(ctx, padL, w - padR - vpMaxW + 8, supY, COLORS.up, '바닥 (지지선)', 'left', 1, theme, { labelPos: 'below', lineWidth: 2.4 });
        drawHorizontalLevel(ctx, padL, w - padR - vpMaxW + 8, resY, COLORS.down, '천장 (저항선)', 'left', 1, theme, { labelPos: 'above', lineWidth: 2.4 });

        const candleW = Math.max(6, (candleAreaW / candles.length) * 0.56);
        drawSequentialCandles(ctx, candles, xForIdx, yForVal, drawnCount, candleW, theme, { showGhostFuture: false });

        // ① 바닥 버팀 확인 (14번 봉)
        if (elapsed >= T1) {
          const a1 = Math.min(1, (elapsed - T1) / 380);
          const x1 = xForIdx(14);
          drawPulseMarker(ctx, x1, supY, COLORS.up, (elapsed - T1) / 1000, theme, 0.92);
          drawCalloutBadge(ctx, '① 바닥 버팀 (일부 매수)', x1, supY, 'below', COLORS.up, w, h, theme, {
            fontSize: 12, height: 25, offset: 14, alpha: a1
          });
        }

        // ② 천장 · 주황 매물대 도달 (19번 봉)
        if (elapsed >= T2) {
          const a2 = Math.min(1, (elapsed - T2) / 380);
          const x2 = xForIdx(19);
          drawPulseMarker(ctx, x2, resY, COLORS.orange, (elapsed - T2) / 1000, theme, 0.95);
          drawCalloutBadge(ctx, '② 막힐 자리 (일부 수익)', x2 - 22, resY, 'above', COLORS.orange, w, h, theme, {
            fontSize: 12, height: 25, offset: 16, textColor: '#0F172A', alpha: a2
          });
        }

        // ③ 방향 확인 후 대응 (갈림길 점선 화살표 2개: 뚫고 안착 vs 다시 내려옴)
        if (elapsed >= T2_HOLD + 200) {
          const a3 = easeOutCubic(Math.min(1, (elapsed - (T2_HOLD + 200)) / 550));
          const x3 = xForIdx(20);
          const y3 = yForVal(candles[20].close);

          ctx.save();
          ctx.globalAlpha = a3;
          ctx.fillStyle = theme.watchShade;
          drawRoundRect(ctx, x3 - 8, resY - 26, 50, 56, 10);
          ctx.fill();

          // 갈림길 점선 2개 (위: 돌파 확인 / 아래: 밀림)
          ctx.setLineDash([4, 3]);
          ctx.lineWidth = 2.4;
          ctx.strokeStyle = COLORS.up;
          ctx.beginPath();
          ctx.moveTo(x3 + 4, y3 - 2);
          ctx.lineTo(x3 + 34, resY - 22);
          ctx.stroke();

          ctx.strokeStyle = COLORS.down;
          ctx.beginPath();
          ctx.moveTo(x3 + 4, y3 + 4);
          ctx.lineTo(x3 + 34, resY + 24);
          ctx.stroke();
          ctx.restore();

          drawCalloutBadge(ctx, '③ 방향 확인 후 대응', x3 + 8, resY + 26, 'below', theme.neutralBadge, w, h, theme, {
            fontSize: 12, height: 25, offset: 12, alpha: a3
          });
        }
      }];
    }

    /* ------------------------- PAGE 5: 주의할 점 (속임수 돌파 & 바닥 이탈) ------------------------- */
    function renderPage5() {
      const mode = appState.p5Mode; // 'compare' | 'fake' | 'real'
      const isCompare = mode === 'compare';

      pageViewport.innerHTML = `
        <div class="page-enter">
          <span class="section-kicker tint-warn">5단계 · 주의할 점</span>
          <h2 class="page-heading">속임수 돌파(가짜 돌파) &amp; 바닥 이탈</h2>
          <p class="page-lead">
            선을 잠깐 넘었다가 도로 돌아오는 <span class="accent-warn">'속임수'</span>가 많아요. 꼬리만 넘고 거래량이 적으면 조심해야 해요.
          </p>

          <div class="seg-tabs cols-3">
            <button type="button" data-p5-mode="compare" class="seg-tab-btn p5-tab ${mode === 'compare' ? 'active' : ''}">위아래 비교</button>
            <button type="button" data-p5-mode="fake" class="seg-tab-btn p5-tab ${mode === 'fake' ? 'active down' : ''}">속임수 돌파 (주의)</button>
            <button type="button" data-p5-mode="real" class="seg-tab-btn p5-tab ${mode === 'real' ? 'active up' : ''}">진짜 돌파 (참고)</button>
          </div>

          <div class="charts-stack">
            ${(isCompare || mode === 'fake') ? `
              <div class="chart-card">
                <div class="chart-card-head">
                  <div class="chart-card-title">
                    <span class="chart-dot" style="background:${COLORS.down}"></span>
                    <span>⚠ 속임수 돌파 (꼬리만 넘음 + 거래량 부족)</span>
                  </div>
                  <span class="chart-pill-tag tint-down">주의</span>
                </div>
                <div class="canvas-box ${isCompare ? 'h-compare-vol' : 'h-tall'}">
                  <canvas id="canvas-p5-fake" class="chart-canvas" aria-label="윗꼬리만 넘고 거래량이 부족한 속임수 돌파 차트"></canvas>
                </div>
              </div>
            ` : ''}

            ${(isCompare || mode === 'real') ? `
              <div class="chart-card">
                <div class="chart-card-head">
                  <div class="chart-card-title">
                    <span class="chart-dot" style="background:${COLORS.up}"></span>
                    <span>✓ 진짜 돌파 (몸통 확실히 넘음 + 거래량 폭발)</span>
                  </div>
                  <span class="chart-pill-tag tint-up">참고</span>
                </div>
                <div class="canvas-box ${isCompare ? 'h-compare-vol' : 'h-tall'}">
                  <canvas id="canvas-p5-real" class="chart-canvas" aria-label="몸통 전체가 돌파하고 거래량이 급증한 진짜 돌파 차트"></canvas>
                </div>
              </div>
            ` : ''}
          </div>

          ${renderPlaybackBarHtml(false)}

          <div class="tip-box tint-warn">
            <div class="tip-title">⚠ 바닥(지지선) 이탈도 꼭 조심하세요</div>
            반대로 <strong class="text-strong">바닥(지지선)이 깨졌는데</strong> "곧 오르겠지" 하고 버티면 손실이 커질 수 있어 주의가 필요해요.
          </div>
        </div>
      `;

      pageViewport.querySelectorAll('.p5-tab').forEach((btn) => {
        btn.addEventListener('click', () => {
          appState.p5Mode = btn.dataset.p5Mode;
          mountCurrentPage();
        });
      });

      bindPlaybackBar();

      const T_BREAK = 2100;
      const T_HOLD = 3350; // 1.25초 멈칫
      const T_END = 4800;
      const T_CYCLE = 7300;

      const makeP5Renderer = (canvasId, candles, isFake) => {
        const canvas = $id(canvasId);
        if (!canvas) return null;

        return (rawElapsed) => {
          const elapsed = rawElapsed % T_CYCLE;
          const theme = getCanvasTheme();
          const { ctx, w, h } = syncCanvasSize(canvas);
          fillChartBg(ctx, w, h, theme);

          const padL = 14, padR = 14, padT = 16;
          const splitY = Math.round(h * 0.69);
          const plotW = w - padL - padR;
          const plotH = splitY - padT - 6;
          const minV = 22, maxV = 96;

          const xForIdx = (i) => padL + (i / (candles.length - 1)) * plotW;
          const yForVal = (v) => padT + ((maxV - v) / (maxV - minV)) * plotH;

          let drawnCount = 0;
          if (elapsed < T_BREAK) {
            drawnCount = 14 * easeOutCubic(elapsed / T_BREAK);
          } else if (elapsed < T_HOLD) {
            drawnCount = 14; // 13번 봉 직후 1.25초 멈칫!
          } else {
            drawnCount = 14 + (candles.length - 14) * easeOutCubic(Math.min(1, (elapsed - T_HOLD) / (T_END - T_HOLD)));
          }

          drawSoftGrid(ctx, padL, w - padR, padT, plotH, theme, 2);

          const resY = yForVal(DATASETS.p5ResLevel);
          drawHorizontalLevel(ctx, padL, w - padR, resY, COLORS.down, '천장 (저항선)', 'left', 1, theme, {
            labelPos: 'above',
            lineWidth: 2.3
          });

          const candleW = Math.max(6.5, (plotW / candles.length) * 0.56);
          drawSequentialCandles(ctx, candles, xForIdx, yForVal, drawnCount, candleW, theme, {
            highlightIdx: elapsed >= T_BREAK ? 13 : -1
          });

          const { volTop, volH } = drawVolumePane(ctx, candles, xForIdx, drawnCount, candleW, splitY, h, padL, w - padR, theme, {
            surgeIndices: isFake ? [] : [13, 14],
            weakIndices: isFake ? [12, 13] : []
          });

          // 13번 봉 멈칫 & 비교 말풍선
          if (elapsed >= T_BREAK) {
            const a = Math.min(1, (elapsed - T_BREAK) / 360);
            const bx = xForIdx(13);

            if (isFake) {
              const wickTopY = yForVal(candles[13].high);
              drawPulseMarker(ctx, bx, wickTopY + 3, COLORS.orange, (elapsed - T_BREAK) / 1000, theme, 0.85);

              drawCalloutBadge(ctx, '꼬리만 살짝! 거래량 부족 → 속임수', bx - 10, wickTopY, 'above', theme.neutralBadge, w, splitY, theme, {
                fontSize: isCompare ? 11.6 : 12.6, height: isCompare ? 24 : 26, offset: 8, alpha: a
              });

              drawCalloutBadge(ctx, '거래량 적음', bx + 42, volTop + volH * 0.45, 'center', theme.neutralBadge, w, h, theme, {
                fontSize: 11.3, height: 21, noPointer: true, alpha: a
              });

              if (elapsed >= T_HOLD) {
                const dnP = easeOutCubic(Math.min(1, (elapsed - T_HOLD) / 600));
                drawThickArrow(ctx, bx + 10, resY + 8, xForIdx(17), yForVal(candles[17].close) - 6, COLORS.down, theme, dnP, 4.2);
              }
            } else {
              const bodyMidY = yForVal((candles[13].open + candles[13].close) / 2);
              drawPulseMarker(ctx, bx, bodyMidY, COLORS.up, (elapsed - T_BREAK) / 1000, theme, 0.9);

              drawCalloutBadge(ctx, '몸통 확실히 돌파 + 거래량 증가!', bx - 12, yForVal(candles[13].high), 'above', COLORS.up, w, splitY, theme, {
                fontSize: isCompare ? 11.6 : 12.6, height: isCompare ? 24 : 26, offset: 8, alpha: a
              });

              // 거래량 폭발 점선 강조
              ctx.save();
              ctx.globalAlpha = a;
              ctx.strokeStyle = COLORS.up;
              ctx.lineWidth = 1.5;
              ctx.setLineDash([4, 3]);
              drawRoundRect(ctx, bx - candleW, volTop - 2, candleW * 2.2, volH + 4, 5);
              ctx.stroke();
              ctx.restore();

              drawCalloutBadge(ctx, '거래량 폭발!', bx + 48, volTop + volH * 0.4, 'center', COLORS.up, w, h, theme, {
                fontSize: 11.3, height: 21, noPointer: true, alpha: a
              });

              if (elapsed >= T_HOLD) {
                const upP = easeOutCubic(Math.min(1, (elapsed - T_HOLD) / 600));
                drawThickArrow(ctx, bx + 12, yForVal(candles[13].close) - 4, xForIdx(17), yForVal(candles[17].close), COLORS.up, theme, upP, 4.2);
              }
            }
          }
        };
      };

      appState.activeRenderers = [];
      if (isCompare || mode === 'fake') {
        const rF = makeP5Renderer('canvas-p5-fake', DATASETS.p5FakeCandles, true);
        if (rF) appState.activeRenderers.push(rF);
      }
      if (isCompare || mode === 'real') {
        const rR = makeP5Renderer('canvas-p5-real', DATASETS.p5RealCandles, false);
        if (rR) appState.activeRenderers.push(rR);
      }
    }

    /* ------------------------- PAGE 6: 실전 확인 (그림 퀴즈 2문제 & 핵심 3줄 정리) ------------------------- */
    function renderPage6() {
      const q1Ans = appState.quizAnswers.q1;
      const q2Ans = appState.quizAnswers.q2;
      const solved = (q1Ans ? 1 : 0) + (q2Ans ? 1 : 0);

      pageViewport.innerHTML = `
        <div class="page-enter">
          <div class="quiz-top-row">
            <span class="section-kicker" style="background:var(--btn-primary-bg);color:var(--btn-primary-text);margin-bottom:0;">6단계 · 실전 확인</span>
            <div class="quiz-status-wrap">
              <span class="quiz-score-label ${solved === 2 ? 'done' : ''}">퀴즈 완료 ${solved} / 2</span>
              ${solved > 0 ? '<button type="button" id="btn-reset-quiz" class="btn-reset-quiz">다시 풀기</button>' : ''}
            </div>
          </div>
          <h2 class="page-heading">그림 퀴즈 &amp; 핵심 3줄 정리</h2>

          <!-- ==================== 퀴즈 1 ==================== -->
          <article class="quiz-card">
            <p class="quiz-q-text">
              <span class="accent-warn">Q1.</span> 주가가 천장선과 주황색 매물대 바로 아래까지 왔어요. 어떻게 보는 게 좋을까요?
            </p>

            <!-- 다크모드 CSS 변수 실시간 연동 SVG 1 -->
            <div class="quiz-svg-box">
              <svg viewBox="0 0 360 144" role="img" aria-label="천장선에 두 번 막히고 오른쪽 주황색 최다 매물대 바로 아래에 주가가 접근한 차트">
                <!-- 주황 최다 매물대 수평 띠 -->
                <rect x="10" y="34" width="340" height="22" fill="#F59E0B" fill-opacity="0.16"/>
                <!-- 은은한 격자 -->
                <line x1="10" y1="68" x2="262" y2="68" stroke="var(--border-main)" stroke-dasharray="3 4"/>
                <line x1="10" y1="104" x2="262" y2="104" stroke="var(--border-main)" stroke-dasharray="3 4"/>

                <!-- 오른쪽에서 왼쪽으로 뻗은 가로 매물대 막대 -->
                <rect x="322" y="14" width="28" height="14" rx="3" fill="#6B7280" fill-opacity="0.35"/>
                <rect x="266" y="34" width="84" height="22" rx="4" fill="#F59E0B"/>
                <rect x="302" y="60" width="48" height="14" rx="3" fill="#6B7280" fill-opacity="0.38"/>
                <rect x="316" y="79" width="34" height="14" rx="3" fill="#6B7280" fill-opacity="0.34"/>
                <rect x="310" y="98" width="40" height="14" rx="3" fill="#6B7280" fill-opacity="0.34"/>
                <rect x="326" y="117" width="24" height="14" rx="3" fill="#6B7280" fill-opacity="0.30"/>

                <!-- 파란 천장선(저항선) -->
                <line x1="10" y1="45" x2="262" y2="45" stroke="#1E88E5" stroke-width="2.4" stroke-dasharray="6 4"/>
                <rect x="14" y="16" width="82" height="20" rx="10" fill="var(--bg-card)" stroke="#1E88E5" stroke-width="1.5"/>
                <text x="55" y="30" text-anchor="middle" fill="#1E88E5" font-size="11" font-weight="800">천장 (저항선)</text>

                <!-- 1번, 2번 막힘 후 3번째 접근 캔들 -->
                <rect x="28" y="94" width="8" height="16" rx="1.5" fill="#E53935"/>
                <rect x="44" y="74" width="8" height="20" rx="1.5" fill="#E53935"/>
                <line x1="64" y1="45" x2="64" y2="74" stroke="#E53935" stroke-width="1.6"/>
                <rect x="60" y="52" width="8" height="18" rx="1.5" fill="#E53935"/>
                <circle cx="64" cy="45" r="7" fill="#1E88E5"/>
                <text x="64" y="48.5" text-anchor="middle" fill="#FFFFFF" font-size="9.5" font-weight="900">1</text>

                <rect x="82" y="64" width="8" height="20" rx="1.5" fill="#1E88E5"/>
                <rect x="100" y="84" width="8" height="18" rx="1.5" fill="#1E88E5"/>
                <rect x="118" y="70" width="8" height="16" rx="1.5" fill="#E53935"/>
                <line x1="142" y1="45" x2="142" y2="70" stroke="#E53935" stroke-width="1.6"/>
                <rect x="138" y="50" width="8" height="18" rx="1.5" fill="#E53935"/>
                <circle cx="142" cy="45" r="7" fill="#1E88E5"/>
                <text x="142" y="48.5" text-anchor="middle" fill="#FFFFFF" font-size="9.5" font-weight="900">2</text>

                <rect x="160" y="64" width="8" height="22" rx="1.5" fill="#1E88E5"/>
                <rect x="180" y="84" width="8" height="18" rx="1.5" fill="#1E88E5"/>
                <rect x="200" y="70" width="8" height="16" rx="1.5" fill="#E53935"/>
                <line x1="224" y1="49" x2="224" y2="72" stroke="#E53935" stroke-width="1.8"/>
                <rect x="220" y="52" width="9" height="17" rx="1.5" fill="#E53935"/>

                <!-- 현재 접근 강조 원 -->
                <circle cx="224" cy="50" r="12" fill="#F59E0B" fill-opacity="0.22" stroke="#F59E0B" stroke-width="2" stroke-dasharray="3 2"/>
                <text x="308" y="49" text-anchor="middle" fill="#0F172A" font-size="10.5" font-weight="900">거래 최다</text>
              </svg>
            </div>

            <div class="quiz-options">
              ${[
                { id: '1', text: '① 무조건 뚫고 급등하니 지금 전액 매수한다' },
                { id: '2', text: '② 예전 거래가 많이 몰린 자리라 멈칫할 수 있어 조심한다' },
                { id: '3', text: '③ 주황색 막대는 거래가 적다는 뜻이라 신경 안 써도 된다' }
              ].map((opt) => {
                let cls = '';
                if (q1Ans === opt.id) cls = opt.id === '2' ? 'correct' : 'wrong';
                else if (q1Ans && opt.id === '2') cls = 'reveal-correct';
                return `<button type="button" data-quiz="q1" data-choice="${opt.id}" class="quiz-opt-btn ${cls}">${opt.text}</button>`;
              }).join('')}
            </div>

            ${q1Ans ? `
              <div class="quiz-feedback ${q1Ans === '2' ? 'tint-ok' : 'tint-up'}">
                ${q1Ans === '2'
                  ? '<strong>정답이에요! 👏</strong> 이미 두 번이나 막힌 천장선에 <strong>가장 많이 거래된 주황색 매물대</strong>까지 겹쳐 있어요. 본전 매도가 쏟아져 멈칫하기 쉬우니 성급히 추격하지 말고 조심해야 해요.'
                  : '<strong>아쉬워요, 정답은 ②번이에요!</strong> 주황색 긴 막대는 지난 6개월간 거래가 가장 몰린 구간이에요. 게다가 이미 두 번 막힌 천장선이라 멈칫하거나 밀릴 가능성이 크니 조심해야 해요.'}
              </div>
            ` : ''}
          </article>

          <!-- ==================== 퀴즈 2 ==================== -->
          <article class="quiz-card">
            <p class="quiz-q-text">
              <span class="accent-up">Q2.</span> 여러 번 막히던 천장을 뚫은 뒤, 다시 그 선까지 내려와 버티고 있어요. 이 선은 이제 어떤 역할일까요?
            </p>

            <!-- 다크모드 CSS 변수 실시간 연동 SVG 2 -->
            <div class="quiz-svg-box">
              <svg viewBox="0 0 360 156" role="img" aria-label="천장선을 거래량과 함께 뚫고 올라간 뒤 같은 선까지 내려와 빨간 봉으로 버티는 차트">
                <!-- 상단 차트 & 하단 거래량 구분선 -->
                <line x1="12" y1="112" x2="348" y2="112" stroke="var(--border-main)" stroke-width="1.2"/>
                <text x="14" y="125" fill="var(--text-muted)" font-size="10.5" font-weight="800">거래량</text>

                <!-- 왼쪽 옛 천장선(파랑) -> 오른쪽 새 바닥선(빨강) -->
                <line x1="12" y1="64" x2="176" y2="64" stroke="#1E88E5" stroke-width="2.2" stroke-dasharray="6 4" stroke-opacity="0.7"/>
                <line x1="176" y1="64" x2="348" y2="64" stroke="#E53935" stroke-width="2.8"/>

                <rect x="16" y="40" width="58" height="18" rx="9" fill="var(--bg-card)" stroke="#1E88E5" stroke-width="1.3"/>
                <text x="45" y="52.5" text-anchor="middle" fill="#1E88E5" font-size="10" font-weight="800">옛 천장</text>

                <rect x="276" y="72" width="66" height="19" rx="9.5" fill="#E53935"/>
                <text x="309" y="85" text-anchor="middle" fill="#FFFFFF" font-size="10.5" font-weight="800">어떤 역할?</text>

                <!-- 막힘 2회 + 장대양봉 돌파 + 되돌림 버팀 캔들 -->
                <rect x="34" y="84" width="8" height="16" rx="1.5" fill="#E53935"/>
                <line x1="58" y1="64" x2="58" y2="86" stroke="#E53935" stroke-width="1.6"/>
                <rect x="54" y="68" width="8" height="14" rx="1.5" fill="#E53935"/>
                <rect x="76" y="78" width="8" height="16" rx="1.5" fill="#1E88E5"/>
                <line x1="108" y1="64" x2="108" y2="86" stroke="#E53935" stroke-width="1.6"/>
                <rect x="104" y="68" width="8" height="15" rx="1.5" fill="#E53935"/>
                <rect x="128" y="76" width="8" height="14" rx="1.5" fill="#1E88E5"/>
                <rect x="150" y="69" width="8" height="12" rx="1.5" fill="#E53935"/>

                <!-- 거래량 실린 장대양봉 돌파! -->
                <line x1="176" y1="24" x2="176" y2="70" stroke="#E53935" stroke-width="1.8"/>
                <rect x="171" y="29" width="10" height="39" rx="1.8" fill="#E53935"/>

                <rect x="198" y="22" width="8" height="14" rx="1.5" fill="#E53935"/>
                <rect x="220" y="32" width="8" height="16" rx="1.5" fill="#1E88E5"/>
                <rect x="242" y="48" width="8" height="14" rx="1.5" fill="#1E88E5"/>

                <!-- 같은 선 위에서 버티고 반등! -->
                <line x1="266" y1="45" x2="266" y2="64" stroke="#E53935" stroke-width="1.8"/>
                <rect x="262" y="48" width="9" height="14" rx="1.5" fill="#E53935"/>
                <circle cx="266" cy="64" r="10" fill="#E53935" fill-opacity="0.22" stroke="#E53935" stroke-width="2"/>

                <rect x="288" y="34" width="9" height="17" rx="1.5" fill="#E53935"/>

                <!-- 하단 거래량 막대 (돌파 시점 폭발!) -->
                <rect x="54" y="136" width="8" height="12" rx="1.5" fill="#E53935" fill-opacity="0.4"/>
                <rect x="76" y="139" width="8" height="9" rx="1.5" fill="#1E88E5" fill-opacity="0.4"/>
                <rect x="104" y="135" width="8" height="13" rx="1.5" fill="#E53935" fill-opacity="0.4"/>
                <rect x="128" y="140" width="8" height="8" rx="1.5" fill="#1E88E5" fill-opacity="0.4"/>
                <rect x="150" y="134" width="8" height="14" rx="1.5" fill="#E53935" fill-opacity="0.5"/>
                <rect x="171" y="116" width="10" height="32" rx="1.8" fill="#E53935"/>
                <rect x="198" y="124" width="8" height="24" rx="1.5" fill="#E53935" fill-opacity="0.8"/>
                <rect x="220" y="137" width="8" height="11" rx="1.5" fill="#1E88E5" fill-opacity="0.4"/>
                <rect x="242" y="138" width="8" height="10" rx="1.5" fill="#1E88E5" fill-opacity="0.4"/>
                <rect x="262" y="130" width="9" height="18" rx="1.5" fill="#E53935" fill-opacity="0.75"/>
                <rect x="288" y="126" width="9" height="22" rx="1.5" fill="#E53935" fill-opacity="0.85"/>
              </svg>
            </div>

            <div class="quiz-options">
              ${[
                { id: '1', text: '① 든든한 바닥(지지선)으로 역할이 바뀌었다' },
                { id: '2', text: '② 여전히 천장이라 곧바로 폭락한다' },
                { id: '3', text: '③ 한 번 뚫렸으니 이제 아무 의미가 없다' }
              ].map((opt) => {
                let cls = '';
                if (q2Ans === opt.id) cls = opt.id === '1' ? 'correct' : 'wrong';
                else if (q2Ans && opt.id === '1') cls = 'reveal-correct';
                return `<button type="button" data-quiz="q2" data-choice="${opt.id}" class="quiz-opt-btn ${cls}">${opt.text}</button>`;
              }).join('')}
            </div>

            ${q2Ans ? `
              <div class="quiz-feedback ${q2Ans === '1' ? 'tint-ok' : 'tint-up'}">
                ${q2Ans === '1'
                  ? '<strong>정확해요! 👏</strong> 거래량과 함께 힘차게 천장을 뚫고 올라가면, 이제 그 자리는 <strong>든든한 새 바닥(지지선)</strong>으로 역할이 바뀌어 주가를 받쳐 줍니다.'
                  : '<strong>아쉬워요, 정답은 ①번이에요!</strong> 여러 번 막히던 천장을 거래량과 함께 뚫고 올라가면, 이제 그 자리는 반대로 주가를 받쳐 주는 <strong>든든한 바닥(지지선)</strong>으로 변신해요.'}
              </div>
            ` : ''}
          </article>

          <!-- ==================== 핵심 3줄 정리 카드 ==================== -->
          <section class="summary-card">
            <h3 class="summary-head">
              <span class="summary-check-icon">✓</span>
              <span>핵심 3줄 정리</span>
            </h3>
            <ol class="summary-list">
              <li>
                <span class="summary-num">1</span>
                <span><strong style="color:#FFFFFF;">두 번 이상 부딪힌 자리:</strong> 한 번은 우연, 두 번 이상 막히면 <strong style="color:#93C5FD;">천장(저항선)</strong>, 버티면 <strong style="color:#FCA5A5;">바닥(지지선)</strong>.</span>
              </li>
              <li>
                <span class="summary-num">2</span>
                <span><strong style="color:#FFFFFF;">주황색 매물대 = 거래 최다 구간:</strong> 오른쪽 막대가 길수록 예전에 많이 사고판 가격이라 주가가 멈칫하기 쉬움.</span>
              </li>
              <li>
                <span class="summary-num">3</span>
                <span><strong style="color:#FFFFFF;">돌파할 땐 거래량 &amp; 역할 바뀜 확인:</strong> 꼬리만 넘고 거래량이 적으면 속임수, 힘차게 뚫으면 옛 천장이 새 바닥으로 변신.</span>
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
          appState.quizAnswers = { q1: null, q2: null };
          renderPage6();
          showToast('퀴즈를 처음부터 다시 풀 수 있어요');
        });
      }

      appState.activeRenderers = [];
    }

    /**
     * ============================================================================
     * 6. 상단 탭 · 하단 도트 · 스와이프 · 키보드 · 리사이즈 제어
     * ============================================================================
     */
    function renderTopNavAndDots() {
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

      footerDots.innerHTML = PAGES_META.map((p) => {
        const active = p.id === appState.currentPage;
        return `<span class="page-dot ${active ? 'active' : ''}"></span>`;
      }).join('');

      pageCounterBadge.textContent = `${appState.currentPage} / 6`;
      btnPrev.disabled = appState.currentPage <= 1;
      btnNextLabel.textContent = appState.currentPage === 6 ? '1단계부터 다시 보기 ↺' : '다음 ▶';
    }

    function mountCurrentPage() {
      stopAnimation();
      appState.activeRenderers = [];
      renderTopNavAndDots();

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
      const target = Math.max(1, Math.min(6, pageNum));
      if (target === appState.currentPage) return;
      appState.currentPage = target;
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

    // 키보드 좌우 화살표 지원
    on(window, 'keydown', (e) => {
      if (e.key === 'ArrowRight' && appState.currentPage < 6) goToPage(appState.currentPage + 1);
      else if (e.key === 'ArrowLeft' && appState.currentPage > 1) goToPage(appState.currentPage - 1);
    });

    // 터치 좌우 스와이프 지원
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

    // 창 크기 변경 시 DPR 재계산 및 정지 상태 포함 즉시 재렌더링
    let resizeTimer = null;
    on(window, 'resize', () => {
      if (resizeTimer) clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        renderCurrentFrameImmediately();
      }, 60);
    });

    btnCloseModal.addEventListener('click', () => onClose());

    mountCurrentPage();
  
  return () => {
    stopAnimation();
    if (resizeTimer) clearTimeout(resizeTimer); if (toastTimer) clearTimeout(toastTimer);
    cleanups.forEach((fn) => fn());
    root.innerHTML = '';
  };
}
