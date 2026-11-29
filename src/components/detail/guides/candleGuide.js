/* eslint-disable */
// 원본: 제미나이가 만든 「캔들」 6단계 가이드(HTML)를 앱 팝업 안에서 돌도록 옮긴 것.
// 그림·문구는 원본 그대로. 바꾼 점: root 안에서만 DOM 을 찾고, 자체 밝게/어둡게 버튼 대신 앱의
// <html class="dark"> 를 따르며(바뀌면 그림도 다시 그림), 닫으면 애니메이션·이벤트를 모두 정리한다.

/**
 * @param {HTMLElement} root
 * @param {{ onClose: () => void }} opts
 * @returns {() => void} 정리 함수
 */
export function mountCandleGuide(root, { onClose }) {
  root.innerHTML = `<div class="popup-shell" id="app-modal" role="dialog" aria-labelledby="modal-main-title">
    <!-- 토스트 안내 배너 (alert 미사용) -->
    <div id="toast-banner" class="toast-banner" aria-live="polite">안내</div>

    <!-- ================================================================
         1. 상단 헤더 & 6단계 탭 바
         ================================================================ -->
    <header class="popup-header">
      <div class="header-top">
        <div class="header-title-wrap">
          <div class="header-meta-row">
            <span class="badge-help">차트 도움말 · 5~9/9</span>
            <span class="badge-page-num" id="page-counter-badge">1 / 6</span>
          </div>
          <h1 class="modal-title" id="modal-main-title">캔들 읽는 법 &amp; 대표 패턴</h1>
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
         2. 동적 페이지 본문 영역 (좌우 스와이프 지원)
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
     *    - 오름·양봉·강세: 빨강 #E53935
     *    - 내림·음봉·약세: 파랑 #1E88E5
     *    - 보합·보조: 회색 #6B7280
     *    - 보조 강조: 주황 #F59E0B, 초록 #10B981, 보라 #8B5CF6
     * ============================================================================
     */
    const COLORS = {
      up: '#E53935',
      down: '#1E88E5',
      gray: '#6B7280',
      orange: '#F59E0B',
      green: '#10B981',
      purple: '#8B5CF6'
    };

    const PAGES_META = [
      { id: 1, hash: 'candle',    pill: '1. 캔들기본' },
      { id: 2, hash: 'hammer',    pill: '2. 망치형' },
      { id: 3, hash: 'longbull',  pill: '3. 장대양봉' },
      { id: 4, hash: 'engulfing', pill: '4. 장악형' },
      { id: 5, hash: 'caution',   pill: '5. 실전주의' },
      { id: 6, hash: 'quiz',      pill: '6. 실전퀴즈' }
    ];

    function isDarkMode() {
      return document.documentElement.classList.contains('dark');
    }

    /**
     * 현재 테마(라이트/다크)에 맞춘 Canvas 팔레트 반환
     * - 테마를 바꿔도 재생 위치 초기화 없이 즉시 새 팔레트로 다시 그림
     */
    function getCanvasTheme() {
      const dark = isDarkMode();
      return {
        dark,
        bg: dark ? '#0F172A' : '#F8FAFC',
        panelBg: dark ? 'rgba(30, 41, 59, 0.55)' : 'rgba(241, 245, 249, 0.72)',
        grid: dark ? 'rgba(148, 163, 184, 0.16)' : '#E2E8F0',
        divider: dark ? '#26344B' : '#CBD5E1',
        textMain: dark ? '#F8FAFC' : '#0F172A',
        textSub: dark ? '#CBD5E1' : '#334155',
        textMuted: dark ? '#94A3B8' : '#64748B',
        dotStroke: dark ? '#0F172A' : '#F8FAFC',
        badgeShadow: dark ? 'rgba(0, 0, 0, 0.55)' : 'rgba(15, 23, 42, 0.16)',
        pillBg: dark ? '#1E293B' : '#FFFFFF',
        candleFutureAlpha: dark ? 0.12 : 0.09,

        // 거래량 막대 색상
        volFuture: dark ? 'rgba(148, 163, 184, 0.16)' : '#E2E8F0',
        volGray: dark ? 'rgba(148, 163, 184, 0.44)' : 'rgba(107, 114, 128, 0.42)',
        volUpSoft: dark ? 'rgba(229, 57, 53, 0.55)' : 'rgba(229, 57, 53, 0.42)',
        volDownSoft: dark ? 'rgba(30, 136, 229, 0.55)' : 'rgba(30, 136, 229, 0.42)',

        // 강조 틴트
        upGlow: dark ? 'rgba(229, 57, 53, 0.25)' : 'rgba(229, 57, 53, 0.14)',
        downGlow: dark ? 'rgba(30, 136, 229, 0.25)' : 'rgba(30, 136, 229, 0.14)',
        warnGlow: dark ? 'rgba(245, 158, 11, 0.24)' : 'rgba(245, 158, 11, 0.15)',
        neutralBadge: dark ? '#334155' : '#475569',
        guideLine: dark ? 'rgba(203, 213, 225, 0.58)' : 'rgba(71, 85, 105, 0.55)'
      };
    }

    /**
     * ============================================================================
     * 2. 페이지별 정밀 합성 데이터셋 (장중 경로 · OHLC 캔들 · 거래량)
     *    - 실제 종목명·가격 숫자·날짜 절대 미표시 (0~100 상대 좌표계)
     * ============================================================================
     */
    const DATASETS = {
      // [Page 1] 하루 장중 경로 -> 양봉 / 음봉 (정확한 대칭)
      // open: 34, low: 18, high: 84, close: 68 (양봉) / 음봉은 100 - y
      p1BullPath: [
        { t: 0.00, v: 34 }, // 시가(시작·아래)
        { t: 0.14, v: 26 },
        { t: 0.24, v: 18 }, // 저가(최저)
        { t: 0.40, v: 42 },
        { t: 0.56, v: 58 },
        { t: 0.72, v: 84 }, // 고가(최고)
        { t: 0.86, v: 74 },
        { t: 1.00, v: 68 }  // 종가(끝·위)
      ],
      p1BearPath: [
        { t: 0.00, v: 66 }, // 시가(시작·위)
        { t: 0.14, v: 74 },
        { t: 0.24, v: 82 }, // 고가(최고)
        { t: 0.40, v: 58 },
        { t: 0.56, v: 42 },
        { t: 0.72, v: 16 }, // 저가(최저)
        { t: 0.86, v: 26 },
        { t: 1.00, v: 32 }  // 종가(끝·아래)
      ],

      // [Page 2A] 내리막 뒤 바닥 망치형(index 6) + 반등 봉
      p2HammerFlow: [
        { open: 84, close: 77, high: 86, low: 75 }, // 0 음봉
        { open: 76, close: 69, high: 78, low: 67 }, // 1 음봉
        { open: 68, close: 60, high: 70, low: 58 }, // 2 음봉
        { open: 61, close: 53, high: 63, low: 51 }, // 3 음봉
        { open: 53, close: 44, high: 55, low: 42 }, // 4 음봉
        { open: 44, close: 37, high: 46, low: 35 }, // 5 음봉
        // 6: 망치형! 짧은 빨간 몸통(36 -> 45, 높이 9), 아래꼬리(36 -> 12, 길이 24 = 몸통의 2.67배), 위꼬리 거의 없음(46)
        { open: 36, close: 45, high: 46.2, low: 12, isHammer: true },
        { open: 46, close: 57, high: 59, low: 44 }, // 7 빨간 반등 봉
        { open: 57, close: 67, high: 69, low: 55 }, // 8 빨간 상승 지속
        { open: 67, close: 75, high: 78, low: 65 }  // 9
      ],

      // [Page 2B] 망치형 하루 속 이야기 (장중 곡선: 오전 급락 -> 오후 강하게 반등)
      p2HammerDayPath: [
        { t: 0.00, v: 64 }, // 시가
        { t: 0.14, v: 48 },
        { t: 0.28, v: 30 },
        { t: 0.42, v: 16 }, // 오전 장중 크게 빠짐(저가)
        { t: 0.56, v: 34 },
        { t: 0.72, v: 56 },
        { t: 0.88, v: 74 },
        { t: 1.00, v: 75 }  // 종가 (시가보다 높게 끝남, 위꼬리 거의 없음)
      ],

      // [Page 3A] 진짜 장대양봉 (평소 작은 봉 + 거래량 평균 26 -> 1.5배선 = 39 -> 당일 거래량 94 폭발!)
      p3VolThreshold: 40, // 평소 거래량 1.5배 점선 기준
      p3RealLongBull: [
        { open: 30, close: 33, high: 35, low: 28, vol: 24 },
        { open: 33, close: 31, high: 35, low: 29, vol: 22 },
        { open: 31, close: 34, high: 36, low: 29, vol: 26 },
        { open: 34, close: 32, high: 36, low: 30, vol: 20 },
        { open: 32, close: 35, high: 37, low: 30, vol: 27 },
        { open: 35, close: 33, high: 37, low: 31, vol: 25 },
        // 6: 진짜 장대양봉! (몸통 34 -> 67, 평소 대비 8배 이상 길이 + 거래량 95)
        { open: 34, close: 67, high: 70, low: 32, vol: 95, isLongBull: true },
        { open: 67, close: 74, high: 77, low: 64, vol: 72 },
        { open: 74, close: 81, high: 84, low: 71, vol: 64 },
        { open: 81, close: 86, high: 89, low: 78, vol: 58 }
      ],

      // [Page 3B] 거래량 부족 주의 (길어 보이는 빨간 봉이지만 거래량이 1.5배선 한참 아래 -> 힘 빠져 밀림)
      p3WeakLongBull: [
        { open: 32, close: 35, high: 37, low: 30, vol: 26 },
        { open: 35, close: 33, high: 37, low: 31, vol: 24 },
        { open: 33, close: 36, high: 38, low: 31, vol: 27 },
        { open: 36, close: 34, high: 38, low: 32, vol: 23 },
        { open: 34, close: 37, high: 39, low: 32, vol: 26 },
        { open: 37, close: 35, high: 39, low: 33, vol: 25 },
        // 6: 거래량 없는 장대양봉(vol: 21) -> 속임수/힘 약함!
        { open: 36, close: 65, high: 69, low: 34, vol: 21, isWeakBull: true },
        { open: 64, close: 55, high: 66, low: 52, vol: 34 },
        { open: 55, close: 46, high: 57, low: 44, vol: 38 },
        { open: 46, close: 39, high: 48, low: 37, vol: 35 }
      ],

      // [Page 4A] 상승 장악형 (8번) — 어제(index 5) 작은 파란 봉, 오늘(index 6) 큰 빨간 봉이 위아래 통째로 감쌈!
      p4BullEngulf: [
        { open: 84, close: 76, high: 86, low: 74 }, // 0
        { open: 76, close: 67, high: 78, low: 65 }, // 1
        { open: 67, close: 58, high: 69, low: 56 }, // 2
        { open: 58, close: 49, high: 60, low: 47 }, // 3
        { open: 49, close: 41, high: 51, low: 39 }, // 4
        // 5: 어제 — 작은 파란 봉 (41 -> 30)
        { open: 41, close: 30, high: 43, low: 28, isYesterday: true },
        // 6: 오늘 — 큰 빨간 봉 (24 -> 52) : 24 < 30(어제 아래 시작), 52 > 41(어제 위 돌파 마감)!
        { open: 24, close: 52, high: 55, low: 21, isToday: true },
        { open: 52, close: 63, high: 66, low: 49 }, // 7
        { open: 63, close: 73, high: 76, low: 60 }, // 8
        { open: 73, close: 81, high: 84, low: 70 }  // 9
      ],

      // [Page 4B] 하락 장악형 (9번) — 상승 장악형의 완벽한 100-y 거울 대칭!
      p4BearEngulf: [
        { open: 16, close: 24, high: 26, low: 14 }, // 0
        { open: 24, close: 33, high: 35, low: 22 }, // 1
        { open: 33, close: 42, high: 44, low: 31 }, // 2
        { open: 42, close: 51, high: 53, low: 40 }, // 3
        { open: 51, close: 59, high: 61, low: 49 }, // 4
        // 5: 어제 — 작은 빨간 봉 (59 -> 70)
        { open: 59, close: 70, high: 72, low: 57, isYesterday: true },
        // 6: 오늘 — 큰 파란 봉 (76 -> 48) : 76 > 70(어제 위 시작), 48 < 59(어제 아래 돌파 마감)!
        { open: 76, close: 48, high: 79, low: 45, isToday: true },
        { open: 48, close: 37, high: 51, low: 34 }, // 7
        { open: 37, close: 27, high: 40, low: 24 }, // 8
        { open: 27, close: 19, high: 30, low: 16 }  // 9
      ],

      // [Page 5A] 위치 비교: 내리막 끝(바닥 망치형) vs 오르막 끝(꼭대기 주의·교수형)
      p5BottomHammer: [
        { open: 84, close: 75, high: 86, low: 73 },
        { open: 75, close: 66, high: 77, low: 64 },
        { open: 66, close: 56, high: 68, low: 54 },
        { open: 56, close: 46, high: 58, low: 44 },
        { open: 46, close: 37, high: 48, low: 35 },
        // 5: 내리막 끝 망치 모양!
        { open: 36, close: 44, high: 45, low: 15, isFocus: true },
        { open: 45, close: 57, high: 59, low: 43 },
        { open: 57, close: 69, high: 71, low: 55 },
        { open: 69, close: 79, high: 82, low: 67 }
      ],
      p5TopHanging: [
        { open: 20, close: 29, high: 31, low: 18 },
        { open: 29, close: 39, high: 41, low: 27 },
        { open: 39, close: 50, high: 52, low: 37 },
        { open: 50, close: 61, high: 63, low: 48 },
        { open: 61, close: 71, high: 73, low: 59 },
        // 5: 오르막 끝 똑같은 망치 모양 (교수형 경고)!
        { open: 72, close: 80, high: 81, low: 51, isFocus: true },
        { open: 77, close: 64, high: 79, low: 61 },
        { open: 64, close: 51, high: 66, low: 49 },
        { open: 51, close: 38, high: 53, low: 35 }
      ],

      // [Page 5B] 다음 날 확인 비교: 안전한 확인(다음 날 빨간 봉 + 거래량 ↑) vs 바로 무너짐(속임수)
      p5NextConfirm: [
        { open: 80, close: 71, high: 82, low: 69, vol: 28 },
        { open: 71, close: 61, high: 73, low: 59, vol: 30 },
        { open: 61, close: 51, high: 63, low: 49, vol: 32 },
        { open: 51, close: 41, high: 53, low: 39, vol: 30 },
        // 4: 망치형 등장
        { open: 38, close: 46, high: 47, low: 18, vol: 46, isPattern: true },
        // 5: 다음 날 빨간 확인 봉 + 거래량 폭발!
        { open: 47, close: 61, high: 63, low: 45, vol: 92, isConfirm: true },
        { open: 61, close: 72, high: 74, low: 59, vol: 74 },
        { open: 72, close: 81, high: 84, low: 70, vol: 66 }
      ],
      p5NextFail: [
        { open: 80, close: 71, high: 82, low: 69, vol: 28 },
        { open: 71, close: 61, high: 73, low: 59, vol: 30 },
        { open: 61, close: 51, high: 63, low: 49, vol: 32 },
        { open: 51, close: 41, high: 53, low: 39, vol: 30 },
        // 4: 똑같은 망치형 등장
        { open: 38, close: 46, high: 47, low: 18, vol: 42, isPattern: true },
        // 5: 다음 날 바로 파란 봉으로 무너짐!
        { open: 44, close: 26, high: 46, low: 23, vol: 78, isConfirm: true },
        { open: 26, close: 18, high: 28, low: 15, vol: 62 },
        { open: 18, close: 13, high: 20, low: 10, vol: 54 }
      ]
    };

    /**
     * ============================================================================
     * 3. Canvas 드로잉 공용 유틸리티 (DPR 레티나 · 클램핑 말풍선 · 실시간 동기화)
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

    function drawSoftGrid(ctx, x1, x2, topY, plotH, theme, rows = 3) {
      ctx.save();
      ctx.strokeStyle = theme.grid;
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 4]);
      for (let i = 1; i <= rows; i++) {
        const y = topY + (plotH * i) / (rows + 1);
        ctx.beginPath();
        ctx.moveTo(x1, y);
        ctx.lineTo(x2, y);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 장중 경로(keyframes)에서 진행률 progress(0~1) 시점까지의 (점 배열, 현재가, 시가, 고가, 저가) 계산
    function sampleIntradayPath(keyframes, progress) {
      const p = Math.max(0, Math.min(1, progress));
      const steps = 80;
      const maxStep = Math.max(1, Math.round(steps * p));
      const samples = [];

      const evalAt = (t) => {
        for (let k = 0; k < keyframes.length - 1; k++) {
          const a = keyframes[k];
          const b = keyframes[k + 1];
          if (t >= a.t && t <= b.t) {
            const local = (t - a.t) / Math.max(1e-5, b.t - a.t);
            // 부드러운 코사인 보간
            const smooth = (1 - Math.cos(local * Math.PI)) / 2;
            return a.v + (b.v - a.v) * smooth;
          }
        }
        return keyframes[keyframes.length - 1].v;
      };

      const openVal = keyframes[0].v;
      let highVal = openVal;
      let lowVal = openVal;
      let curVal = openVal;

      for (let i = 0; i <= maxStep; i++) {
        const t = (i / steps) * (p === 0 ? 0 : 1);
        const clampedT = Math.min(p, t);
        const v = evalAt(clampedT);
        samples.push({ t: clampedT, v });
        if (v > highVal) highVal = v;
        if (v < lowVal) lowVal = v;
        curVal = v;
      }

      return { samples, openVal, closeVal: curVal, highVal, lowVal };
    }

    // 단일 캔들 그리기
    function drawSingleCandle(ctx, x, openY, closeY, highY, lowY, bodyW, color, theme, options = {}) {
      const top = Math.min(openY, closeY);
      const bodyH = Math.max(options.minBodyH || 3, Math.abs(closeY - openY));
      const wickW = options.wickWidth || Math.max(2, bodyW * 0.18);
      const alpha = options.alpha !== undefined ? options.alpha : 1;

      ctx.save();
      ctx.globalAlpha = alpha;

      if (options.glowColor) {
        ctx.save();
        ctx.fillStyle = options.glowColor;
        drawRoundRect(ctx, x - bodyW * 0.85, highY - 5, bodyW * 1.7, (lowY - highY) + 10, 8);
        ctx.fill();
        ctx.restore();
      }

      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = wickW;
      ctx.lineCap = 'round';

      // 위·아래 꼬리
      ctx.beginPath();
      ctx.moveTo(x, highY);
      ctx.lineTo(x, lowY);
      ctx.stroke();

      // 몸통
      if (options.highlightBody) {
        ctx.shadowColor = color;
        ctx.shadowBlur = theme.dark ? 12 : 8;
      }
      drawRoundRect(ctx, x - bodyW / 2, top, bodyW, bodyH, options.radius || 3);
      ctx.fill();

      if (options.outline) {
        ctx.shadowColor = 'transparent';
        ctx.strokeStyle = options.outline;
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      ctx.restore();
    }

    // 캔들 배열 순차 렌더링
    function drawCandleSeries(ctx, candles, xForIdx, yForVal, drawnCount, candleW, theme, options = {}) {
      const highlightIdx = options.highlightIdx !== undefined ? options.highlightIdx : -1;
      const glowColor = options.glowColor || null;
      const customCandleRenderer = options.customCandleRenderer || null;

      for (let i = 0; i < candles.length; i++) {
        const c = candles[i];
        const x = xForIdx(i);
        const appear = Math.max(0, Math.min(1, drawnCount - i));

        if (customCandleRenderer && customCandleRenderer(i, c, x, appear)) {
          continue;
        }

        const isUp = c.close >= c.open;
        const col = isUp ? COLORS.up : COLORS.down;
        const alpha = appear <= 0 ? theme.candleFutureAlpha : (0.28 + 0.72 * appear);

        drawSingleCandle(
          ctx,
          x,
          yForVal(c.open),
          yForVal(c.close),
          yForVal(c.high),
          yForVal(c.low),
          candleW,
          col,
          theme,
          {
            alpha,
            glowColor: i === highlightIdx && appear >= 0.8 ? (glowColor || (isUp ? theme.upGlow : theme.downGlow)) : null,
            radius: 2.2
          }
        );
      }
    }

    // 동심원 펄스 마커
    function drawPulseMarker(ctx, cx, cy, color, pulseSec, theme, scale = 1) {
      ctx.save();
      for (let k = 0; k < 2; k++) {
        const phase = ((pulseSec + k * 0.5) % 1.35) / 1.35;
        const r = (7 + phase * 15) * scale;
        const alpha = (1 - phase) * (theme.dark ? 0.88 : 0.74);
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
      ctx.lineWidth = 2.1;
      ctx.beginPath();
      ctx.arc(cx, cy, 5 * scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // 굵은 방향 화살표
    function drawThickArrow(ctx, x1, y1, x2, y2, color, theme, progress = 1, width = 4.0) {
      if (progress <= 0.02) return;
      const curX = x1 + (x2 - x1) * progress;
      const curY = y1 + (y2 - y1) * progress;
      const angle = Math.atan2(y2 - y1, x2 - x1);
      const headLen = 10.5;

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

    // 세로 치수 브래킷 (예: 아래꼬리 2배 이상, 평소 대비 높이 비교)
    function drawVerticalDimensionBracket(ctx, x, y1, y2, color, label, side, canvasW, theme, alpha = 1) {
      if (alpha <= 0.02) return;
      const top = Math.min(y1, y2);
      const bot = Math.max(y1, y2);
      const tick = side === 'left' ? 6 : -6;

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.1;
      ctx.lineCap = 'round';

      ctx.beginPath();
      ctx.moveTo(x + tick, top);
      ctx.lineTo(x, top);
      ctx.lineTo(x, bot);
      ctx.lineTo(x + tick, bot);
      ctx.stroke();

      if (label) {
        ctx.font = `800 11.4px 'Pretendard', 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif`;
        const tw = ctx.measureText(label).width;
        const pw = tw + 12;
        const ph = 22;
        const midY = (top + bot) / 2;
        let px = side === 'left' ? (x - pw - 5) : (x + 5);
        px = Math.max(5, Math.min(canvasW - pw - 5, px));
        const py = midY - ph / 2;

        drawRoundRect(ctx, px, py, pw, ph, 11);
        ctx.fillStyle = theme.pillBg;
        ctx.fill();
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.4;
        ctx.stroke();

        ctx.fillStyle = color;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, px + pw / 2, py + ph / 2 + 0.5);
      }
      ctx.restore();
    }

    // 경계 클램핑 말풍선 배지 (잘림/겹침 방지)
    function drawCalloutBadge(ctx, text, anchorX, anchorY, direction, bgColor, canvasW, canvasH, theme, options = {}) {
      const fontSize = options.fontSize || 12.2;
      const padX = options.padX || 10;
      const badgeH = options.height || 26;
      const offset = options.offset !== undefined ? options.offset : 15;
      const textColor = options.textColor || '#FFFFFF';
      const borderColor = options.borderColor || (theme.dark ? 'rgba(255,255,255,0.18)' : null);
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

    // 4개 지점(고가/시가/종가/저가) 깔끔한 지시선 + 알약 라벨 (겹침 방지 포함)
    function drawCandleAnatomyCallouts(ctx, candleX, candleHalfW, points, canvasW, topBound, botBound, theme, alpha = 1, compact = false) {
      if (alpha <= 0.02) return;
      const pillH = compact ? 20 : 23;
      const fontSize = compact ? 11.2 : 12.2;
      const minGap = pillH + 3;

      // 위에서 아래로 정렬 후 최소 간격 확보
      const sorted = points.map((p) => ({ ...p, drawY: p.y })).sort((a, b) => a.drawY - b.drawY);
      for (let iter = 0; iter < 6; iter++) {
        for (let i = 1; i < sorted.length; i++) {
          const diff = sorted[i].drawY - sorted[i - 1].drawY;
          if (diff < minGap) {
            const push = (minGap - diff) / 2;
            sorted[i - 1].drawY -= push;
            sorted[i].drawY += push;
          }
        }
        if (sorted[0].drawY < topBound + pillH / 2) sorted[0].drawY = topBound + pillH / 2;
        for (let i = 1; i < sorted.length; i++) {
          if (sorted[i].drawY < sorted[i - 1].drawY + minGap) sorted[i].drawY = sorted[i - 1].drawY + minGap;
        }
        const last = sorted.length - 1;
        if (sorted[last].drawY > botBound - pillH / 2) {
          sorted[last].drawY = botBound - pillH / 2;
          for (let i = last - 1; i >= 0; i--) {
            if (sorted[i].drawY > sorted[i + 1].drawY - minGap) sorted[i].drawY = sorted[i + 1].drawY - minGap;
          }
        }
      }

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = `800 ${fontSize}px 'Pretendard', 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif`;

      sorted.forEach((p) => {
        const startX = candleX + (p.isWick ? 4 : candleHalfW + 3);
        const tw = ctx.measureText(p.label).width;
        const pillW = tw + 14;
        const pillX = Math.min(canvasW - pillW - 6, candleX + candleHalfW + (compact ? 18 : 24));
        const endLineX = pillX - 3;

        // 지시선
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(startX, p.y);
        ctx.lineTo(Math.max(startX + 4, endLineX - 4), p.drawY);
        ctx.lineTo(endLineX, p.drawY);
        ctx.stroke();

        // 끝점 도트
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(startX, p.y, 2.8, 0, Math.PI * 2);
        ctx.fill();

        // 알약 라벨
        drawRoundRect(ctx, pillX, p.drawY - pillH / 2, pillW, pillH, pillH / 2);
        ctx.fillStyle = p.solid ? p.color : theme.pillBg;
        ctx.fill();
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 1.4;
        ctx.stroke();

        ctx.fillStyle = p.solid ? '#FFFFFF' : (theme.dark && p.color === COLORS.gray ? '#CBD5E1' : p.color);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(p.label, pillX + pillW / 2, p.drawY + 0.5);
      });
      ctx.restore();
    }

    // 하단 거래량 막대 패널 (가로 점선 '평소 거래량 1.5배' 옵션 지원)
    function drawVolumePane(ctx, candles, xForIdx, drawnCount, barW, splitY, h, padL, rightX, theme, options = {}) {
      const surgeIndices = options.surgeIndices || [];
      const weakIndices = options.weakIndices || [];
      const thresholdVal = options.thresholdVal || null;
      const thresholdLabel = options.thresholdLabel || '평소 거래량 1.5배';
      const volTop = splitY + 18;
      const volH = h - volTop - 7;

      // 구분선
      ctx.save();
      ctx.strokeStyle = theme.divider;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(padL, splitY);
      ctx.lineTo(rightX, splitY);
      ctx.stroke();

      ctx.font = `800 11.2px 'Pretendard', 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif`;
      ctx.fillStyle = theme.textMuted;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText('거래량', padL, splitY + 3);
      ctx.restore();

      // 거래량 막대
      for (let i = 0; i < candles.length; i++) {
        const c = candles[i];
        const x = xForIdx(i);
        const appear = Math.max(0, Math.min(1, drawnCount - i));
        const bH = Math.max(3, (c.vol / 100) * volH * (appear > 0 ? Math.max(0.25, appear) : 1));
        const isUp = c.close >= c.open;

        ctx.save();
        if (appear <= 0) {
          ctx.fillStyle = theme.volFuture;
        } else if (surgeIndices.includes(i)) {
          ctx.fillStyle = isUp ? COLORS.up : COLORS.down;
          ctx.globalAlpha = 0.96;
        } else if (weakIndices.includes(i)) {
          ctx.fillStyle = theme.volGray;
        } else {
          ctx.fillStyle = options.neutralNormal ? theme.volGray : (isUp ? theme.volUpSoft : theme.volDownSoft);
        }

        drawRoundRect(ctx, x - barW / 2, volTop + volH - bH, barW, bH, 2);
        ctx.fill();
        ctx.restore();
      }

      // 가로 점선 (평소 거래량 1.5배 기준선)
      if (thresholdVal !== null) {
        const ty = volTop + volH - (thresholdVal / 100) * volH;
        ctx.save();
        ctx.strokeStyle = COLORS.orange;
        ctx.lineWidth = 1.6;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.moveTo(padL, ty);
        ctx.lineTo(rightX, ty);
        ctx.stroke();

        ctx.setLineDash([]);
        ctx.font = `800 10.6px 'Pretendard', 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif`;
        const tw = ctx.measureText(thresholdLabel).width;
        const bx = padL + 42;
        const by = ty - 14;
        drawRoundRect(ctx, bx - 4, by - 2, tw + 8, 15, 6);
        ctx.fillStyle = theme.bg;
        ctx.fill();
        ctx.fillStyle = COLORS.orange;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText(thresholdLabel, bx, by);
        ctx.restore();
      }

      return { volTop, volH };
    }

    /**
     * ============================================================================
     * 4. 전역 앱 상태 · 딥링크 파서 · 단일 rAF 루프 · ResizeObserver · 다크모드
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
      p1Step: 0,
      p2Tab: 'flow',      // 'flow' | 'intraday'
      p2Step: 0,
      p3Tab: 'compare',   // 'compare' | 'focus'
      p3Step: 0,
      p4Tab: 'compare',   // 'compare' | 'bull' | 'bear'
      p4Step: 0,
      p5Tab: 'position',  // 'position' | 'nextday'
      quizAnswers: { q1: null, q2: null, q3: null }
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

    /**
     * URL 파라미터(?page=1..6&tab=...) 및 해시(#candle, #hammer, #longbull, #engulfing, #caution, #quiz) 파싱
     * - 앱의 각 패턴 '?' 버튼에서 직접 해당 페이지/세부 탭으로 진입할 수 있도록 지원
     */
    function applyDeepLinkFromUrl() {
      try {
        const params = new URLSearchParams(window.location.search);
        const hashRaw = (window.location.hash || '').replace(/^#/, '').toLowerCase();
        const hashMap = {
          candle: 1,
          hammer: 2,
          longbull: 3,
          engulfing: 4,
          caution: 5,
          quiz: 6
        };

        let targetPage = null;
        if (params.has('page')) {
          const parsed = parseInt(params.get('page'), 10);
          if (!isNaN(parsed) && parsed >= 1 && parsed <= 6) {
            targetPage = parsed;
          }
        }
        if (targetPage === null && hashRaw && hashMap[hashRaw]) {
          targetPage = hashMap[hashRaw];
        }

        if (targetPage !== null) {
          appState.currentPage = targetPage;
        }

        // 세부 탭 파라미터 적용 (?tab=...)
        const tabParam = (params.get('tab') || '').toLowerCase();
        if (tabParam) {
          if (appState.currentPage === 1 && ['compare', 'bull', 'bear'].includes(tabParam)) {
            appState.p1Tab = tabParam;
          } else if (appState.currentPage === 2 && ['flow', 'intraday'].includes(tabParam)) {
            appState.p2Tab = tabParam;
          } else if (appState.currentPage === 3 && ['compare', 'focus'].includes(tabParam)) {
            appState.p3Tab = tabParam;
          } else if (appState.currentPage === 4 && ['compare', 'bull', 'bear'].includes(tabParam)) {
            appState.p4Tab = tabParam;
          } else if (appState.currentPage === 5 && ['position', 'nextday'].includes(tabParam)) {
            appState.p5Tab = tabParam;
          }
        }
      } catch (e) {
        // URL 파싱 불가 환경 무시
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
      appState.p1Step = 0;
      appState.p2Step = 0;
      appState.p3Step = 0;
      appState.p4Step = 0;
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
          pauseBtn.innerHTML = '<span>⏸ 멈춤</span>';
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

    function renderPlaybackBarHtml(includeFreezeToggle = false) {
      if (includeFreezeToggle) {
        return `
          <div class="playback-bar cols-3">
            <button type="button" id="btn-pause-play" class="ctrl-btn secondary"><span>⏸ 멈춤</span></button>
            <button type="button" id="btn-freeze-key" class="ctrl-btn warn"><span>★ 핵심 멈춤</span></button>
            <button type="button" id="btn-replay" class="ctrl-btn primary"><span>↺ 처음부터</span></button>
          </div>
        `;
      }
      return `
        <div class="playback-bar cols-2">
          <button type="button" id="btn-pause-play" class="ctrl-btn secondary"><span>⏸ 멈춤</span></button>
          <button type="button" id="btn-replay" class="ctrl-btn primary"><span>↺ 처음부터</span></button>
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
        btn.classList.remove('active-up', 'active-down', 'active-warn', 'active-ok');
        if (s === activeStep) {
          btn.classList.add(activeClassFn(s));
        }
      });
    }

    /**
     * ============================================================================
     * 5. 6페이지별 UI 및 절차적 애니메이션 렌더러 (Page 1 ~ Page 6)
     * ============================================================================
     */

    /* ------------------------- PAGE 1: 캔들 읽는 법 (5번) ------------------------- */
    function renderPage1() {
      const tab = appState.p1Tab; // 'compare' | 'bull' | 'bear'
      const isCompare = tab === 'compare';

      // 타임라인 (ms): 0~2400 장중 흐름+캔들 실시간 완성 -> 2400~3850(1.45초 멈칫 + 4개 라벨) -> 4800 반복
      const T_DRAW = 2400;
      const T_HOLD = 3850;
      const T_CYCLE = 5600;

      pageViewport.innerHTML = `
        <div class="page-enter">
          <span class="section-kicker tint-up">1단계 · 캔들 기본</span>
          <h2 class="page-heading">캔들(봉) 읽는 법</h2>
          <div class="summary-banner">
            막대 하나가 하루! <strong class="text-strong">몸통</strong>은 시작~끝, <strong class="text-strong">꼬리</strong>는 그날의 최고~최저예요.
          </div>

          <div class="seg-tabs cols-3">
            <button type="button" data-p1-tab="compare" class="seg-tab-btn p1-tab ${tab === 'compare' ? 'active' : ''}">한눈에 비교</button>
            <button type="button" data-p1-tab="bull" class="seg-tab-btn p1-tab ${tab === 'bull' ? 'active up' : ''}">빨강 양봉 크게</button>
            <button type="button" data-p1-tab="bear" class="seg-tab-btn p1-tab ${tab === 'bear' ? 'active down' : ''}">파랑 음봉 크게</button>
          </div>

          ${!isCompare ? `
            <div class="step-btn-grid">
              <button type="button" data-step="1" class="step-jump-btn p1-step-btn">① 장중 흐름</button>
              <button type="button" data-step="2" class="step-jump-btn p1-step-btn">② 몸통 (시작~끝)</button>
              <button type="button" data-step="3" class="step-jump-btn p1-step-btn">③ 꼬리 (최고~최저)</button>
            </div>
          ` : ''}

          <div class="charts-stack">
            ${(isCompare || tab === 'bull') ? `
              <div class="chart-card">
                <div class="chart-card-head">
                  <div class="chart-card-title">
                    <span class="chart-dot" style="background:${COLORS.up}"></span>
                    <span>빨강 양봉 (오른 날)</span>
                  </div>
                  <span class="chart-pill-tag tint-up">아래 시작 → 위 끝 ▲</span>
                </div>
                <div class="canvas-box ${isCompare ? 'h-compare' : 'h-single'}">
                  <canvas id="canvas-p1-bull" class="chart-canvas" aria-label="하루 장중 흐름이 빨강 양봉으로 만들어지는 애니메이션"></canvas>
                </div>
              </div>
            ` : ''}

            ${(isCompare || tab === 'bear') ? `
              <div class="chart-card">
                <div class="chart-card-head">
                  <div class="chart-card-title">
                    <span class="chart-dot" style="background:${COLORS.down}"></span>
                    <span>파랑 음봉 (내린 날)</span>
                  </div>
                  <span class="chart-pill-tag tint-down">위 시작 → 아래 끝 ▼</span>
                </div>
                <div class="canvas-box ${isCompare ? 'h-compare' : 'h-single'}">
                  <canvas id="canvas-p1-bear" class="chart-canvas" aria-label="하루 장중 흐름이 파랑 음봉으로 만들어지는 애니메이션"></canvas>
                </div>
              </div>
            ` : ''}
          </div>

          ${renderPlaybackBarHtml(!isCompare)}

          <div class="tip-box">
            <strong class="accent-up">빨강(양봉)</strong>은 시작보다 <strong class="text-strong">올라서 끝난 날</strong>이라 몸통 아래가 시작, 위가 끝이에요.
            <strong class="accent-down">파랑(음봉)</strong>은 시작보다 <strong class="text-strong">내려서 끝난 날</strong>이라 몸통 위가 시작, 아래가 끝이에요.
          </div>
        </div>
      `;

      pageViewport.querySelectorAll('.p1-tab').forEach((btn) => {
        btn.addEventListener('click', () => {
          appState.p1Tab = btn.dataset.p1Tab;
          appState.p1Step = 0;
          mountCurrentPage();
        });
      });

      const stepClassFn = () => (tab === 'bull' ? 'active-up' : 'active-down');
      pageViewport.querySelectorAll('.p1-step-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const s = parseInt(btn.dataset.step, 10);
          appState.p1Step = s;
          highlightStepButtons('.p1-step-btn', s, stepClassFn);
          // ① 장중 흐름 진행 중, ② 몸통 강조 완성, ③ 꼬리 포함 전체 완성
          const jumpMap = { 1: 1450, 2: T_DRAW + 450, 3: T_DRAW + 1150 };
          pauseAt(jumpMap[s], s === 3);
        });
      });

      bindPlaybackBar(!isCompare ? T_DRAW + 1150 : null, () => {
        appState.p1Step = 3;
        highlightStepButtons('.p1-step-btn', 3, stepClassFn);
      }, '몸통과 꼬리 4개 지점이 모두 보이는 장면에 멈췄어요');

      if (!isCompare) highlightStepButtons('.p1-step-btn', appState.p1Step || 1, stepClassFn);

      let lastAutoStep = -1;

      const makeP1Renderer = (canvasId, pathKeyframes, isBull) => {
        const canvas = $id(canvasId);
        if (!canvas) return null;
        const accent = isBull ? COLORS.up : COLORS.down;

        return (rawElapsed) => {
          const elapsed = rawElapsed % T_CYCLE;
          const theme = getCanvasTheme();
          const { ctx, w, h } = syncCanvasSize(canvas);
          fillChartBg(ctx, w, h, theme);

          const padT = 22, padB = 22, padL = 14, padR = 10;
          const plotH = h - padT - padB;
          const yForVal = (v) => padT + ((100 - v) / 100) * plotH;

          // 좌측 장중 흐름 영역 (약 48%) / 우측 실시간 캔들 영역 (약 52%)
          const leftBoxX = padL;
          const leftBoxW = Math.round((w - padL - padR) * 0.44);
          const candleX = leftBoxX + leftBoxW + (isCompare ? 36 : 46);
          const candleW = isCompare ? 22 : 30;

          const drawProg = Math.min(1, elapsed / T_DRAW);
          const isComplete = elapsed >= T_DRAW;

          // 크게 보기 자동 단계 표시
          let autoStep = 1;
          if (!isComplete) autoStep = 1;
          else if (elapsed < T_DRAW + 850) autoStep = 2;
          else autoStep = 3;

          if (!isCompare && !appState.isPaused && autoStep !== lastAutoStep) {
            lastAutoStep = autoStep;
            highlightStepButtons('.p1-step-btn', autoStep, stepClassFn);
          }

          // 좌측 장중 흐름 배경 카드
          ctx.save();
          drawRoundRect(ctx, leftBoxX, padT - 6, leftBoxW, plotH + 12, 12);
          ctx.fillStyle = theme.panelBg;
          ctx.fill();
          ctx.strokeStyle = theme.grid;
          ctx.lineWidth = 1;
          ctx.stroke();

          // 상단 미니 제목 ('하루 동안 가격 움직임' / '하루 캔들')
          ctx.font = `800 11px 'Pretendard', 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif`;
          ctx.fillStyle = theme.textMuted;
          ctx.textAlign = 'center';
          ctx.fillText('하루 동안 움직임', leftBoxX + leftBoxW / 2, padT + 6);
          ctx.fillText('하루 캔들', candleX, padT + 6);
          ctx.restore();

          // 시작가 수평 기준 점선
          const openVal = pathKeyframes[0].v;
          const openY = yForVal(openVal);
          ctx.save();
          ctx.strokeStyle = theme.grid;
          ctx.lineWidth = 1.2;
          ctx.setLineDash([3, 3]);
          ctx.beginPath();
          ctx.moveTo(leftBoxX + 8, openY);
          ctx.lineTo(candleX + candleW / 2 + 8, openY);
          ctx.stroke();
          ctx.restore();

          // 장중 흐름 샘플링
          const sampled = sampleIntradayPath(pathKeyframes, drawProg);
          const linePadX = 12;
          const lineW = leftBoxW - linePadX * 2;
          const xForT = (t) => leftBoxX + linePadX + t * lineW;

          // 장중 경로 선 그리기
          const liveIsUp = sampled.closeVal >= sampled.openVal;
          const liveColor = drawProg < 0.05 ? COLORS.gray : (liveIsUp ? COLORS.up : COLORS.down);

          ctx.save();
          ctx.beginPath();
          sampled.samples.forEach((pt, idx) => {
            const px = xForT(pt.t);
            const py = yForVal(pt.v);
            if (idx === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          });
          ctx.strokeStyle = liveColor;
          ctx.lineWidth = isCompare ? 2.8 : 3.4;
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          if (theme.dark) {
            ctx.shadowColor = liveColor;
            ctx.shadowBlur = 6;
          }
          ctx.stroke();

          // 시작점 표시
          ctx.shadowColor = 'transparent';
          ctx.fillStyle = theme.textMuted;
          ctx.beginPath();
          ctx.arc(xForT(0), openY, 3.6, 0, Math.PI * 2);
          ctx.fill();

          // 현재가 점 + 오른쪽 캔들로 이어지는 실시간 동기화 점선!
          const curPx = xForT(drawProg);
          const curPy = yForVal(sampled.closeVal);
          if (!isComplete) {
            ctx.strokeStyle = liveColor;
            ctx.lineWidth = 1.4;
            ctx.setLineDash([4, 3]);
            ctx.beginPath();
            ctx.moveTo(curPx, curPy);
            ctx.lineTo(candleX - candleW / 2 - 3, curPy);
            ctx.stroke();
            ctx.setLineDash([]);
          }

          ctx.fillStyle = liveColor;
          ctx.strokeStyle = theme.dotStroke;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(curPx, curPy, 4.6, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.restore();

          // 좌측 하단 '아침 → 마감' 미니 라벨
          ctx.save();
          ctx.font = `700 10.5px 'Pretendard', 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif`;
          ctx.fillStyle = theme.textMuted;
          ctx.textAlign = 'left';
          ctx.fillText('장 시작', leftBoxX + 10, h - 8);
          ctx.textAlign = 'right';
          ctx.fillText('장 마감', leftBoxX + leftBoxW - 10, h - 8);
          ctx.restore();

          // 오른쪽 실시간 형성되는 캔들!
          const focusBodyOnly = !isCompare && appState.isPaused && appState.p1Step === 2;
          const focusWickHighlight = !isCompare && appState.isPaused && appState.p1Step === 3;

          drawSingleCandle(
            ctx,
            candleX,
            yForVal(sampled.openVal),
            yForVal(sampled.closeVal),
            yForVal(sampled.highVal),
            yForVal(sampled.lowVal),
            candleW,
            liveColor,
            theme,
            {
              wickWidth: isCompare ? 2.6 : 3.2,
              radius: 3.5,
              highlightBody: isComplete || focusBodyOnly,
              glowColor: isComplete ? (isBull ? theme.upGlow : theme.downGlow) : null
            }
          );

          // 완성 시 1.45초 멈칫하며 4개 지점 지시선 + 라벨 표시
          if (isComplete) {
            const labelAlpha = Math.min(1, (elapsed - T_DRAW) / 360);
            const highY = yForVal(sampled.highVal);
            const lowY = yForVal(sampled.lowVal);
            const closeY = yForVal(sampled.closeVal);

            const anatomyPoints = isBull
              ? [
                  { y: highY,  label: '고가(최고)',    color: focusBodyOnly ? COLORS.gray : COLORS.orange, isWick: true,  solid: focusWickHighlight },
                  { y: closeY, label: '종가(끝·위)',   color: COLORS.up,   isWick: false, solid: !focusWickHighlight },
                  { y: openY,  label: '시가(시작·아래)', color: COLORS.up, isWick: false, solid: false },
                  { y: lowY,   label: '저가(최저)',    color: focusBodyOnly ? COLORS.gray : COLORS.orange, isWick: true,  solid: focusWickHighlight }
                ]
              : [
                  { y: highY,  label: '고가(최고)',    color: focusBodyOnly ? COLORS.gray : COLORS.orange, isWick: true,  solid: focusWickHighlight },
                  { y: openY,  label: '시가(시작·위)', color: COLORS.down, isWick: false, solid: false },
                  { y: closeY, label: '종가(끝·아래)', color: COLORS.down, isWick: false, solid: !focusWickHighlight },
                  { y: lowY,   label: '저가(최저)',    color: focusBodyOnly ? COLORS.gray : COLORS.orange, isWick: true,  solid: focusWickHighlight }
                ];

            drawCandleAnatomyCallouts(
              ctx,
              candleX,
              candleW / 2,
              anatomyPoints,
              w,
              padT + 12,
              h - 10,
              theme,
              labelAlpha,
              isCompare
            );

            // 크게 보기 ② 몸통 단계에서 왼쪽에 '몸통' 세로 브래킷 표시
            if (!isCompare && (focusBodyOnly || (!appState.isPaused && elapsed < T_HOLD))) {
              drawVerticalDimensionBracket(
                ctx,
                candleX - candleW / 2 - 6,
                openY,
                closeY,
                accent,
                '몸통',
                'left',
                w,
                theme,
                labelAlpha
              );
            }
          }
        };
      };

      appState.activeRenderers = [];
      if (isCompare || tab === 'bull') {
        const r1 = makeP1Renderer('canvas-p1-bull', DATASETS.p1BullPath, true);
        if (r1) appState.activeRenderers.push(r1);
      }
      if (isCompare || tab === 'bear') {
        const r2 = makeP1Renderer('canvas-p1-bear', DATASETS.p1BearPath, false);
        if (r2) appState.activeRenderers.push(r2);
      }
    }

    /* ------------------------- PAGE 2: 망치형 (6번) ------------------------- */
    function renderPage2() {
      const tab = appState.p2Tab; // 'flow' | 'intraday'
      const isFlow = tab === 'flow';

      const T_DOWN = 1600;
      const T_HAMMER_DROP = 2400; // 장중 깊게 빠짐
      const T_HAMMER_DONE = 3350; // 다시 솟아올라 망치형 완성!
      const T_HOLD = 4700;        // 약 1.35초 멈칫
      const T_END = 6100;
      const T_CYCLE = 8300;

      pageViewport.innerHTML = `
        <div class="page-enter">
          <span class="section-kicker tint-up">2단계 · 망치형 패턴</span>
          <h2 class="page-heading">망치형 — 바닥에서 되살아난 힘</h2>
          <div class="summary-banner">
            계속 내리다가 장중에 크게 빠졌지만 <strong class="accent-up">다시 올라와 끝난</strong> 모양! 바닥 후보예요.
          </div>

          <div class="seg-tabs cols-2">
            <button type="button" data-p2-tab="flow" class="seg-tab-btn p2-tab ${isFlow ? 'active up' : ''}">바닥 망치형 흐름</button>
            <button type="button" data-p2-tab="intraday" class="seg-tab-btn p2-tab ${!isFlow ? 'active warn' : ''}">하루 속 이야기</button>
          </div>

          ${isFlow ? `
            <div class="step-btn-grid">
              <button type="button" data-step="1" class="step-jump-btn p2-step-btn">① 내리막</button>
              <button type="button" data-step="2" class="step-jump-btn p2-step-btn">② 망치형 완성</button>
              <button type="button" data-step="3" class="step-jump-btn p2-step-btn">③ 반등 시작</button>
            </div>
          ` : ''}

          <div class="chart-card">
            <div class="chart-card-head">
              <div class="chart-card-title">
                <span class="chart-dot" style="background:${isFlow ? COLORS.up : COLORS.orange}"></span>
                <span>${isFlow ? '내리막 끝 망치형 → 반등 흐름' : '오전 급락 → 오후 반등이 만든 망치형'}</span>
              </div>
              <span class="chart-pill-tag ${isFlow ? 'tint-up' : 'tint-warn'}">${isFlow ? '바닥 후보 ▲' : '긴 아래꼬리'}</span>
            </div>
            <div class="canvas-box h-single">
              <canvas id="canvas-p2" class="chart-canvas" aria-label="망치형 캔들 형성 및 반등 애니메이션 차트"></canvas>
            </div>
          </div>

          ${renderPlaybackBarHtml(isFlow)}

          <div class="tip-box tint-up">
            <div class="tip-title">🔨 망치형 체크포인트</div>
            몸통은 짧고 <strong class="text-strong">아래꼬리가 몸통의 2배 이상 길며</strong>, 위꼬리는 거의 없어요. 장중에 크게 빠졌을 때 <strong class="accent-up">사려는 사람들이 힘껏 받쳐 올렸다</strong>는 뜻이에요.
          </div>
        </div>
      `;

      pageViewport.querySelectorAll('.p2-tab').forEach((btn) => {
        btn.addEventListener('click', () => {
          appState.p2Tab = btn.dataset.p2Tab;
          appState.p2Step = 0;
          mountCurrentPage();
        });
      });

      const stepClassFn = (s) => (s === 1 ? 'active-down' : s === 2 ? 'active-warn' : 'active-up');
      pageViewport.querySelectorAll('.p2-step-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const s = parseInt(btn.dataset.step, 10);
          appState.p2Step = s;
          highlightStepButtons('.p2-step-btn', s, stepClassFn);
          const jumpMap = { 1: T_DOWN - 120, 2: T_HAMMER_DONE + 650, 3: T_END };
          pauseAt(jumpMap[s], s === 2);
        });
      });

      bindPlaybackBar(isFlow ? T_HAMMER_DONE + 650 : null, () => {
        appState.p2Step = 2;
        highlightStepButtons('.p2-step-btn', 2, stepClassFn);
      }, '아래꼬리가 길게 완성된 망치형 장면에 멈췄어요');

      if (isFlow) highlightStepButtons('.p2-step-btn', appState.p2Step || 1, stepClassFn);

      const canvas = $id('canvas-p2');
      let lastAutoStep = -1;

      if (isFlow) {
        // ---- 서브탭 1: 바닥 망치형 흐름 ----
        const candles = DATASETS.p2HammerFlow;
        const hammerIdx = 6;

        appState.activeRenderers = [(rawElapsed) => {
          const elapsed = rawElapsed % T_CYCLE;
          const theme = getCanvasTheme();
          const { ctx, w, h } = syncCanvasSize(canvas);
          fillChartBg(ctx, w, h, theme);

          const padL = 18, padR = 18, padT = 22, padB = 20;
          const plotW = w - padL - padR;
          const plotH = h - padT - padB;
          const xForIdx = (i) => padL + (i / (candles.length - 1)) * plotW;
          const yForVal = (v) => padT + ((96 - v) / 92) * plotH;

          let drawnCount = 0;
          let hammerStage = 'hidden'; // 'hidden' | 'dropping' | 'recovering' | 'done'
          let hammerSubP = 0;
          let autoStep = 1;

          if (elapsed < T_DOWN) {
            drawnCount = 6 * easeOutCubic(elapsed / T_DOWN);
            autoStep = 1;
          } else if (elapsed < T_HAMMER_DROP) {
            drawnCount = 6.9;
            hammerStage = 'dropping';
            hammerSubP = easeOutCubic((elapsed - T_DOWN) / (T_HAMMER_DROP - T_DOWN));
            autoStep = 2;
          } else if (elapsed < T_HAMMER_DONE) {
            drawnCount = 7;
            hammerStage = 'recovering';
            hammerSubP = easeInOutQuad((elapsed - T_HAMMER_DROP) / (T_HAMMER_DONE - T_HAMMER_DROP));
            autoStep = 2;
          } else if (elapsed < T_HOLD) {
            drawnCount = 7; // 1.35초 멈칫!
            hammerStage = 'done';
            autoStep = 2;
          } else {
            drawnCount = 7 + (candles.length - 7) * easeOutCubic(Math.min(1, (elapsed - T_HOLD) / (T_END - T_HOLD)));
            hammerStage = 'done';
            autoStep = 3;
          }

          if (!appState.isPaused && autoStep !== lastAutoStep) {
            lastAutoStep = autoStep;
            highlightStepButtons('.p2-step-btn', autoStep, stepClassFn);
          }

          drawSoftGrid(ctx, padL, w - padR, padT, plotH, theme, 3);

          // 내리막 화살표 가이드
          if (drawnCount >= 3) {
            const aDown = Math.min(1, (drawnCount - 3) / 2.5);
            drawThickArrow(ctx, xForIdx(0) + 4, yForVal(87), xForIdx(4) + 6, yForVal(54), COLORS.down, theme, aDown, 3.2);
            drawCalloutBadge(ctx, '계속 내리막', xForIdx(2) + 8, yForVal(83), 'above', COLORS.down, w, h, theme, {
              fontSize: 11.8, height: 24, offset: 4, alpha: aDown
            });
          }

          const candleW = Math.max(14, (plotW / candles.length) * 0.48);

          // 6번 망치형 당일 캔들의 실시간 급락 -> 반등 모핑 렌더링
          drawCandleSeries(ctx, candles, xForIdx, yForVal, drawnCount, candleW, theme, {
            customCandleRenderer: (i, c, x) => {
              if (i !== hammerIdx) return false;
              if (hammerStage === 'hidden') {
                drawSingleCandle(ctx, x, yForVal(c.open), yForVal(c.close), yForVal(c.high), yForVal(c.low), candleW, COLORS.up, theme, { alpha: theme.candleFutureAlpha });
                return true;
              }
              if (hammerStage === 'dropping') {
                // 장중 깊게 빠지며 파란 음봉으로 쭉 늘어남!
                const curLow = c.open - (c.open - c.low) * hammerSubP;
                drawSingleCandle(ctx, x, yForVal(c.open), yForVal(curLow), yForVal(c.open + 0.5), yForVal(curLow), candleW, COLORS.down, theme, { radius: 2.5 });
                return true;
              }
              if (hammerStage === 'recovering') {
                // 저가(c.low)는 꼬리로 남기고 종가가 위로 쭉 올라오며 빨간 망치형으로 변신!
                const curClose = c.low + (c.close - c.low) * hammerSubP;
                const liveCol = curClose >= c.open ? COLORS.up : COLORS.down;
                drawSingleCandle(ctx, x, yForVal(c.open), yForVal(curClose), yForVal(Math.max(c.open, curClose) + 1), yForVal(c.low), candleW, liveCol, theme, { radius: 2.5 });
                return true;
              }
              // done: 망치형 완성 강조!
              drawSingleCandle(ctx, x, yForVal(c.open), yForVal(c.close), yForVal(c.high), yForVal(c.low), candleW, COLORS.up, theme, {
                radius: 2.5,
                highlightBody: true,
                glowColor: theme.warnGlow
              });
              return true;
            }
          });

          // ② 망치형 완성 멈칫 강조: 펄스 + 세로 치수 브래킷(아래꼬리 2배 이상) + 말풍선
          if (hammerStage === 'done') {
            const c = candles[hammerIdx];
            const hx = xForIdx(hammerIdx);
            const a2 = Math.min(1, (elapsed - T_HAMMER_DONE) / 360);

            drawPulseMarker(ctx, hx, yForVal(c.low), COLORS.orange, (elapsed - T_HAMMER_DONE) / 1000, theme, 0.96);

            // 세로 치수 브래킷: 몸통 아래(c.open) ~ 저가(c.low)
            drawVerticalDimensionBracket(
              ctx,
              hx - candleW / 2 - 7,
              yForVal(c.open),
              yForVal(c.low),
              COLORS.orange,
              '아래꼬리 2배 이상',
              'left',
              w,
              theme,
              a2
            );

            drawCalloutBadge(ctx, '사려는 힘 받침! (망치형)', hx, yForVal(c.high), 'above', COLORS.up, w, h, theme, {
              fontSize: 12.2, height: 26, offset: 14, alpha: a2
            });
          }

          // ③ 반등 시작 화살표
          if (elapsed >= T_HOLD + 350) {
            const a3 = easeOutCubic(Math.min(1, (elapsed - (T_HOLD + 350)) / 550));
            drawThickArrow(ctx, xForIdx(7), yForVal(42), xForIdx(9), yForVal(64), COLORS.up, theme, a3, 4.0);
            drawCalloutBadge(ctx, '반등 시작 ▲', xForIdx(8.2), yForVal(78), 'above', COLORS.up, w, h, theme, {
              fontSize: 12, height: 25, offset: 8, alpha: a3
            });
          }
        }];
      } else {
        // ---- 서브탭 2: 하루 속 이야기 (장중 곡선 <-> 망치형 캔들 실시간 동기화) ----
        const path = DATASETS.p2HammerDayPath;
        const T_DRAW = 2600;
        const T_LOOP = 5800;

        appState.activeRenderers = [(rawElapsed) => {
          const elapsed = rawElapsed % T_LOOP;
          const theme = getCanvasTheme();
          const { ctx, w, h } = syncCanvasSize(canvas);
          fillChartBg(ctx, w, h, theme);

          const padL = 14, padR = 14, padT = 22, padB = 22;
          const plotH = h - padT - padB;
          const yForVal = (v) => padT + ((100 - v) / 100) * plotH;

          const leftW = Math.round((w - padL - padR) * 0.56);
          const candleX = padL + leftW + Math.round((w - padL - padR - leftW) * 0.42);
          const candleW = 28;

          const prog = Math.min(1, elapsed / T_DRAW);
          const done = elapsed >= T_DRAW;
          const sampled = sampleIntradayPath(path, prog);

          // 좌측 장중 배경 패널
          ctx.save();
          drawRoundRect(ctx, padL, padT - 6, leftW, plotH + 12, 12);
          ctx.fillStyle = theme.panelBg;
          ctx.fill();
          ctx.strokeStyle = theme.grid;
          ctx.stroke();

          ctx.font = `800 11.5px 'Pretendard', 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif`;
          ctx.fillStyle = theme.textMuted;
          ctx.textAlign = 'center';
          ctx.fillText('망치형 하루 속 이야기', padL + leftW / 2, padT + 7);
          ctx.fillText('완성되는 모양', candleX, padT + 7);
          ctx.restore();

          // 시가 점선
          const openY = yForVal(sampled.openVal);
          ctx.save();
          ctx.strokeStyle = theme.grid;
          ctx.setLineDash([3, 3]);
          ctx.beginPath();
          ctx.moveTo(padL + 8, openY);
          ctx.lineTo(candleX + candleW / 2 + 10, openY);
          ctx.stroke();
          ctx.restore();

          // 장중 곡선 (내려갈 땐 파랑, 올라오며 시가 넘으면 빨강)
          const linePad = 14;
          const lineW = leftW - linePad * 2;
          const xForT = (t) => padL + linePad + t * lineW;
          const liveCol = sampled.closeVal >= sampled.openVal ? COLORS.up : COLORS.down;

          ctx.save();
          for (let i = 1; i < sampled.samples.length; i++) {
            const pA = sampled.samples[i - 1];
            const pB = sampled.samples[i];
            ctx.beginPath();
            ctx.moveTo(xForT(pA.t), yForVal(pA.v));
            ctx.lineTo(xForT(pB.t), yForVal(pB.v));
            ctx.strokeStyle = pB.v >= pA.v ? COLORS.up : COLORS.down;
            ctx.lineWidth = 3.5;
            ctx.lineCap = 'round';
            ctx.stroke();
          }

          const curX = xForT(prog);
          const curY = yForVal(sampled.closeVal);
          if (!done) {
            ctx.strokeStyle = liveCol;
            ctx.lineWidth = 1.4;
            ctx.setLineDash([4, 3]);
            ctx.beginPath();
            ctx.moveTo(curX, curY);
            ctx.lineTo(candleX - candleW / 2 - 4, curY);
            ctx.stroke();
            ctx.setLineDash([]);
          }
          ctx.fillStyle = liveCol;
          ctx.strokeStyle = theme.dotStroke;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(curX, curY, 4.8, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.restore();

          // 오전 급락 안내
          if (prog >= 0.42) {
            const aLow = Math.min(1, (prog - 0.42) / 0.18);
            drawCalloutBadge(ctx, '오전 크게 빠짐', xForT(0.42), yForVal(16), 'below', COLORS.down, padL + leftW + 10, h, theme, {
              fontSize: 11.4, height: 23, offset: 8, alpha: aLow
            });
          }

          // 오후 반등 안내
          if (prog >= 0.82) {
            const aUp = Math.min(1, (prog - 0.82) / 0.16);
            drawCalloutBadge(ctx, '오후에 강하게 되돌림!', xForT(0.75), yForVal(75), 'above', COLORS.up, padL + leftW + 20, h, theme, {
              fontSize: 11.4, height: 23, offset: 10, alpha: aUp
            });
          }

          // 오른쪽 실시간 망치형 캔들
          drawSingleCandle(
            ctx,
            candleX,
            openY,
            yForVal(sampled.closeVal),
            yForVal(sampled.highVal),
            yForVal(sampled.lowVal),
            candleW,
            liveCol,
            theme,
            {
              wickWidth: 3.4,
              radius: 3.5,
              highlightBody: done,
              glowColor: done ? theme.warnGlow : null
            }
          );

          // 완성 시 아래꼬리 브래킷 강조
          if (done) {
            const aDone = Math.min(1, (elapsed - T_DRAW) / 360);
            drawVerticalDimensionBracket(
              ctx,
              candleX + candleW / 2 + 8,
              openY,
              yForVal(sampled.lowVal),
              COLORS.orange,
              '긴 아래꼬리',
              'right',
              w,
              theme,
              aDone
            );
            drawCalloutBadge(ctx, '사려는 힘!', candleX, yForVal(sampled.highVal), 'above', COLORS.up, w, h, theme, {
              fontSize: 12, height: 25, offset: 10, alpha: aDone
            });
          }
        }];
      }
    }

    /* ------------------------- PAGE 3: 장대양봉 (7번) ------------------------- */
    function renderPage3() {
      const tab = appState.p3Tab; // 'compare' | 'focus'
      const isCompare = tab === 'compare';

      const T_QUIET = 1550;
      const T_SURGE = 2350;
      const T_HOLD = 3700; // 1.35초 멈칫!
      const T_END = 5200;
      const T_CYCLE = 7600;

      pageViewport.innerHTML = `
        <div class="page-enter">
          <span class="section-kicker tint-up">3단계 · 장대양봉</span>
          <h2 class="page-heading">장대양봉 — 사려는 힘이 폭발한 날</h2>
          <div class="summary-banner">
            평소보다 훨씬 긴 <strong class="accent-up">빨간 봉</strong>과 <strong class="accent-warn">거래량 폭발(1.5배↑)</strong>이 함께 나오면 진짜 강한 힘이에요.
          </div>

          <div class="seg-tabs cols-2">
            <button type="button" data-p3-tab="compare" class="seg-tab-btn p3-tab ${isCompare ? 'active' : ''}">진짜 vs 힘 약한 봉 비교</button>
            <button type="button" data-p3-tab="focus" class="seg-tab-btn p3-tab ${!isCompare ? 'active up' : ''}">장대양봉 크게 보기</button>
          </div>

          ${!isCompare ? `
            <div class="step-btn-grid">
              <button type="button" data-step="1" class="step-jump-btn p3-step-btn">① 평소 조용함</button>
              <button type="button" data-step="2" class="step-jump-btn p3-step-btn">② 장대양봉·거래량 폭발</button>
              <button type="button" data-step="3" class="step-jump-btn p3-step-btn">③ 강한 흐름 유지</button>
            </div>
          ` : ''}

          <div class="legend-bar">
            <span class="legend-item"><span class="legend-box" style="background:${COLORS.up}"></span>강한 빨간 봉·거래량</span>
            <span class="legend-item"><span class="legend-dash" style="border-color:${COLORS.orange}"></span>평소 거래량 1.5배 선</span>
          </div>

          <div class="charts-stack">
            <div class="chart-card">
              <div class="chart-card-head">
                <div class="chart-card-title">
                  <span class="chart-dot" style="background:${COLORS.up}"></span>
                  <span>✓ 진짜 장대양봉 (긴 봉 + 거래량 1.5배↑)</span>
                </div>
                <span class="chart-pill-tag tint-up">진짜 강한 힘 ▲</span>
              </div>
              <div class="canvas-box ${isCompare ? 'h-compare-vol' : 'h-tall'}">
                <canvas id="canvas-p3-real" class="chart-canvas" aria-label="거래량 1.5배 이상을 동반한 진짜 장대양봉 애니메이션 차트"></canvas>
              </div>
            </div>

            ${isCompare ? `
              <div class="chart-card">
                <div class="chart-card-head">
                  <div class="chart-card-title">
                    <span class="chart-dot" style="background:${COLORS.gray}"></span>
                    <span>⚠ 거래량 부족 주의 (봉만 길고 거래량 적음)</span>
                  </div>
                  <span class="chart-pill-tag tint-down">힘 약함 주의</span>
                </div>
                <div class="canvas-box h-compare-vol">
                  <canvas id="canvas-p3-weak" class="chart-canvas" aria-label="거래량이 부족해 힘이 약한 빨간 봉 비교 차트"></canvas>
                </div>
              </div>
            ` : ''}
          </div>

          ${renderPlaybackBarHtml(!isCompare)}

          <div class="tip-box">
            앱에서는 하루에 <strong class="accent-up">5% 넘게 오른 긴 빨간 봉</strong>이면서 <strong class="accent-warn">거래량이 평소의 1.5배 이상</strong> 늘었을 때를 진짜 장대양봉으로 봐요. 거래량이 함께 터져야 믿을 수 있어요.
          </div>
        </div>
      `;

      pageViewport.querySelectorAll('.p3-tab').forEach((btn) => {
        btn.addEventListener('click', () => {
          appState.p3Tab = btn.dataset.p3Tab;
          appState.p3Step = 0;
          mountCurrentPage();
        });
      });

      const stepClassFn = (s) => (s === 1 ? 'active-warn' : 'active-up');
      pageViewport.querySelectorAll('.p3-step-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const s = parseInt(btn.dataset.step, 10);
          appState.p3Step = s;
          highlightStepButtons('.p3-step-btn', s, stepClassFn);
          const jumpMap = { 1: T_QUIET - 120, 2: T_SURGE + 650, 3: T_END };
          pauseAt(jumpMap[s], s === 2);
        });
      });

      bindPlaybackBar(!isCompare ? T_SURGE + 650 : null, () => {
        appState.p3Step = 2;
        highlightStepButtons('.p3-step-btn', 2, stepClassFn);
      }, '장대양봉과 거래량 폭발 순간에 멈췄어요');

      if (!isCompare) highlightStepButtons('.p3-step-btn', appState.p3Step || 1, stepClassFn);

      let lastAutoStep = -1;

      const makeP3Renderer = (canvasId, candles, isReal) => {
        const canvas = $id(canvasId);
        if (!canvas) return null;
        const surgeIdx = 6;

        return (rawElapsed) => {
          const elapsed = rawElapsed % T_CYCLE;
          const theme = getCanvasTheme();
          const { ctx, w, h } = syncCanvasSize(canvas);
          fillChartBg(ctx, w, h, theme);

          const padL = 16, padR = 16, padT = 16;
          const splitY = Math.round(h * 0.67);
          const plotW = w - padL - padR;
          const plotH = splitY - padT - 6;

          const xForIdx = (i) => padL + (i / (candles.length - 1)) * plotW;
          const yForVal = (v) => padT + ((94 - v) / 72) * plotH;

          let drawnCount = 0;
          let autoStep = 1;
          if (elapsed < T_QUIET) {
            drawnCount = 6 * easeOutCubic(elapsed / T_QUIET);
            autoStep = 1;
          } else if (elapsed < T_SURGE) {
            drawnCount = 6 + 1 * easeOutCubic((elapsed - T_QUIET) / (T_SURGE - T_QUIET));
            autoStep = 2;
          } else if (elapsed < T_HOLD) {
            drawnCount = 7; // 1.35초 멈칫!
            autoStep = 2;
          } else {
            drawnCount = 7 + (candles.length - 7) * easeOutCubic(Math.min(1, (elapsed - T_HOLD) / (T_END - T_HOLD)));
            autoStep = 3;
          }

          if (!isCompare && isReal && !appState.isPaused && autoStep !== lastAutoStep) {
            lastAutoStep = autoStep;
            highlightStepButtons('.p3-step-btn', autoStep, stepClassFn);
          }

          drawSoftGrid(ctx, padL, w - padR, padT, plotH, theme, 2);

          const candleW = Math.max(13, (plotW / candles.length) * 0.48);

          // 6번 봉 실시간 위로 쑥 솟아오르는 모핑
          drawCandleSeries(ctx, candles, xForIdx, yForVal, drawnCount, candleW, theme, {
            customCandleRenderer: (i, c, x) => {
              if (i !== surgeIdx) return false;
              if (elapsed < T_QUIET) {
                drawSingleCandle(ctx, x, yForVal(c.open), yForVal(c.close), yForVal(c.high), yForVal(c.low), candleW, COLORS.up, theme, { alpha: theme.candleFutureAlpha });
                return true;
              }
              const grow = easeOutCubic(Math.min(1, (elapsed - T_QUIET) / (T_SURGE - T_QUIET)));
              const curClose = c.open + (c.close - c.open) * grow;
              const curHigh = c.open + (c.high - c.open) * grow;
              drawSingleCandle(ctx, x, yForVal(c.open), yForVal(curClose), yForVal(curHigh), yForVal(c.low), candleW, COLORS.up, theme, {
                radius: 2.5,
                highlightBody: elapsed >= T_SURGE && isReal,
                glowColor: elapsed >= T_SURGE ? (isReal ? theme.upGlow : theme.warnGlow) : null
              });
              return true;
            }
          });

          // 하단 거래량 막대 + '평소 거래량 1.5배' 주황 가로 점선
          const { volTop, volH } = drawVolumePane(ctx, candles, xForIdx, drawnCount, candleW, splitY, h, padL, w - padR, theme, {
            surgeIndices: isReal ? [6, 7] : [],
            weakIndices: !isReal ? [6] : [],
            neutralNormal: true,
            thresholdVal: DATASETS.p3VolThreshold,
            thresholdLabel: '평소 거래량 1.5배'
          });

          // ② 폭발 순간 멈칫 강조
          if (elapsed >= T_SURGE) {
            const a = Math.min(1, (elapsed - T_SURGE) / 360);
            const sx = xForIdx(surgeIdx);
            const c = candles[surgeIdx];

            if (isReal) {
              // 평소 작은 봉과 높이 비교 세로 브래킷!
              drawVerticalDimensionBracket(
                ctx,
                sx - candleW / 2 - 7,
                yForVal(c.open),
                yForVal(c.close),
                COLORS.up,
                isCompare ? '훨씬 김!' : '평소보다 훨씬 긴 몸통',
                'left',
                w,
                theme,
                a
              );

              drawCalloutBadge(ctx, '긴 빨간봉 + 거래량 1.5배↑', sx, yForVal(c.high), 'above', COLORS.up, w, splitY, theme, {
                fontSize: isCompare ? 11.6 : 12.6, height: isCompare ? 24 : 27, offset: 8, alpha: a
              });

              // 거래량 폭발 점선 박스
              ctx.save();
              ctx.globalAlpha = a;
              ctx.strokeStyle = COLORS.up;
              ctx.lineWidth = 1.6;
              ctx.setLineDash([4, 3]);
              drawRoundRect(ctx, sx - candleW * 0.72, volTop - 2, candleW * 1.44, volH + 4, 6);
              ctx.stroke();
              ctx.restore();

              if (elapsed >= T_HOLD + 300) {
                const upP = easeOutCubic(Math.min(1, (elapsed - (T_HOLD + 300)) / 550));
                drawThickArrow(ctx, xForIdx(7), yForVal(62), xForIdx(9), yForVal(78), COLORS.up, theme, upP, 3.8);
              }
            } else {
              drawCalloutBadge(ctx, '거래량 부족! 힘 약함', sx, yForVal(c.high), 'above', theme.neutralBadge, w, splitY, theme, {
                fontSize: 11.6, height: 24, offset: 8, alpha: a
              });

              drawCalloutBadge(ctx, '1.5배 미달', sx + 48, volTop + volH * 0.55, 'center', theme.neutralBadge, w, h, theme, {
                fontSize: 10.8, height: 20, noPointer: true, alpha: a
              });

              if (elapsed >= T_HOLD + 300) {
                const dnP = easeOutCubic(Math.min(1, (elapsed - (T_HOLD + 300)) / 550));
                drawThickArrow(ctx, xForIdx(7), yForVal(64), xForIdx(9), yForVal(46), COLORS.down, theme, dnP, 3.8);
              }
            }
          }
        };
      };

      appState.activeRenderers = [];
      const rReal = makeP3Renderer('canvas-p3-real', DATASETS.p3RealLongBull, true);
      if (rReal) appState.activeRenderers.push(rReal);
      if (isCompare) {
        const rWeak = makeP3Renderer('canvas-p3-weak', DATASETS.p3WeakLongBull, false);
        if (rWeak) appState.activeRenderers.push(rWeak);
      }
    }

    /* ------------------------- PAGE 4: 상승·하락 장악형 (8번 & 9번 대칭) ------------------------- */
    function renderPage4() {
      const tab = appState.p4Tab; // 'compare' | 'bull' | 'bear'
      const isCompare = tab === 'compare';

      const T_YEST = 1500;
      const T_TODAY = 2450;
      const T_HOLD = 3800; // 1.35초 멈칫!
      const T_END = 5250;
      const T_CYCLE = 7600;

      pageViewport.innerHTML = `
        <div class="page-enter">
          <span class="section-kicker tint-purple">4단계 · 상승·하락 장악형</span>
          <h2 class="page-heading">장악형 — 어제를 통째로 덮어 버린 날</h2>
          <div class="summary-banner">
            오늘 봉이 어제 봉을 <strong class="text-strong">위아래로 통째로 덮으면</strong>, 분위기가 반대로 바뀌어요.
          </div>

          <div class="seg-tabs cols-3">
            <button type="button" data-p4-tab="compare" class="seg-tab-btn p4-tab ${tab === 'compare' ? 'active' : ''}">한눈에 비교</button>
            <button type="button" data-p4-tab="bull" class="seg-tab-btn p4-tab ${tab === 'bull' ? 'active up' : ''}">상승 장악형 크게</button>
            <button type="button" data-p4-tab="bear" class="seg-tab-btn p4-tab ${tab === 'bear' ? 'active down' : ''}">하락 장악형 크게</button>
          </div>

          ${!isCompare ? `
            <div class="step-btn-grid">
              <button type="button" data-step="1" class="step-jump-btn p4-step-btn">① 어제 봉까지</button>
              <button type="button" data-step="2" class="step-jump-btn p4-step-btn">② 오늘 통째로 덮음</button>
              <button type="button" data-step="3" class="step-jump-btn p4-step-btn">③ 분위기 전환</button>
            </div>
          ` : ''}

          <div class="charts-stack">
            ${(isCompare || tab === 'bull') ? `
              <div class="chart-card">
                <div class="chart-card-head">
                  <div class="chart-card-title">
                    <span class="chart-dot" style="background:${COLORS.up}"></span>
                    <span>상승 장악형 (오름 전환)</span>
                  </div>
                  <span class="chart-pill-tag tint-up">파랑 → 큰 빨강 ▲</span>
                </div>
                <div class="canvas-box ${isCompare ? 'h-compare' : 'h-single'}">
                  <canvas id="canvas-p4-bull" class="chart-canvas" aria-label="오늘 큰 빨간 봉이 어제 작은 파란 봉을 통째로 감싸는 상승 장악형 차트"></canvas>
                </div>
              </div>
            ` : ''}

            ${(isCompare || tab === 'bear') ? `
              <div class="chart-card">
                <div class="chart-card-head">
                  <div class="chart-card-title">
                    <span class="chart-dot" style="background:${COLORS.down}"></span>
                    <span>하락 장악형 (내림 전환)</span>
                  </div>
                  <span class="chart-pill-tag tint-down">빨강 → 큰 파랑 ▼</span>
                </div>
                <div class="canvas-box ${isCompare ? 'h-compare' : 'h-single'}">
                  <canvas id="canvas-p4-bear" class="chart-canvas" aria-label="오늘 큰 파란 봉이 어제 작은 빨간 봉을 통째로 감싸는 하락 장악형 차트"></canvas>
                </div>
              </div>
            ` : ''}
          </div>

          ${renderPlaybackBarHtml(!isCompare)}

          <div class="tip-box">
            <strong class="accent-up">상승 장악형</strong>과 <strong class="accent-down">하락 장악형</strong>은 <strong class="text-strong">색과 방향만 정반대인 똑같은 구조</strong>예요. 오늘 몸통이 어제 몸통의 위·아래를 완전히 감싸는 게 핵심이에요.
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

      const stepClassFn = () => (tab === 'bull' ? 'active-up' : 'active-down');
      pageViewport.querySelectorAll('.p4-step-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const s = parseInt(btn.dataset.step, 10);
          appState.p4Step = s;
          highlightStepButtons('.p4-step-btn', s, stepClassFn);
          const jumpMap = { 1: T_YEST - 100, 2: T_TODAY + 650, 3: T_END };
          pauseAt(jumpMap[s], s === 2);
        });
      });

      bindPlaybackBar(!isCompare ? T_TODAY + 650 : null, () => {
        appState.p4Step = 2;
        highlightStepButtons('.p4-step-btn', 2, stepClassFn);
      }, '오늘 봉이 어제 봉을 통째로 덮은 순간에 멈췄어요');

      if (!isCompare) highlightStepButtons('.p4-step-btn', appState.p4Step || 1, stepClassFn);

      let lastAutoStep = -1;

      const makeP4Renderer = (canvasId, candles, isBull) => {
        const canvas = $id(canvasId);
        if (!canvas) return null;
        const accent = isBull ? COLORS.up : COLORS.down;
        const yIdx = 5; // 어제
        const tIdx = 6; // 오늘

        return (rawElapsed) => {
          const elapsed = rawElapsed % T_CYCLE;
          const theme = getCanvasTheme();
          const { ctx, w, h } = syncCanvasSize(canvas);
          fillChartBg(ctx, w, h, theme);

          const padL = 18, padR = 18, padT = 20, padB = 20;
          const plotW = w - padL - padR;
          const plotH = h - padT - padB;

          const xForIdx = (i) => padL + (i / (candles.length - 1)) * plotW;
          const yForVal = (v) => padT + ((96 - v) / 92) * plotH;

          let drawnCount = 0;
          let autoStep = 1;
          if (elapsed < T_YEST) {
            drawnCount = 6 * easeOutCubic(elapsed / T_YEST);
            autoStep = 1;
          } else if (elapsed < T_TODAY) {
            drawnCount = 6 + 1 * easeOutCubic((elapsed - T_YEST) / (T_TODAY - T_YEST));
            autoStep = 2;
          } else if (elapsed < T_HOLD) {
            drawnCount = 7; // 1.35초 멈칫!
            autoStep = 2;
          } else {
            drawnCount = 7 + (candles.length - 7) * easeOutCubic(Math.min(1, (elapsed - T_HOLD) / (T_END - T_HOLD)));
            autoStep = 3;
          }

          if (!isCompare && !appState.isPaused && autoStep !== lastAutoStep) {
            lastAutoStep = autoStep;
            highlightStepButtons('.p4-step-btn', autoStep, stepClassFn);
          }

          drawSoftGrid(ctx, padL, w - padR, padT, plotH, theme, 3);

          const candleW = Math.max(14, (plotW / candles.length) * 0.48);
          const yCandle = candles[yIdx];
          const tCandle = candles[tIdx];

          // 어제 + 오늘 장악형 두 봉을 감싸는 은은한 강조 배경
          if (elapsed >= T_TODAY) {
            const aBox = Math.min(1, (elapsed - T_TODAY) / 360);
            ctx.save();
            ctx.globalAlpha = aBox;
            ctx.fillStyle = isBull ? theme.upGlow : theme.downGlow;
            const bx = xForIdx(yIdx) - candleW * 0.72;
            const bw = (xForIdx(tIdx) - xForIdx(yIdx)) + candleW * 1.44;
            const by = yForVal(tCandle.high) - 5;
            const bh = yForVal(tCandle.low) - by + 5;
            drawRoundRect(ctx, bx, by, bw, bh, 10);
            ctx.fill();
            ctx.restore();
          }

          // 6번 오늘 봉이 어제 아래(또는 위)에서 시작해 반대쪽으로 쭉 감싸며 성장하는 모핑
          drawCandleSeries(ctx, candles, xForIdx, yForVal, drawnCount, candleW, theme, {
            customCandleRenderer: (i, c, x) => {
              if (i !== tIdx) return false;
              if (elapsed < T_YEST) {
                drawSingleCandle(ctx, x, yForVal(c.open), yForVal(c.close), yForVal(c.high), yForVal(c.low), candleW, accent, theme, { alpha: theme.candleFutureAlpha });
                return true;
              }
              const grow = easeOutCubic(Math.min(1, (elapsed - T_YEST) / (T_TODAY - T_YEST)));
              const curClose = c.open + (c.close - c.open) * grow;
              const curHi = isBull ? Math.max(c.open, curClose) + (c.high - c.close) * grow : c.high;
              const curLo = isBull ? c.low : Math.min(c.open, curClose) - (c.close - c.low) * grow;
              drawSingleCandle(ctx, x, yForVal(c.open), yForVal(curClose), yForVal(curHi), yForVal(curLo), candleW, accent, theme, {
                radius: 2.5,
                highlightBody: elapsed >= T_TODAY
              });
              return true;
            }
          });

          // 핵심 시각 증명: 어제 몸통 위·아래에서 가로 점선 가이드 2줄이 오늘 봉을 관통하며 "통째로 덮음" 증명!
          if (elapsed >= T_TODAY) {
            const a2 = Math.min(1, (elapsed - T_TODAY) / 380);
            const yTopVal = Math.max(yCandle.open, yCandle.close);
            const yBotVal = Math.min(yCandle.open, yCandle.close);
            const yTop = yForVal(yTopVal);
            const yBot = yForVal(yBotVal);
            const xStart = xForIdx(yIdx) - candleW * 0.6;
            const xEnd = xForIdx(tIdx) + candleW * 0.9;

            ctx.save();
            ctx.globalAlpha = a2;
            ctx.strokeStyle = theme.guideLine;
            ctx.lineWidth = 1.8;
            ctx.setLineDash([4, 3]);
            ctx.beginPath();
            ctx.moveTo(xStart, yTop);
            ctx.lineTo(xEnd, yTop);
            ctx.moveTo(xStart, yBot);
            ctx.lineTo(xEnd, yBot);
            ctx.stroke();

            // 어제 / 오늘 미니 라벨
            ctx.setLineDash([]);
            ctx.font = `800 11px 'Pretendard', 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif`;
            ctx.fillStyle = theme.textMuted;
            ctx.textAlign = 'center';
            const subLabelY = isBull ? Math.min(h - 8, yForVal(tCandle.low) + 13) : Math.max(12, yForVal(tCandle.high) - 11);
            ctx.fillText('어제', xForIdx(yIdx), subLabelY);
            ctx.fillStyle = accent;
            ctx.fillText('오늘', xForIdx(tIdx), subLabelY);
            ctx.restore();

            drawCalloutBadge(
              ctx,
              '어제를 통째로 덮음!',
              xForIdx(tIdx) - 4,
              isBull ? yForVal(tCandle.high) : yForVal(tCandle.low),
              isBull ? 'above' : 'below',
              accent,
              w,
              h,
              theme,
              { fontSize: isCompare ? 11.8 : 12.8, height: isCompare ? 24 : 27, offset: isCompare ? 10 : 14, alpha: a2 }
            );
          }

          // ③ 분위기 전환 화살표
          if (elapsed >= T_HOLD + 300) {
            const a3 = easeOutCubic(Math.min(1, (elapsed - (T_HOLD + 300)) / 550));
            drawThickArrow(
              ctx,
              xForIdx(7),
              yForVal(isBull ? 46 : 54),
              xForIdx(9),
              yForVal(isBull ? 72 : 28),
              accent,
              theme,
              a3,
              3.8
            );
          }
        };
      };

      appState.activeRenderers = [];
      if (isCompare || tab === 'bull') {
        const r1 = makeP4Renderer('canvas-p4-bull', DATASETS.p4BullEngulf, true);
        if (r1) appState.activeRenderers.push(r1);
      }
      if (isCompare || tab === 'bear') {
        const r2 = makeP4Renderer('canvas-p4-bear', DATASETS.p4BearEngulf, false);
        if (r2) appState.activeRenderers.push(r2);
      }
    }

    /* ------------------------- PAGE 5: 실전 주의할 점 (위치와 다음 날 확인) ------------------------- */
    function renderPage5() {
      const tab = appState.p5Tab; // 'position' | 'nextday'
      const isPos = tab === 'position';

      pageViewport.innerHTML = `
        <div class="page-enter">
          <span class="section-kicker tint-warn">5단계 · 실전 주의사항</span>
          <h2 class="page-heading">위치와 다음 날 흐름을 꼭 같이 보세요</h2>
          <div class="summary-banner">
            같은 모양도 <strong class="accent-warn">어디서 나왔는지(위치)</strong>와 <strong class="text-strong">다음 날 흐름</strong>을 같이 봐야 속지 않아요.
          </div>

          <div class="seg-tabs cols-2">
            <button type="button" data-p5-tab="position" class="seg-tab-btn p5-tab ${isPos ? 'active warn' : ''}">① 위치가 달라요<br/>(바닥 vs 꼭대기)</button>
            <button type="button" data-p5-tab="nextday" class="seg-tab-btn p5-tab ${!isPos ? 'active ok' : ''}">② 다음 날 확인하기</button>
          </div>

          ${isPos ? `
            <div class="charts-stack">
              <div class="chart-card">
                <div class="chart-card-head">
                  <div class="chart-card-title">
                    <span class="chart-dot" style="background:${COLORS.up}"></span>
                    <span>✓ 내리막 끝 = 바닥 망치형 (반등 기대)</span>
                  </div>
                  <span class="chart-pill-tag tint-up">좋은 신호</span>
                </div>
                <div class="canvas-box h-compare">
                  <canvas id="canvas-p5-a" class="chart-canvas" aria-label="내리막 끝에서 나온 진짜 바닥 망치형 반등 차트"></canvas>
                </div>
              </div>

              <div class="chart-card">
                <div class="chart-card-head">
                  <div class="chart-card-title">
                    <span class="chart-dot" style="background:${COLORS.down}"></span>
                    <span>⚠ 오르막 끝 = 꼭대기 주의 (교수형 경고)</span>
                  </div>
                  <span class="chart-pill-tag tint-down">꺾임 주의</span>
                </div>
                <div class="canvas-box h-compare">
                  <canvas id="canvas-p5-b" class="chart-canvas" aria-label="오르막 끝에서 똑같은 망치 모양이 나와 하락으로 꺾이는 경고 차트"></canvas>
                </div>
              </div>
            </div>
          ` : `
            <div class="charts-stack">
              <div class="chart-card">
                <div class="chart-card-head">
                  <div class="chart-card-title">
                    <span class="chart-dot" style="background:${COLORS.up}"></span>
                    <span>✓ 다음 날 빨간 확인 봉 + 거래량 ↑</span>
                  </div>
                  <span class="chart-pill-tag tint-ok">안전 확인</span>
                </div>
                <div class="canvas-box h-compare-vol">
                  <canvas id="canvas-p5-a" class="chart-canvas" aria-label="패턴 다음 날 거래량과 빨간 봉으로 반등이 확인되는 안전한 차트"></canvas>
                </div>
              </div>

              <div class="chart-card">
                <div class="chart-card-head">
                  <div class="chart-card-title">
                    <span class="chart-dot" style="background:${COLORS.down}"></span>
                    <span>⚠ 다음 날 바로 파란 봉으로 무너짐</span>
                  </div>
                  <span class="chart-pill-tag tint-down">속임수 주의</span>
                </div>
                <div class="canvas-box h-compare-vol">
                  <canvas id="canvas-p5-b" class="chart-canvas" aria-label="패턴 다음 날 바로 파란 봉이 나와 무너지는 속임수 차트"></canvas>
                </div>
              </div>
            </div>
          `}

          ${renderPlaybackBarHtml(false)}

          <div class="tip-box tint-warn">
            ${isPos
              ? '<div class="tip-title">💡 모양만 외우면 위험해요!</div>똑같은 망치 모양이라도 <strong class="accent-up">내리막 끝</strong>에서는 바닥 신호지만, <strong class="accent-down">많이 오른 꼭대기</strong>에서는 장중에 크게 흔들리며 팔려는 힘이 나왔다는 경고(교수형)일 수 있어요.'
              : '<div class="tip-title">💡 하루만 더 기다려도 훨씬 안전해요</div>좋은 캔들 모양이 나왔더라도 바로 서두르지 말고, <strong class="accent-up">다음 날 빨간 봉과 거래량으로 방향이 이어지는지</strong> 확인하면 속임수를 크게 줄일 수 있어요.'}
          </div>
        </div>
      `;

      pageViewport.querySelectorAll('.p5-tab').forEach((btn) => {
        btn.addEventListener('click', () => {
          appState.p5Tab = btn.dataset.p5Tab;
          mountCurrentPage();
        });
      });

      bindPlaybackBar();

      const T_FOCUS = 1850;
      const T_HOLD = 3150; // 1.3초 멈칫!
      const T_END = 4750;
      const T_CYCLE = 7200;

      if (isPos) {
        // ---- 탭 ①: 바닥 vs 꼭대기 위치 비교 ----
        const makePosRenderer = (canvasId, candles, isBottomGood) => {
          const canvas = $id(canvasId);
          if (!canvas) return null;
          const focusIdx = 5;
          const accent = isBottomGood ? COLORS.up : COLORS.down;

          return (rawElapsed) => {
            const elapsed = rawElapsed % T_CYCLE;
            const theme = getCanvasTheme();
            const { ctx, w, h } = syncCanvasSize(canvas);
            fillChartBg(ctx, w, h, theme);

            const padL = 18, padR = 18, padT = 18, padB = 18;
            const plotW = w - padL - padR;
            const plotH = h - padT - padB;
            const xForIdx = (i) => padL + (i / (candles.length - 1)) * plotW;
            const yForVal = (v) => padT + ((94 - v) / 86) * plotH;

            let drawnCount = 0;
            if (elapsed < T_FOCUS) drawnCount = 6 * easeOutCubic(elapsed / T_FOCUS);
            else if (elapsed < T_HOLD) drawnCount = 6;
            else drawnCount = 6 + (candles.length - 6) * easeOutCubic(Math.min(1, (elapsed - T_HOLD) / (T_END - T_HOLD)));

            drawSoftGrid(ctx, padL, w - padR, padT, plotH, theme, 2);

            const candleW = Math.max(14, (plotW / candles.length) * 0.48);
            drawCandleSeries(ctx, candles, xForIdx, yForVal, drawnCount, candleW, theme, {
              highlightIdx: elapsed >= T_FOCUS ? focusIdx : -1,
              glowColor: isBottomGood ? theme.upGlow : theme.warnGlow
            });

            if (elapsed >= T_FOCUS) {
              const a = Math.min(1, (elapsed - T_FOCUS) / 360);
              const fx = xForIdx(focusIdx);
              const fc = candles[focusIdx];
              drawPulseMarker(ctx, fx, yForVal(fc.low), isBottomGood ? COLORS.up : COLORS.orange, (elapsed - T_FOCUS) / 1000, theme, 0.85);

              drawCalloutBadge(
                ctx,
                isBottomGood ? '내리막 끝 → 바닥 망치형 OK!' : '오르막 끝 → 꼭대기 흔들림 주의!',
                fx,
                isBottomGood ? yForVal(fc.high) : yForVal(fc.low),
                isBottomGood ? 'above' : 'below',
                isBottomGood ? COLORS.up : COLORS.down,
                w,
                h,
                theme,
                { fontSize: 11.6, height: 24, offset: 12, alpha: a }
              );

              if (elapsed >= T_HOLD + 250) {
                const arP = easeOutCubic(Math.min(1, (elapsed - (T_HOLD + 250)) / 550));
                drawThickArrow(
                  ctx,
                  xForIdx(6) + 2,
                  yForVal(isBottomGood ? 44 : 74),
                  xForIdx(8),
                  yForVal(isBottomGood ? 72 : 42),
                  accent,
                  theme,
                  arP,
                  3.8
                );
              }
            }
          };
        };

        appState.activeRenderers = [
          makePosRenderer('canvas-p5-a', DATASETS.p5BottomHammer, true),
          makePosRenderer('canvas-p5-b', DATASETS.p5TopHanging, false)
        ].filter(Boolean);
      } else {
        // ---- 탭 ②: 다음 날 확인하기 비교 ----
        const makeNextRenderer = (canvasId, candles, isSafe) => {
          const canvas = $id(canvasId);
          if (!canvas) return null;
          const patIdx = 4;
          const nextIdx = 5;
          const accent = isSafe ? COLORS.up : COLORS.down;

          return (rawElapsed) => {
            const elapsed = rawElapsed % T_CYCLE;
            const theme = getCanvasTheme();
            const { ctx, w, h } = syncCanvasSize(canvas);
            fillChartBg(ctx, w, h, theme);

            const padL = 18, padR = 18, padT = 16;
            const splitY = Math.round(h * 0.68);
            const plotW = w - padL - padR;
            const plotH = splitY - padT - 6;
            const xForIdx = (i) => padL + (i / (candles.length - 1)) * plotW;
            const yForVal = (v) => padT + ((92 - v) / 86) * plotH;

            let drawnCount = 0;
            if (elapsed < T_FOCUS) drawnCount = 5 * easeOutCubic(elapsed / T_FOCUS);
            else if (elapsed < T_HOLD) drawnCount = 5 + 1 * easeOutCubic(Math.min(1, (elapsed - T_FOCUS) / 550));
            else drawnCount = 6 + (candles.length - 6) * easeOutCubic(Math.min(1, (elapsed - T_HOLD) / (T_END - T_HOLD)));

            drawSoftGrid(ctx, padL, w - padR, padT, plotH, theme, 2);

            const candleW = Math.max(15, (plotW / candles.length) * 0.48);
            drawCandleSeries(ctx, candles, xForIdx, yForVal, drawnCount, candleW, theme, {
              highlightIdx: elapsed >= T_FOCUS + 350 ? nextIdx : -1,
              glowColor: isSafe ? theme.upGlow : theme.downGlow
            });

            drawVolumePane(ctx, candles, xForIdx, drawnCount, candleW, splitY, h, padL, w - padR, theme, {
              surgeIndices: [nextIdx]
            });

            // 망치형 위치 라벨
            if (drawnCount >= 4.8) {
              drawCalloutBadge(ctx, '망치형', xForIdx(patIdx), yForVal(candles[patIdx].high), 'above', COLORS.orange, w, splitY, theme, {
                fontSize: 10.8, height: 21, offset: 6, textColor: '#0F172A'
              });
            }

            // 다음 날 확인 봉 강조
            if (elapsed >= T_FOCUS + 400) {
              const a = Math.min(1, (elapsed - (T_FOCUS + 400)) / 360);
              const nx = xForIdx(nextIdx);
              const nc = candles[nextIdx];
              drawPulseMarker(ctx, nx, yForVal(nc.close), accent, (elapsed - T_FOCUS) / 1000, theme, 0.85);

              drawCalloutBadge(
                ctx,
                isSafe ? '다음 날 빨간 봉+거래량 확인!' : '다음 날 바로 무너짐 (속임수)',
                nx + 10,
                isSafe ? yForVal(nc.high) : yForVal(nc.low),
                isSafe ? 'above' : 'below',
                accent,
                w,
                splitY,
                theme,
                { fontSize: 11.4, height: 23, offset: 10, alpha: a }
              );
            }
          };
        };

        appState.activeRenderers = [
          makeNextRenderer('canvas-p5-a', DATASETS.p5NextConfirm, true),
          makeNextRenderer('canvas-p5-b', DATASETS.p5NextFail, false)
        ].filter(Boolean);
      }
    }

    /* ------------------------- PAGE 6: 실전 확인 (미니 퀴즈 3문제 & 3줄 정리) ------------------------- */
    function renderPage6() {
      const { q1, q2, q3 } = appState.quizAnswers;
      const solved = (q1 ? 1 : 0) + (q2 ? 1 : 0) + (q3 ? 1 : 0);

      pageViewport.innerHTML = `
        <div class="page-enter">
          <div class="quiz-top-row">
            <span class="section-kicker" style="background:var(--btn-primary-bg);color:var(--btn-primary-text);margin-bottom:0;">6단계 · 실전 확인</span>
            <div class="quiz-status-wrap">
              <span class="quiz-score-label ${solved === 3 ? 'done' : ''}">퀴즈 완료 ${solved} / 3</span>
              ${solved > 0 ? '<button type="button" id="btn-reset-quiz" class="btn-reset-quiz">↺ 퀴즈 다시 풀기</button>' : ''}
            </div>
          </div>
          <h2 class="page-heading">미니 퀴즈 3문제 &amp; 핵심 3줄 정리</h2>

          <!-- ==================== Q1: 빨간 양봉 종가 위치 ==================== -->
          <article class="quiz-card">
            <p class="quiz-q-text">
              <span class="accent-up">Q1.</span> 이 빨간 양봉에서 <strong class="text-strong">종가(그날 끝난 값)</strong>는 어디일까요?
            </p>
            <div class="quiz-svg-box">
              <svg viewBox="0 0 340 138" role="img" aria-label="빨간 양봉에서 위꼬리 끝 A, 몸통 위 B, 몸통 아래 C를 가리키는 문제 그림">
                <line x1="16" y1="36" x2="324" y2="36" stroke="var(--border-main)" stroke-dasharray="3 4"/>
                <line x1="16" y1="70" x2="324" y2="70" stroke="var(--border-main)" stroke-dasharray="3 4"/>
                <line x1="16" y1="104" x2="324" y2="104" stroke="var(--border-main)" stroke-dasharray="3 4"/>

                <!-- 중앙 빨간 양봉 -->
                <line x1="138" y1="20" x2="138" y2="122" stroke="#E53935" stroke-width="3.4" stroke-linecap="round"/>
                <rect x="120" y="44" width="36" height="54" rx="4" fill="#E53935"/>

                <!-- A: 위꼬리 끝 -->
                <line x1="144" y1="22" x2="210" y2="22" stroke="#F59E0B" stroke-width="1.8"/>
                <circle cx="144" cy="22" r="3.5" fill="#F59E0B"/>
                <rect x="212" y="10" width="96" height="24" rx="12" fill="var(--bg-sub)" stroke="#F59E0B" stroke-width="1.6"/>
                <text x="260" y="26" text-anchor="middle" fill="var(--text-main)" font-size="12" font-weight="800">(A) 위꼬리 끝</text>

                <!-- B: 몸통 위 -->
                <line x1="160" y1="46" x2="210" y2="54" stroke="#E53935" stroke-width="1.8"/>
                <circle cx="160" cy="46" r="3.5" fill="#E53935"/>
                <rect x="212" y="42" width="96" height="24" rx="12" fill="var(--bg-sub)" stroke="#E53935" stroke-width="1.6"/>
                <text x="260" y="58" text-anchor="middle" fill="var(--text-main)" font-size="12" font-weight="800">(B) 몸통 위</text>

                <!-- C: 몸통 아래 -->
                <line x1="160" y1="96" x2="210" y2="96" stroke="#6B7280" stroke-width="1.8"/>
                <circle cx="160" cy="96" r="3.5" fill="#6B7280"/>
                <rect x="212" y="84" width="96" height="24" rx="12" fill="var(--bg-sub)" stroke="#6B7280" stroke-width="1.6"/>
                <text x="260" y="100" text-anchor="middle" fill="var(--text-main)" font-size="12" font-weight="800">(C) 몸통 아래</text>

                <text x="64" y="74" text-anchor="middle" fill="#E53935" font-size="13" font-weight="800">빨간 양봉</text>
              </svg>
            </div>
            <div class="quiz-options">
              ${[
                { id: 'A', text: '① (A) 위꼬리 끝' },
                { id: 'B', text: '② (B) 몸통 위' },
                { id: 'C', text: '③ (C) 몸통 아래' }
              ].map((opt) => {
                let cls = '';
                if (q1 === opt.id) cls = opt.id === 'B' ? 'correct' : 'wrong';
                else if (q1 && opt.id === 'B') cls = 'reveal-correct';
                return `<button type="button" data-quiz="q1" data-choice="${opt.id}" class="quiz-opt-btn ${cls}">${opt.text}</button>`;
              }).join('')}
            </div>
            ${q1 ? `
              <div class="quiz-feedback ${q1 === 'B' ? 'tint-ok' : 'tint-up'}">
                ${q1 === 'B'
                  ? '<strong>정답이에요! 👏</strong> 빨간 양봉은 시작보다 올라서 끝난 날이므로, <strong>몸통 아래가 시작(시가), 몸통 위가 끝(종가)</strong>이에요. 위꼬리 끝은 장중 가장 높았던 고가예요.'
                  : '<strong>아쉬워요, 정답은 ②번 (B) 몸통 위예요!</strong> 빨간 양봉은 아래에서 시작해 위로 올라 끝난 날이라 <strong>몸통 위가 끝난 값(종가)</strong>이에요.'}
              </div>
            ` : ''}
          </article>

          <!-- ==================== Q2: 내리막 끝 망치형 의미 ==================== -->
          <article class="quiz-card">
            <p class="quiz-q-text">
              <span class="accent-warn">Q2.</span> 내리막 끝에서 이런 <strong class="text-strong">긴 아래꼬리(망치형)</strong>가 나왔어요. 어떤 뜻일까요?
            </p>
            <div class="quiz-svg-box">
              <svg viewBox="0 0 340 132" role="img" aria-label="파란 봉 내리막 뒤 짧은 몸통과 아주 긴 아래꼬리를 가진 망치형 캔들">
                <line x1="16" y1="36" x2="324" y2="36" stroke="var(--border-main)" stroke-dasharray="3 4"/>
                <line x1="16" y1="74" x2="324" y2="74" stroke="var(--border-main)" stroke-dasharray="3 4"/>
                <line x1="16" y1="108" x2="324" y2="108" stroke="var(--border-main)" stroke-dasharray="3 4"/>

                <!-- 내리막 파란 봉들 -->
                <rect x="44" y="22" width="14" height="22" rx="2" fill="#1E88E5"/>
                <rect x="82" y="38" width="14" height="22" rx="2" fill="#1E88E5"/>
                <rect x="120" y="54" width="14" height="22" rx="2" fill="#1E88E5"/>
                <rect x="158" y="68" width="14" height="20" rx="2" fill="#1E88E5"/>

                <!-- 망치형 강조 배경 + 캔들 -->
                <rect x="206" y="48" width="44" height="76" rx="10" fill="#F59E0B" fill-opacity="0.18"/>
                <line x1="228" y1="56" x2="228" y2="118" stroke="#E53935" stroke-width="3" stroke-linecap="round"/>
                <rect x="218" y="58" width="20" height="14" rx="2.5" fill="#E53935"/>

                <!-- 치수 브래킷 -->
                <path d="M 248 72 L 254 72 L 254 118 L 248 118" fill="none" stroke="#F59E0B" stroke-width="2"/>
                <rect x="258" y="84" width="68" height="22" rx="11" fill="#F59E0B"/>
                <text x="292" y="99" text-anchor="middle" fill="#0F172A" font-size="11" font-weight="900">긴 아래꼬리</text>
              </svg>
            </div>
            <div class="quiz-options">
              ${[
                { id: '1', text: '① 장중에 크게 빠졌지만 사려는 힘이 받쳐 다시 올라왔다 (바닥 후보)' },
                { id: '2', text: '② 하루 종일 아무도 거래하지 않아 가격 변동이 없었다' },
                { id: '3', text: '③ 장중에 크게 올랐다가 막판에 폭락해서 끝났다' }
              ].map((opt) => {
                let cls = '';
                if (q2 === opt.id) cls = opt.id === '1' ? 'correct' : 'wrong';
                else if (q2 && opt.id === '1') cls = 'reveal-correct';
                return `<button type="button" data-quiz="q2" data-choice="${opt.id}" class="quiz-opt-btn ${cls}">${opt.text}</button>`;
              }).join('')}
            </div>
            ${q2 ? `
              <div class="quiz-feedback ${q2 === '1' ? 'tint-ok' : 'tint-up'}">
                ${q2 === '1'
                  ? '<strong>정확해요! 👏</strong> 긴 아래꼬리는 장중에 크게 밀렸다가 <strong>사려는 힘이 강하게 받쳐 다시 끌어올렸다</strong>는 흔적이에요. 내리막 끝에 나오면 바닥 후보로 눈여겨봐요.'
                  : '<strong>아쉬워요, 정답은 ①번이에요!</strong> 아래로 길게 뻗은 꼬리는 장중에 크게 빠졌다가 다시 올라왔다는 뜻이라, 내리막 끝에서는 <strong>바닥 후보</strong>로 봅니다.'}
              </div>
            ` : ''}
          </article>

          <!-- ==================== Q3: 하락 장악형 맞히기 ==================== -->
          <article class="quiz-card">
            <p class="quiz-q-text">
              <span class="accent-down">Q3.</span> 오르막 끝에서 오늘 큰 파란 봉이 어제 작은 빨간 봉을 통째로 덮었어요. 무슨 패턴일까요?
            </p>
            <div class="quiz-svg-box">
              <svg viewBox="0 0 340 132" role="img" aria-label="오르막 뒤 어제 작은 빨간 봉을 오늘 큰 파란 봉이 위아래로 통째로 감싼 하락 장악형 그림">
                <line x1="16" y1="36" x2="324" y2="36" stroke="var(--border-main)" stroke-dasharray="3 4"/>
                <line x1="16" y1="74" x2="324" y2="74" stroke="var(--border-main)" stroke-dasharray="3 4"/>
                <line x1="16" y1="108" x2="324" y2="108" stroke="var(--border-main)" stroke-dasharray="3 4"/>

                <!-- 오르막 빨간 봉들 -->
                <rect x="46" y="88" width="14" height="20" rx="2" fill="#E53935"/>
                <rect x="84" y="72" width="14" height="20" rx="2" fill="#E53935"/>
                <rect x="122" y="54" width="14" height="20" rx="2" fill="#E53935"/>

                <!-- 강조 박스 -->
                <rect x="164" y="22" width="90" height="84" rx="10" fill="#1E88E5" fill-opacity="0.16"/>

                <!-- 어제: 작은 빨간 봉 -->
                <line x1="184" y1="34" x2="184" y2="66" stroke="#E53935" stroke-width="2.4"/>
                <rect x="176" y="40" width="16" height="20" rx="2" fill="#E53935"/>
                <text x="184" y="120" text-anchor="middle" fill="var(--text-muted)" font-size="11" font-weight="800">어제</text>

                <!-- 가로 점선 가이드 -->
                <line x1="170" y1="40" x2="250" y2="40" stroke="#64748B" stroke-width="1.5" stroke-dasharray="4 3"/>
                <line x1="170" y1="60" x2="250" y2="60" stroke="#64748B" stroke-width="1.5" stroke-dasharray="4 3"/>

                <!-- 오늘: 큰 파란 봉 (통째로 감쌈!) -->
                <line x1="226" y1="24" x2="226" y2="96" stroke="#1E88E5" stroke-width="2.8"/>
                <rect x="216" y="30" width="20" height="58" rx="2.5" fill="#1E88E5"/>
                <text x="226" y="120" text-anchor="middle" fill="#1E88E5" font-size="11" font-weight="800">오늘</text>

                <rect x="258" y="46" width="72" height="24" rx="12" fill="#1E88E5"/>
                <text x="294" y="62" text-anchor="middle" fill="#FFFFFF" font-size="11" font-weight="800">통째로 덮음!</text>
              </svg>
            </div>
            <div class="quiz-options">
              ${[
                { id: 'bear', text: '① 하락 장악형 — 분위기가 내림으로 바뀔 수 있어 주의' },
                { id: 'bull', text: '② 상승 장악형 — 앞으로 강하게 오를 신호' },
                { id: 'long', text: '③ 장대양봉 — 사려는 힘이 폭발한 날' }
              ].map((opt) => {
                let cls = '';
                if (q3 === opt.id) cls = opt.id === 'bear' ? 'correct' : 'wrong';
                else if (q3 && opt.id === 'bear') cls = 'reveal-correct';
                return `<button type="button" data-quiz="q3" data-choice="${opt.id}" class="quiz-opt-btn ${cls}">${opt.text}</button>`;
              }).join('')}
            </div>
            ${q3 ? `
              <div class="quiz-feedback ${q3 === 'bear' ? 'tint-ok' : 'tint-up'}">
                ${q3 === 'bear'
                  ? '<strong>완벽해요! 👏</strong> 오늘 나온 큰 <strong>파란 봉</strong>이 어제 빨간 봉을 위아래로 통째로 덮어 버린 <strong>하락 장악형</strong>이에요. 오르막 끝에서 나오면 내림 전환을 주의해야 해요.'
                  : '<strong>아쉬워요, 정답은 ①번 하락 장악형이에요!</strong> 오늘 큰 <strong>파란 봉</strong>이 어제 빨간 봉을 통째로 덮었으므로 분위기가 내림으로 바뀔 수 있는 경고 신호예요.'}
              </div>
            ` : ''}
          </article>

          <!-- ==================== 캔들 패턴 실전 체크 3가지 ==================== -->
          <section class="summary-card">
            <h3 class="summary-head">
              <span class="summary-check-icon">✓</span>
              <span>캔들 패턴 실전 체크 3가지</span>
            </h3>
            <ol class="summary-list">
              <li>
                <span class="summary-num">1</span>
                <span><strong style="color:#FFFFFF;">색과 몸통·꼬리:</strong> <strong style="color:#FCA5A5;">빨강</strong>은 아래 시작·위 끝, <strong style="color:#93C5FD;">파랑</strong>은 위 시작·아래 끝. 긴 꼬리는 장중 힘겨루기의 흔적이에요.</span>
              </li>
              <li>
                <span class="summary-num">2</span>
                <span><strong style="color:#FFFFFF;">거래량과 크기 확인:</strong> <strong style="color:#FCA5A5;">장대양봉</strong>은 거래량 1.5배 이상이 함께 늘어야 진짜 힘! <strong style="color:#C4B5FD;">장악형</strong>은 오늘 몸통이 어제 몸통을 통째로 덮는지 확인해요.</span>
              </li>
              <li>
                <span class="summary-num">3</span>
                <span><strong style="color:#FFFFFF;">위치 + 다음 날 확인:</strong> 같은 망치 모양도 <strong style="color:#FCD34D;">내리막 끝</strong>인지 <strong style="color:#93C5FD;">꼭대기</strong>인지 먼저 보고, <strong style="color:#6EE7B7;">다음 날 흐름</strong>까지 확인하면 훨씬 안전해요.</span>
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
     * 6. 상단 탭 · 하단 도트 · 스와이프 · 키보드 · 해시 딥링크 제어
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
      detachResizeObserver();
      appState.activeRenderers = [];
      appState.freezeKeyActive = false;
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
