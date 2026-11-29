// 원본: 제미나이가 만든 「볼린저 밴드」 6단계 가이드(HTML)를 앱 팝업 안에서 돌도록 옮긴 것.
// 그림·문구는 원본 그대로. 바꾼 점: root 안에서만 DOM 을 찾고, 자체 밝게/어둡게 버튼 대신 앱의
// <html class="dark"> 를 따르며(바뀌면 그림도 다시 그림), 닫으면 애니메이션·이벤트를 모두 정리한다.

/**
 * @param {HTMLElement} root
 * @param {{ onClose: () => void }} opts
 * @returns {() => void} 정리 함수
 */
export function mountBbGuide(root, { onClose }) {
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
            <span class="badge-help">차트 도움말 · 4/9</span>
            <span class="badge-page-num" id="page-counter-badge">1 / 6</span>
          </div>
          <h1 class="modal-title" id="modal-main-title">볼린저 밴드</h1>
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
     *    - 상승·양봉·위 돌파(단기 과열) 강조: 빨강 #E53935
     *    - 하락·음봉·아래 이탈(단기 과매도) 강조: 파랑 #1E88E5
     *    - 보합·중립·띠 기본선: 회색 #6B7280
     *    - 가운데 20일 이동평균선: 초록 #10B981
     *    - 숨 고르기(띠 좁아짐) 주의 강조: 주황 #F59E0B
     * ============================================================================
     */
    const COLORS = {
      up: '#E53935',
      down: '#1E88E5',
      gray: '#6B7280',
      mid: '#10B981',
      warn: '#F59E0B'
    };

    const PAGES_META = [
      { id: 1, pill: '1. 기본 개념' },
      { id: 2, pill: '2. 숨 고르기' },
      { id: 3, pill: '3. 횡보 활용' },
      { id: 4, pill: '4. 띠 타기 주의' },
      { id: 5, pill: '5. 안전 확인' },
      { id: 6, pill: '6. 실전 퀴즈' }
    ];

    function isDarkMode() {
      return document.documentElement.classList.contains('dark');
    }

    /**
     * 현재 라이트/다크 테마에 맞는 Canvas 팔레트 반환
     * - 테마 전환 시 애니메이션을 끊지 않고 즉시 새 팔레트로 다시 그림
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

        // 볼린저 띠 내부 및 상/하단 선
        bandFill: dark ? 'rgba(148, 163, 184, 0.13)' : 'rgba(107, 114, 128, 0.11)',
        bandEdge: dark ? '#94A3B8' : '#6B7280',
        squeezeFill: dark ? 'rgba(245, 158, 11, 0.16)' : 'rgba(245, 158, 11, 0.13)',
        breakUpFill: dark ? 'rgba(229, 57, 53, 0.24)' : 'rgba(229, 57, 53, 0.16)',
        breakDownFill: dark ? 'rgba(30, 136, 229, 0.25)' : 'rgba(30, 136, 229, 0.16)',

        // 미래 캔들 가이드
        candleFutureAlpha: dark ? 0.10 : 0.08,

        // 거래량 막대
        volFuture: dark ? 'rgba(148, 163, 184, 0.16)' : '#E2E8F0',
        volUpNormal: dark ? 'rgba(229, 57, 53, 0.48)' : 'rgba(229, 57, 53, 0.36)',
        volDownNormal: dark ? 'rgba(30, 136, 229, 0.48)' : 'rgba(30, 136, 229, 0.36)',
        volWeak: dark ? 'rgba(148, 163, 184, 0.44)' : 'rgba(107, 114, 128, 0.42)',

        neutralBadge: dark ? '#334155' : '#475569'
      };
    }

    /**
     * ============================================================================
     * 2. 실제 수학적 볼린저 밴드(SMA20 ± 2.0 * SD20) 계산 기반 합성 시세 생성기
     *    - 총 86~96봉 합성 시세 생성 (앞 32+봉 워밍업 포함) -> 마지막 54~58봉 표시
     *    - 매 봉마다 실제 직전 20봉 종가의 단순이동평균(SMA20)과 표준편차(SD20) 계산
     *    - 실제 종목명·가격 숫자·날짜는 화면에 일절 출력하지 않음
     * ============================================================================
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

    function buildBollingerDataset({
      allCloses,
      visibleCount = 54,
      k = 2.0,
      seed = 1,
      wickScale = 0.85,
      overrides = {},
      volumes = null
    }) {
      const total = allCloses.length;
      if (total < 24 + visibleCount) {
        throw new Error('볼린저 밴드 계산을 위한 워밍업 데이터가 부족합니다.');
      }

      const period = 20;
      const midAll = new Array(total).fill(null);
      const upperAll = new Array(total).fill(null);
      const lowerAll = new Array(total).fill(null);

      // 실제 20일 단순이동평균(SMA20) 및 20일 표준편차(SD20) 수학적 계산
      for (let i = period - 1; i < total; i++) {
        let sum = 0;
        for (let j = i - period + 1; j <= i; j++) {
          sum += allCloses[j];
        }
        const mean = sum / period;

        let sqSum = 0;
        for (let j = i - period + 1; j <= i; j++) {
          const d = allCloses[j] - mean;
          sqSum += d * d;
        }
        const sd = Math.sqrt(sqSum / period);

        midAll[i] = mean;
        upperAll[i] = mean + k * sd;
        lowerAll[i] = mean - k * sd;
      }

      const startIdx = total - visibleCount;
      const candles = [];
      const mid = [];
      const upper = [];
      const lower = [];

      const uPat = [0.9, 0.65, 1.15, 0.75, 1.05, 0.7, 1.2, 0.8];
      const lPat = [0.75, 1.1, 0.65, 1.0, 0.8, 1.15, 0.7, 0.95];

      let minV = Infinity;
      let maxV = -Infinity;

      for (let i = 0; i < visibleCount; i++) {
        const gIdx = startIdx + i;
        const prevClose = allCloses[gIdx - 1];
        let close = allCloses[gIdx];
        const diff = close - prevClose;

        let open = prevClose + (diff >= 0 ? -0.18 : 0.18);
        if (Math.abs(close - open) < 0.45) {
          open = close + (diff >= 0 ? -0.5 : 0.5);
        }

        let high = Math.max(open, close) + wickScale * uPat[(i + seed) % uPat.length];
        let low = Math.min(open, close) - wickScale * lPat[(i + seed * 2) % lPat.length];
        let vol = volumes && volumes[i] !== undefined ? volumes[i] : 22 + ((i * 9 + seed * 7) % 16);

        if (overrides[i]) {
          const ov = overrides[i];
          if (ov.open !== undefined) open = ov.open;
          if (ov.close !== undefined) close = ov.close;
          if (ov.high !== undefined) high = ov.high;
          if (ov.low !== undefined) low = ov.low;
          if (ov.vol !== undefined) vol = ov.vol;
        }

        high = Math.max(high, open, close);
        low = Math.min(low, open, close);
        const isUp = close >= open;

        candles.push({ index: i, open, close, high, low, isUp, vol });
        mid.push(midAll[gIdx]);
        upper.push(upperAll[gIdx]);
        lower.push(lowerAll[gIdx]);

        minV = Math.min(minV, low, lowerAll[gIdx]);
        maxV = Math.max(maxV, high, upperAll[gIdx]);
      }

      return { count: visibleCount, candles, mid, upper, lower, minV, maxV };
    }

    /**
     * 6개 페이지 모든 시나리오의 수학적 볼린저 밴드 데이터셋 사전 계산
     */
    const DATASETS = (() => {
      // ----------------------------------------------------------------------
      // [Page 1] 기본 개념: 띠 안에서 놀다가 밖으로 확 벗어난 뒤 다시 안으로 복귀
      // 총 88봉 -> 가시 54봉 (global 34 ~ 87)
      // ----------------------------------------------------------------------
      const p1UpCloses = generateKeyframedSeries(
        88,
        [
          { i: 0, v: 50 },
          { i: 59, v: 50 },   // visible 0..25: 띠 안에서 차분하게 오르내림
          { i: 63, v: 63.5 }, // visible 29: 상단 띠 밖으로 확실히 튀어나감!
          { i: 65, v: 65.5 }, // visible 31: 단기 과열 꼭대기
          { i: 71, v: 54.5 }, // visible 37: 다시 띠 안으로 진정
          { i: 87, v: 53.5 }  // visible 53: 안정
        ],
        (i) => (i <= 58 ? Math.sin(i * 0.45) * 2.5 : (i >= 71 ? Math.sin(i * 0.45) * 2.0 : 0))
      );
      const p1Up = buildBollingerDataset({
        allCloses: p1UpCloses,
        visibleCount: 54,
        k: 2.0,
        seed: 1,
        overrides: {
          29: { open: 57.5, close: 63.5, high: 65.2, low: 57.0 },
          30: { open: 63.5, close: 66.2, high: 67.8, low: 62.6 },
          31: { open: 66.0, close: 64.0, high: 67.2, low: 63.0 }
        }
      });

      // 아래 이탈(단기 과매도): 위 돌파의 정확한 거울 대칭
      const p1DownCloses = p1UpCloses.map((v) => 100 - v);
      const p1Down = buildBollingerDataset({
        allCloses: p1DownCloses,
        visibleCount: 54,
        k: 2.0,
        seed: 2,
        overrides: {
          29: { open: 42.5, close: 36.5, high: 43.0, low: 34.8 },
          30: { open: 36.5, close: 33.8, high: 37.4, low: 32.2 },
          31: { open: 34.0, close: 36.0, high: 37.0, low: 32.8 }
        }
      });

      // ----------------------------------------------------------------------
      // [Page 2] 숨 고르기(스퀴즈) -> 위로 터짐 vs 아래로 터짐 (+ 거래량 폭발)
      // 총 88봉 -> 가시 54봉 (global 34 ~ 87)
      // - visible 0..6: 일반 변동 -> visible 8..27: 아주 조용히 좁아짐(스퀴즈!) -> visible 29..53: 폭발!
      // ----------------------------------------------------------------------
      const p2UpCloses = generateKeyframedSeries(
        88,
        [
          { i: 0, v: 50 },
          { i: 38, v: 50 },   // 워밍업 + 초반 보통 폭
          { i: 61, v: 50 },   // visible 8..27: 스퀴즈 구간 (매우 좁은 띠!)
          { i: 64, v: 59.5 }, // visible 30: 위로 장대양봉 돌파!
          { i: 72, v: 70.5 },
          { i: 87, v: 82.0 }
        ],
        (i) => {
          if (i < 42) return Math.sin(i * 0.52) * 3.8;
          if (i <= 61) return Math.sin(i * 0.72) * 0.7; // 극도로 조용한 숨 고르기
          return Math.sin(i * 0.5) * 0.9;
        }
      );
      const p2UpVols = Array.from({ length: 54 }, (_, i) => {
        if (i >= 9 && i <= 27) return 14 + (i % 5) * 2; // 숨 고르기 구간 조용한 거래량
        if (i === 28) return 44;
        if (i === 29) return 96; // 돌파 장대양봉 거래량 폭발!
        if (i === 30) return 88;
        if (i === 31) return 72;
        if (i > 31) return 46 + (i % 4) * 6;
        return 26 + (i % 4) * 4;
      });
      const p2Up = buildBollingerDataset({
        allCloses: p2UpCloses,
        visibleCount: 54,
        k: 2.0,
        seed: 3,
        wickScale: 0.65,
        volumes: p2UpVols,
        overrides: {
          29: { open: 50.8, close: 57.5, high: 58.6, low: 50.4, vol: 96 },
          30: { open: 57.6, close: 62.2, high: 63.2, low: 57.0, vol: 88 }
        }
      });

      const p2DownCloses = p2UpCloses.map((v) => 100 - v);
      const p2Down = buildBollingerDataset({
        allCloses: p2DownCloses,
        visibleCount: 54,
        k: 2.0,
        seed: 4,
        wickScale: 0.65,
        volumes: p2UpVols,
        overrides: {
          29: { open: 49.2, close: 42.5, high: 49.6, low: 41.4, vol: 96 },
          30: { open: 42.4, close: 37.8, high: 43.0, low: 36.8, vol: 88 }
        }
      });

      // ----------------------------------------------------------------------
      // [Page 3] 실전 응용 ①: 횡보장에서 아래 띠 -> 초록 중심선 -> 위 띠 활용
      // 총 88봉 -> 가시 54봉 (global 34 ~ 87)
      // ----------------------------------------------------------------------
      const p3Closes = generateKeyframedSeries(
        88,
        [
          { i: 0, v: 50 },
          { i: 38, v: 52 },
          { i: 50, v: 39.2 }, // visible 16: 아래 띠에 닿고 반등!
          { i: 59, v: 50.8 }, // visible 25: 가운데 초록선(20일) 통과!
          { i: 69, v: 61.5 }, // visible 35: 위 띠에 닿고 숨 고르기!
          { i: 79, v: 49.5 }, // visible 45: 다시 띠 안쪽 중심 부근
          { i: 87, v: 46.5 }
        ],
        (i) => (i < 36 ? Math.sin(i * 0.38) * 5.2 : Math.sin(i * 0.65) * 0.7)
      );
      const p3Temp = buildBollingerDataset({ allCloses: p3Closes, visibleCount: 54, k: 2.0, seed: 5 });
      const p3IdxLow = 16;
      const p3IdxMid = 25;
      const p3IdxHigh = 35;
      const p3Sideways = buildBollingerDataset({
        allCloses: p3Closes,
        visibleCount: 54,
        k: 2.0,
        seed: 5,
        overrides: {
          [p3IdxLow]: {
            open: p3Temp.lower[p3IdxLow] + 1.4,
            close: p3Temp.lower[p3IdxLow] + 2.6,
            low: p3Temp.lower[p3IdxLow] - 0.5,
            high: p3Temp.lower[p3IdxLow] + 3.4
          },
          [p3IdxMid]: {
            open: p3Temp.mid[p3IdxMid] - 1.5,
            close: p3Temp.mid[p3IdxMid] + 2.0,
            low: p3Temp.mid[p3IdxMid] - 2.0,
            high: p3Temp.mid[p3IdxMid] + 2.7
          },
          [p3IdxHigh]: {
            open: p3Temp.upper[p3IdxHigh] - 1.3,
            close: p3Temp.upper[p3IdxHigh] - 2.5,
            high: p3Temp.upper[p3IdxHigh] + 0.6,
            low: p3Temp.upper[p3IdxHigh] - 3.3
          }
        }
      });

      // ----------------------------------------------------------------------
      // [Page 4] 주의할 점: 밴드워킹 (띠를 타고 계속 달릴 때!)
      // 총 88봉 -> 가시 54봉 (global 34 ~ 87)
      // - 초반 좁고 차분하다가 visible 20부터 가속 상승/하락하며 띠가 활짝 벌어지고 끝까지 띠에 붙어 달림
      // ----------------------------------------------------------------------
      const p4UpCloses = generateKeyframedSeries(
        88,
        [
          { i: 0, v: 30 },
          { i: 52, v: 31 },   // visible 0..18: 잔잔한 준비
          { i: 56, v: 38.5 }, // visible 22: 첫 위 띠 터치! (여기서 팔면 큰 상승 놓침)
          { i: 66, v: 55.5 }, // visible 32: 계속 위 띠 타고 상승
          { i: 77, v: 74.0 }, // visible 43: 가속 유지
          { i: 87, v: 90.0 }  // visible 53: 큰 상승 완성!
        ],
        (i) => (i <= 52 ? Math.sin(i * 0.5) * 1.4 : Math.sin(i * 0.85) * 0.9)
      );
      const p4WalkUp = buildBollingerDataset({ allCloses: p4UpCloses, visibleCount: 54, k: 2.0, seed: 6 });

      const p4DownCloses = p4UpCloses.map((v) => 120 - v);
      const p4WalkDown = buildBollingerDataset({ allCloses: p4DownCloses, visibleCount: 54, k: 2.0, seed: 7 });

      // ----------------------------------------------------------------------
      // [Page 5] 실전 응용 ②: 아래 띠 이탈 후 '안전한 확인(안으로 복귀)' vs '성급한 매수(계속 하락)'
      // 총 88봉 -> 가시 54봉 (global 34 ~ 87)
      // ----------------------------------------------------------------------
      const p5SafeCloses = generateKeyframedSeries(
        88,
        [
          { i: 0, v: 64 },
          { i: 54, v: 63 },   // visible 0..20: 평온
          { i: 59, v: 50.5 }, // visible 25: 아래 띠 밖으로 급락 이탈!
          { i: 60, v: 49.0 }, // visible 26: 띠 밖에서 잠시 대기
          { i: 61, v: 54.8 }, // visible 27: 거래량 폭발 + 빨간 봉이 띠 안으로 복귀!
          { i: 68, v: 61.5 }, // visible 34: 안정적 반등
          { i: 87, v: 72.0 }  // visible 53: 흐름 회복
        ],
        (i) => (i <= 54 ? Math.sin(i * 0.45) * 2.2 : (i >= 64 ? Math.sin(i * 0.5) * 0.9 : 0))
      );
      const p5SafeVols = Array.from({ length: 54 }, (_, i) => {
        if (i === 25) return 52;
        if (i === 26) return 42;
        if (i === 27) return 96; // 띠 안으로 복귀하는 날 거래량 폭발!
        if (i === 28) return 82;
        if (i === 29) return 64;
        return 24 + (i % 5) * 5;
      });
      const p5SafeTemp = buildBollingerDataset({ allCloses: p5SafeCloses, visibleCount: 54, k: 2.0, seed: 8, volumes: p5SafeVols });
      const p5Safe = buildBollingerDataset({
        allCloses: p5SafeCloses,
        visibleCount: 54,
        k: 2.0,
        seed: 8,
        volumes: p5SafeVols,
        overrides: {
          25: { open: 55.2, close: 50.2, high: 55.8, low: 49.0, vol: 52 },
          26: { open: 50.2, close: 48.6, high: 50.8, low: 47.5, vol: 42 },
          27: {
            open: p5SafeTemp.lower[27] - 2.6,
            close: p5SafeTemp.lower[27] + 3.4,
            low: p5SafeTemp.lower[27] - 3.2,
            high: p5SafeTemp.lower[27] + 4.3,
            vol: 96
          }
        }
      });

      const p5RushCloses = generateKeyframedSeries(
        88,
        [
          { i: 0, v: 64 },
          { i: 54, v: 63 },   // visible 0..20: 평온
          { i: 59, v: 50.5 }, // visible 25: 아래 띠 이탈 (성급히 매수!)
          { i: 62, v: 46.5 }, // visible 28: 반등 없이 파란 봉 지속
          { i: 72, v: 36.0 }, // visible 38: 계속 미끄러짐
          { i: 87, v: 24.0 }  // visible 53: 큰 손실
        ],
        (i) => (i <= 54 ? Math.sin(i * 0.45) * 2.2 : Math.sin(i * 0.7) * 0.7)
      );
      const p5RushVols = Array.from({ length: 54 }, (_, i) => {
        if (i === 25) return 44;
        if (i >= 26 && i <= 30) return 22 + (i % 3) * 4; // 반등 거래량 없음
        if (i > 30) return 38 + (i % 4) * 7;
        return 24 + (i % 5) * 5;
      });
      const p5Rush = buildBollingerDataset({
        allCloses: p5RushCloses,
        visibleCount: 54,
        k: 2.0,
        seed: 9,
        volumes: p5RushVols,
        overrides: {
          25: { open: 55.2, close: 50.2, high: 55.8, low: 49.0, vol: 44 },
          26: { open: 50.0, close: 48.2, high: 50.6, low: 47.4, vol: 24 },
          27: { open: 48.0, close: 46.2, high: 48.5, low: 45.2, vol: 22 }
        }
      });

      return {
        p1Up, p1Down,
        p2Up, p2Down,
        p3Sideways, p3IdxLow, p3IdxMid, p3IdxHigh,
        p4WalkUp, p4WalkDown,
        p5Safe, p5Rush
      };
    })();

    /**
     * ============================================================================
     * 3. Canvas 드로잉 공용 유틸리티 (DPR 레티나 · 클램핑 말풍선 · 다크모드 동기화)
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

    // 부드러운 곡선 경로(Catmull-Rom) 생성 헬퍼
    function traceSmoothPath(ctx, pts) {
      if (pts.length < 2) return;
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
    }

    /**
     * 볼린저 밴드(상단 띠 · 반투명 내부 영역 · 초록 20일 중심선 · 하단 띠) 렌더링
     * - clipX까지 부드럽게 펼쳐지며 그려짐
     */
    function drawBollingerBand(ctx, dataset, xForIdx, yForVal, clipX, clipH, theme, options = {}) {
      const uPts = dataset.upper.map((v, i) => ({ x: xForIdx(i), y: yForVal(v) }));
      const mPts = dataset.mid.map((v, i) => ({ x: xForIdx(i), y: yForVal(v) }));
      const lPts = dataset.lower.map((v, i) => ({ x: xForIdx(i), y: yForVal(v) }));

      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, Math.max(0, clipX), clipH);
      ctx.clip();

      // 1) 띠 내부 반투명 채우기 ("주가가 노는 띠")
      ctx.beginPath();
      ctx.moveTo(uPts[0].x, uPts[0].y);
      for (let i = 1; i < uPts.length; i++) ctx.lineTo(uPts[i].x, uPts[i].y);
      for (let i = lPts.length - 1; i >= 0; i--) ctx.lineTo(lPts[i].x, lPts[i].y);
      ctx.closePath();
      ctx.fillStyle = theme.bandFill;
      ctx.fill();

      // 선택적: 스퀴즈(좁아짐) 구간 주황색 강조 채우기
      if (options.squeezeRange) {
        const [sStart, sEnd] = options.squeezeRange;
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(uPts[sStart].x, uPts[sStart].y);
        for (let i = sStart + 1; i <= sEnd; i++) ctx.lineTo(uPts[i].x, uPts[i].y);
        for (let i = sEnd; i >= sStart; i--) ctx.lineTo(lPts[i].x, lPts[i].y);
        ctx.closePath();
        ctx.fillStyle = theme.squeezeFill;
        ctx.fill();
        ctx.restore();
      }

      // 2) 상단·하단 띠 경계선 (회색 기본선, 강조 옵션 지원)
      const edgeW = options.edgeWidth || 2.1;
      const upperColor = options.upperColor || theme.bandEdge;
      const lowerColor = options.lowerColor || theme.bandEdge;

      ctx.beginPath();
      traceSmoothPath(ctx, uPts);
      ctx.strokeStyle = upperColor;
      ctx.lineWidth = edgeW;
      ctx.lineCap = 'round';
      ctx.stroke();

      ctx.beginPath();
      traceSmoothPath(ctx, lPts);
      ctx.strokeStyle = lowerColor;
      ctx.lineWidth = edgeW;
      ctx.lineCap = 'round';
      ctx.stroke();

      // 3) 가운데 20일 이동평균선 (초록 #10B981)
      ctx.beginPath();
      traceSmoothPath(ctx, mPts);
      ctx.strokeStyle = COLORS.mid;
      ctx.lineWidth = options.midWidth || 2.6;
      ctx.lineCap = 'round';
      if (theme.dark) {
        ctx.shadowColor = COLORS.mid;
        ctx.shadowBlur = 6;
      }
      ctx.stroke();

      ctx.restore();

      return { uPts, mPts, lPts };
    }

    // 한국식 OHLC 캔들 순차 렌더링 (띠 밖으로 벗어난 캔들은 은은한 후광 강조)
    function drawSequentialCandles(ctx, dataset, xForIdx, yForVal, drawnCount, candleW, theme, options = {}) {
      const highlightIndices = options.highlightIndices || [];
      const showGhostFuture = options.showGhostFuture !== false;

      for (let i = 0; i < dataset.count; i++) {
        const c = dataset.candles[i];
        const x = xForIdx(i);
        const yH = yForVal(c.high);
        const yL = yForVal(c.low);
        const yO = yForVal(c.open);
        const yC = yForVal(c.close);
        const top = Math.min(yO, yC);
        const bodyH = Math.max(2.6, Math.abs(yC - yO));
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
        if (highlightIndices.includes(i) && appear >= 0.75) {
          ctx.save();
          ctx.fillStyle = col;
          ctx.globalAlpha = theme.dark ? 0.28 : 0.18;
          drawRoundRect(ctx, x - candleW * 1.15, yH - 4, candleW * 2.3, (yL - yH) + 8, 6);
          ctx.fill();
          ctx.restore();
        }

        ctx.strokeStyle = col;
        ctx.fillStyle = col;
        ctx.lineWidth = Math.max(1.3, candleW * 0.24);

        // 꼬리
        ctx.beginPath();
        ctx.moveTo(x, yH);
        ctx.lineTo(x, yL);
        ctx.stroke();

        // 몸통
        drawRoundRect(ctx, x - candleW / 2, top, candleW, bodyH, 1.5);
        ctx.fill();
        ctx.restore();
      }
    }

    // 동심원 펄스 강조 마커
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
        ctx.lineWidth = 2.3;
        ctx.stroke();
      }
      ctx.globalAlpha = theme.dark ? 0.30 : 0.18;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(cx, cy, 10.5 * scale, 0, Math.PI * 2);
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

    // 굵은 방향 화살표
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

    // 경계 자동 클램핑(clamp) 말풍선 배지
    function drawCalloutBadge(ctx, text, anchorX, anchorY, direction, bgColor, canvasW, canvasH, theme, options = {}) {
      const fontSize = options.fontSize || 12.2;
      const padX = options.padX || 10;
      const badgeH = options.height || 26;
      const offset = options.offset !== undefined ? options.offset : 16;
      const textColor = options.textColor || '#FFFFFF';
      const borderColor = options.borderColor || (theme.dark ? 'rgba(255,255,255,0.18)' : null);
      const alpha = options.alpha !== undefined ? options.alpha : 1;
      if (alpha <= 0.02) return;

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = `800 ${fontSize}px 'Pretendard', 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif`;
      const textW = ctx.measureText(text).width;
      const badgeW = Math.min(canvasW - 12, textW + padX * 2);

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
      ctx.fillText(text, bx + badgeW / 2, by + badgeH / 2 + 0.5, badgeW - 10);
      ctx.restore();
    }

    // 하단 거래량 막대 패널 공용 렌더러 (Page 2, Page 5)
    function drawVolumePane(ctx, candles, xForIdx, drawnCount, barW, splitY, h, padL, rightX, theme, options = {}) {
      const surgeIndices = options.surgeIndices || [];
      const weakIndices = options.weakIndices || [];
      const volTop = splitY + 17;
      const volH = h - volTop - 7;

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
      ctx.fillText('거래량', padL, splitY + 3);
      ctx.restore();

      for (let i = 0; i < candles.length; i++) {
        const c = candles[i];
        const x = xForIdx(i);
        const appear = Math.max(0, Math.min(1, drawnCount - i));
        const bH = Math.max(2.5, (c.vol / 100) * volH * (appear > 0 ? Math.max(0.25, appear) : 1));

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

        drawRoundRect(ctx, x - barW / 2, volTop + volH - bH, barW, bH, 1.8);
        ctx.fill();
        ctx.restore();
      }

      return { volTop, volH };
    }

    // 띠 상단·중심·하단 우측 간결 라벨 (경계 클램핑 포함)
    function drawRightBandLabels(ctx, xEnd, yU, yM, yL, w, topY, botY, theme, alpha = 1) {
      if (alpha <= 0.02) return;
      const lx = Math.min(w - 30, xEnd + 5);
      const clampY = (y) => Math.max(topY + 8, Math.min(botY - 8, y));

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = `800 10.8px 'Pretendard', 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';

      let lu = clampY(yU);
      let lm = clampY(yM);
      let ll = clampY(yL);
      if (lm - lu < 12) lu = Math.max(topY + 6, lm - 12);
      if (ll - lm < 12) ll = Math.min(botY - 6, lm + 12);

      ctx.fillStyle = theme.bandEdge;
      ctx.fillText('위 띠', lx, lu);
      ctx.fillStyle = COLORS.mid;
      ctx.fillText('20일', lx, lm);
      ctx.fillStyle = theme.bandEdge;
      ctx.fillText('아래', lx, ll);
      ctx.restore();
    }

    /**
     * ============================================================================
     * 4. 전역 앱 상태 · 단일 rAF 루프 · ResizeObserver · 다크모드 실시간 동기화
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

      // 페이지별 세부 상태
      p1Mode: 'compare',   // 'compare' | 'up' | 'down'
      p1Step: 0,
      p2Mode: 'compare',   // 'compare' | 'up' | 'down'
      p2Step: 0,
      p3Step: 0,
      p4Mode: 'compare',   // 'compare' | 'up' | 'down'
      p5Mode: 'compare',   // 'compare' | 'safe' | 'rush'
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

    /* ---------------------- 단일 rAF 애니메이션 루프 & ResizeObserver ---------------------- */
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
      startAnimation(0);
    }

    function updatePlaybackControlsUI() {
      const pauseBtn = $id('btn-pause-play');
      const freezeBtn = $id('btn-freeze-key');

      if (pauseBtn) {
        if (appState.isPaused) {
          pauseBtn.className = 'ctrl-btn paused-state';
          pauseBtn.innerHTML = '<span>▶ 계속 보기</span>';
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

    function renderPlaybackBarHtml(includeFreezeToggle = false) {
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

    function bindPlaybackBar(freezeElapsedMs = null, onFreezeOn = null) {
      const btnPause = $id('btn-pause-play');
      const btnReplay = $id('btn-replay');
      const btnFreeze = $id('btn-freeze-key');
      if (btnPause) btnPause.addEventListener('click', togglePausePlay);
      if (btnReplay) btnReplay.addEventListener('click', replayAnimation);
      if (btnFreeze && freezeElapsedMs !== null) {
        btnFreeze.addEventListener('click', () => {
          if (appState.freezeKeyActive) {
            // 토글 해제 -> 계속 재생
            startAnimation(appState.pausedElapsed);
            showToast('애니메이션을 이어서 보여드려요');
          } else {
            if (onFreezeOn) onFreezeOn();
            pauseAt(freezeElapsedMs, true);
            showToast('띠 밖으로 벗어나는 핵심 순간에 멈췄어요');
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

    function renderBaseLegendHtml(extraHtml = '') {
      return `
        <div class="legend-bar">
          <span class="legend-item"><span class="legend-line" style="background:${COLORS.mid}"></span>가운데 20일선</span>
          <span class="legend-item"><span class="legend-band-chip"></span>평소 움직이는 띠</span>
          ${extraHtml}
        </div>
      `;
    }

    /**
     * ============================================================================
     * 5. 6페이지별 UI 및 절차적 애니메이션 렌더러 (Page 1 ~ Page 6)
     * ============================================================================
     */

    /* ------------------------- PAGE 1: 기본 개념 ------------------------- */
    function renderPage1() {
      const mode = appState.p1Mode; // 'compare' | 'up' | 'down'
      const isCompare = mode === 'compare';

      // 타임라인 (ms): ① 띠 안 움직임(0..26봉) -> ② 띠 밖 벗어남(30봉, 1.25초 멈칫) -> ③ 안으로 돌아옴(54봉)
      const T_INSIDE = 1550;
      const T_BREAK = 2150;
      const T_HOLD = 3400; // 약 1.25초 멈칫
      const T_END = 5100;
      const T_CYCLE = 7500;

      pageViewport.innerHTML = `
        <div class="page-enter">
          <span class="section-kicker tint-ok">1단계 · 기본 개념</span>
          <h2 class="page-heading">주가는 보통 띠 안에서 놀아요</h2>
          <p class="page-lead">
            평소에는 회색 띠 안에서 오르내리지만, <span class="accent-up">위로 튀어나가면 너무 빨리 오른 것</span>, <span class="accent-down">아래로 빠지면 너무 빨리 내린 것</span>이에요.
          </p>

          <div class="seg-tabs cols-3">
            <button type="button" data-p1-mode="compare" class="seg-tab-btn p1-tab ${mode === 'compare' ? 'active' : ''}">한눈에 비교</button>
            <button type="button" data-p1-mode="up" class="seg-tab-btn p1-tab ${mode === 'up' ? 'active up' : ''}">위 돌파 크게</button>
            <button type="button" data-p1-mode="down" class="seg-tab-btn p1-tab ${mode === 'down' ? 'active down' : ''}">아래 이탈 크게</button>
          </div>

          ${!isCompare ? `
            <div class="step-btn-grid">
              <button type="button" data-step="1" class="step-jump-btn p1-step-btn">① 띠 안에서 움직임</button>
              <button type="button" data-step="2" class="step-jump-btn p1-step-btn">② 띠 밖으로 벗어남</button>
              <button type="button" data-step="3" class="step-jump-btn p1-step-btn">③ 다시 안으로 돌아옴</button>
            </div>
          ` : ''}

          ${renderBaseLegendHtml()}

          <div class="charts-stack">
            ${(isCompare || mode === 'up') ? `
              <div class="chart-card">
                <div class="chart-card-head">
                  <div class="chart-card-title">
                    <span class="chart-dot" style="background:${COLORS.up}"></span>
                    <span>위로 튀어나감 (단기 과열)</span>
                  </div>
                  <span class="chart-pill-tag tint-up">너무 빨리 오름 ↑</span>
                </div>
                <div class="canvas-box ${isCompare ? 'h-compare' : 'h-single'}">
                  <canvas id="canvas-p1-up" class="chart-canvas" aria-label="볼린저 밴드 위 돌파 단기 과열 애니메이션 차트"></canvas>
                </div>
              </div>
            ` : ''}

            ${(isCompare || mode === 'down') ? `
              <div class="chart-card">
                <div class="chart-card-head">
                  <div class="chart-card-title">
                    <span class="chart-dot" style="background:${COLORS.down}"></span>
                    <span>아래로 빠짐 (단기 과매도)</span>
                  </div>
                  <span class="chart-pill-tag tint-down">너무 빨리 내림 ↓</span>
                </div>
                <div class="canvas-box ${isCompare ? 'h-compare' : 'h-single'}">
                  <canvas id="canvas-p1-down" class="chart-canvas" aria-label="볼린저 밴드 아래 이탈 단기 과매도 애니메이션 차트"></canvas>
                </div>
              </div>
            ` : ''}
          </div>

          ${renderPlaybackBarHtml(!isCompare)}

          <div class="tip-box">
            가운데 <span class="accent-ok">초록선(20일선)</span>을 중심으로 평소 오르내리는 폭을 띠로 그려 두었어요. 주가가 띠 밖으로 나가면 잠시 숨을 고르며 다시 안으로 들어오려는 성질이 있어요.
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

      const stepClassFn = () => (mode === 'up' ? 'active-up' : 'active-down');
      pageViewport.querySelectorAll('.p1-step-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const s = parseInt(btn.dataset.step, 10);
          appState.p1Step = s;
          highlightStepButtons('.p1-step-btn', s, stepClassFn);
          const jumpMap = { 1: T_INSIDE - 150, 2: T_BREAK + 600, 3: T_END };
          pauseAt(jumpMap[s], s === 2);
        });
      });

      bindPlaybackBar(!isCompare ? T_BREAK + 600 : null, () => {
        appState.p1Step = 2;
        highlightStepButtons('.p1-step-btn', 2, stepClassFn);
      });

      if (!isCompare) highlightStepButtons('.p1-step-btn', appState.p1Step || 1, stepClassFn);

      let lastAutoStep = -1;

      const makeP1Renderer = (canvasId, dataset, isUpBreak) => {
        const canvas = $id(canvasId);
        if (!canvas) return null;
        const accent = isUpBreak ? COLORS.up : COLORS.down;
        const peakIdx = 30;

        return (rawElapsed) => {
          const elapsed = rawElapsed % T_CYCLE;
          const theme = getCanvasTheme();
          const { ctx, w, h } = syncCanvasSize(canvas);
          fillChartBg(ctx, w, h, theme);

          const padL = 12, padR = 38, padT = 18, padB = 18;
          const plotW = w - padL - padR;
          const plotH = h - padT - padB;
          const minV = dataset.minV - 3.5;
          const maxV = dataset.maxV + 3.5;

          const xForIdx = (i) => padL + (i / (dataset.count - 1)) * plotW;
          const yForVal = (v) => padT + ((maxV - v) / (maxV - minV)) * plotH;

          let drawnCount = 0;
          let autoStep = 1;
          if (elapsed < T_INSIDE) {
            drawnCount = 26 * easeOutCubic(elapsed / T_INSIDE);
            autoStep = 1;
          } else if (elapsed < T_BREAK) {
            drawnCount = 26 + 5 * easeInOutQuad((elapsed - T_INSIDE) / (T_BREAK - T_INSIDE));
            autoStep = 2;
          } else if (elapsed < T_HOLD) {
            drawnCount = 31; // 돌파 순간 약 1.25초 멈칫!
            autoStep = 2;
          } else {
            drawnCount = 31 + (dataset.count - 31) * easeOutCubic(Math.min(1, (elapsed - T_HOLD) / (T_END - T_HOLD)));
            autoStep = 3;
          }

          if (!isCompare && !appState.isPaused && autoStep !== lastAutoStep) {
            lastAutoStep = autoStep;
            highlightStepButtons('.p1-step-btn', autoStep, stepClassFn);
          }

          const clipX = xForIdx(Math.min(dataset.count - 1, Math.max(0, drawnCount)));

          drawSoftGrid(ctx, padL, w - padR, padT, plotH, theme, 3);
          drawBollingerBand(ctx, dataset, xForIdx, yForVal, clipX + 2, h, theme);

          // 띠 밖으로 벗어난 영역 은은한 강조
          if (elapsed >= T_BREAK) {
            const bAlpha = Math.min(1, (elapsed - T_BREAK) / 360);
            ctx.save();
            ctx.globalAlpha = bAlpha;
            ctx.fillStyle = isUpBreak ? theme.breakUpFill : theme.breakDownFill;
            const bx = xForIdx(28.5);
            const bw = xForIdx(32) - bx;
            const by = isUpBreak ? yForVal(dataset.candles[peakIdx].high) - 5 : yForVal(dataset.lower[peakIdx]);
            const bh = isUpBreak
              ? (yForVal(dataset.upper[peakIdx]) - by)
              : (yForVal(dataset.candles[peakIdx].low) + 5 - by);
            drawRoundRect(ctx, bx, by, bw, Math.max(10, bh), 8);
            ctx.fill();
            ctx.restore();
          }

          const candleW = Math.max(4.0, (plotW / dataset.count) * 0.60);
          drawSequentialCandles(ctx, dataset, xForIdx, yForVal, drawnCount, candleW, theme, {
            highlightIndices: elapsed >= T_BREAK ? [29, 30] : []
          });

          // ① 띠 안에서 노는 중 안내 (초반)
          if (drawnCount >= 14 && elapsed < T_BREAK) {
            const a1 = Math.min(1, (drawnCount - 14) / 6);
            drawCalloutBadge(ctx, '평소엔 띠 안에서 움직여요', xForIdx(13), yForVal(dataset.mid[13]), isUpBreak ? 'below' : 'above', theme.neutralBadge, w - padR + 8, h, theme, {
              fontSize: isCompare ? 11.4 : 12.4, height: isCompare ? 23 : 26, offset: isCompare ? 18 : 22, alpha: a1
            });
          }

          // ② 띠 밖 돌파/이탈 멈칫 강조
          if (elapsed >= T_BREAK) {
            const a2 = Math.min(1, (elapsed - T_BREAK) / 360);
            const px = xForIdx(peakIdx);
            const py = yForVal(isUpBreak ? dataset.candles[peakIdx].high : dataset.candles[peakIdx].low);

            drawPulseMarker(ctx, px, py, accent, (elapsed - T_BREAK) / 1000, theme, isCompare ? 0.85 : 1.0);

            const msg = isUpBreak ? '위로 튀어나감! (너무 빨리 오름)' : '아래로 빠짐! (너무 빨리 내림)';
            drawCalloutBadge(ctx, msg, px, py, isUpBreak ? 'above' : 'below', accent, w, h, theme, {
              fontSize: isCompare ? 11.4 : 12.6, height: isCompare ? 24 : 27, offset: isCompare ? 11 : 15, alpha: a2
            });

            // ③ 다시 안으로 돌아옴 화살표
            if (elapsed >= T_HOLD + 350) {
              const a3 = easeOutCubic(Math.min(1, (elapsed - (T_HOLD + 350)) / 550));
              const retX = xForIdx(39);
              const retY = yForVal(dataset.mid[39]);
              drawThickArrow(ctx, px + 10, py + (isUpBreak ? 8 : -8), retX - 4, retY + (isUpBreak ? -6 : 6), COLORS.mid, theme, a3, 3.8);
              drawCalloutBadge(ctx, '다시 안으로 복귀', retX + 10, retY, isUpBreak ? 'below' : 'above', '#059669', w - padR + 10, h, theme, {
                fontSize: isCompare ? 11.2 : 12.2, height: isCompare ? 23 : 25, offset: 14, alpha: a3
              });
            }
          }

          // 우측 띠 끝 라벨
          if (drawnCount > dataset.count - 5) {
            const aEnd = (drawnCount - (dataset.count - 5)) / 5;
            const last = dataset.count - 1;
            drawRightBandLabels(ctx, padL + plotW, yForVal(dataset.upper[last]), yForVal(dataset.mid[last]), yForVal(dataset.lower[last]), w, padT, padT + plotH, theme, aEnd);
          }
        };
      };

      appState.activeRenderers = [];
      if (isCompare || mode === 'up') {
        const r1 = makeP1Renderer('canvas-p1-up', DATASETS.p1Up, true);
        if (r1) appState.activeRenderers.push(r1);
      }
      if (isCompare || mode === 'down') {
        const r2 = makeP1Renderer('canvas-p1-down', DATASETS.p1Down, false);
        if (r2) appState.activeRenderers.push(r2);
      }
    }

    /* ------------------------- PAGE 2: 숨 고르기 (띠 좁아짐 -> 폭발) ------------------------- */
    function renderPage2() {
      const mode = appState.p2Mode; // 'compare' | 'up' | 'down'
      const isCompare = mode === 'compare';

      // 타임라인: ① 조용히 좁아짐(0..27봉, 1.25초 멈칫) -> ② 방향 터짐(31봉) -> ③ 띠가 크게 벌어짐(54봉)
      const T_SQ = 1700;
      const T_SQ_HOLD = 2950; // 약 1.25초 멈칫
      const T_BURST = 3700;
      const T_END = 5600;
      const T_CYCLE = 8100;

      pageViewport.innerHTML = `
        <div class="page-enter">
          <span class="section-kicker tint-warn">2단계 · 숨 고르기</span>
          <h2 class="page-heading">띠가 좁아지면 곧 크게 움직여요</h2>
          <p class="page-lead">
            주가가 조용해지며 <span class="accent-warn">띠가 홀쭉하게 좁아지면</span> 힘을 모으는 중이에요. 다만 <strong class="text-strong">어느 쪽으로 터질지는 터질 때까지 몰라요!</strong>
          </p>

          <div class="seg-tabs cols-3">
            <button type="button" data-p2-mode="compare" class="seg-tab-btn p2-tab ${mode === 'compare' ? 'active' : ''}">위·아래 비교</button>
            <button type="button" data-p2-mode="up" class="seg-tab-btn p2-tab ${mode === 'up' ? 'active up' : ''}">위로 터짐 ▲</button>
            <button type="button" data-p2-mode="down" class="seg-tab-btn p2-tab ${mode === 'down' ? 'active down' : ''}">아래로 터짐 ▼</button>
          </div>

          ${!isCompare ? `
            <div class="step-btn-grid">
              <button type="button" data-step="1" class="step-jump-btn p2-step-btn">① 조용히 좁아짐</button>
              <button type="button" data-step="2" class="step-jump-btn p2-step-btn">② 방향 터짐</button>
              <button type="button" data-step="3" class="step-jump-btn p2-step-btn">③ 띠가 크게 벌어짐</button>
            </div>
          ` : ''}

          ${renderBaseLegendHtml(`<span class="legend-item"><span class="legend-box" style="background:${COLORS.warn}"></span>띠 좁아짐</span>`)}

          <div class="charts-stack">
            ${(isCompare || mode === 'up') ? `
              <div class="chart-card">
                <div class="chart-card-head">
                  <div class="chart-card-title">
                    <span class="chart-dot" style="background:${COLORS.up}"></span>
                    <span>좁아진 뒤 → 위로 크게 터짐</span>
                  </div>
                  <span class="chart-pill-tag tint-up">거래량 ↑ 상승</span>
                </div>
                <div class="canvas-box ${isCompare ? 'h-compare-vol' : 'h-tall'}">
                  <canvas id="canvas-p2-up" class="chart-canvas" aria-label="볼린저 밴드 좁아짐 후 위로 크게 상승하는 차트"></canvas>
                </div>
              </div>
            ` : ''}

            ${(isCompare || mode === 'down') ? `
              <div class="chart-card">
                <div class="chart-card-head">
                  <div class="chart-card-title">
                    <span class="chart-dot" style="background:${COLORS.down}"></span>
                    <span>좁아진 뒤 → 아래로 크게 터짐</span>
                  </div>
                  <span class="chart-pill-tag tint-down">거래량 ↑ 하락</span>
                </div>
                <div class="canvas-box ${isCompare ? 'h-compare-vol' : 'h-tall'}">
                  <canvas id="canvas-p2-down" class="chart-canvas" aria-label="볼린저 밴드 좁아짐 후 아래로 크게 하락하는 차트"></canvas>
                </div>
              </div>
            ` : ''}
          </div>

          ${renderPlaybackBarHtml(false)}

          <div class="tip-box tint-warn">
            <div class="tip-title">💡 꼭 기억하세요 — "미리 찍지 말고, 터지는 방향을 보세요"</div>
            띠가 좁아진 구간에서는 위로 갈지 아래로 갈지 아무도 모릅니다. <strong class="text-strong">거래량이 늘며 띠 밖으로 방향이 확실히 터질 때</strong> 확인하고 대응하세요.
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

      const stepClassFn = (s) => (s === 1 ? 'active-warn' : (mode === 'up' ? 'active-up' : 'active-down'));
      pageViewport.querySelectorAll('.p2-step-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const s = parseInt(btn.dataset.step, 10);
          appState.p2Step = s;
          highlightStepButtons('.p2-step-btn', s, stepClassFn);
          const jumpMap = { 1: T_SQ + 550, 2: T_BURST + 150, 3: T_END };
          pauseAt(jumpMap[s]);
        });
      });

      bindPlaybackBar();
      if (!isCompare) highlightStepButtons('.p2-step-btn', appState.p2Step || 1, stepClassFn);

      let lastAutoStep = -1;

      const makeP2Renderer = (canvasId, dataset, isUpBurst) => {
        const canvas = $id(canvasId);
        if (!canvas) return null;
        const accent = isUpBurst ? COLORS.up : COLORS.down;

        return (rawElapsed) => {
          const elapsed = rawElapsed % T_CYCLE;
          const theme = getCanvasTheme();
          const { ctx, w, h } = syncCanvasSize(canvas);
          fillChartBg(ctx, w, h, theme);

          const padL = 12, padR = 14, padT = 16;
          const splitY = Math.round(h * 0.72);
          const plotW = w - padL - padR;
          const plotH = splitY - padT - 6;
          const minV = dataset.minV - 3;
          const maxV = dataset.maxV + 3;

          const xForIdx = (i) => padL + (i / (dataset.count - 1)) * plotW;
          const yForVal = (v) => padT + ((maxV - v) / (maxV - minV)) * plotH;

          let drawnCount = 0;
          let autoStep = 1;
          if (elapsed < T_SQ) {
            drawnCount = 27.5 * easeOutCubic(elapsed / T_SQ);
            autoStep = 1;
          } else if (elapsed < T_SQ_HOLD) {
            drawnCount = 27.5; // 띠 좁아짐(스퀴즈) 강조 1.25초 멈칫!
            autoStep = 1;
          } else if (elapsed < T_BURST) {
            drawnCount = 27.5 + 4.5 * easeInOutQuad((elapsed - T_SQ_HOLD) / (T_BURST - T_SQ_HOLD));
            autoStep = 2;
          } else {
            drawnCount = 32 + (dataset.count - 32) * easeOutCubic(Math.min(1, (elapsed - T_BURST) / (T_END - T_BURST)));
            autoStep = 3;
          }

          if (!isCompare && !appState.isPaused && autoStep !== lastAutoStep) {
            lastAutoStep = autoStep;
            highlightStepButtons('.p2-step-btn', autoStep, stepClassFn);
          }

          const clipX = xForIdx(Math.min(dataset.count - 1, Math.max(0, drawnCount)));

          drawSoftGrid(ctx, padL, w - padR, padT, plotH, theme, 2);
          drawBollingerBand(ctx, dataset, xForIdx, yForVal, clipX + 2, splitY, theme, {
            squeezeRange: [11, 27]
          });

          // ① 스퀴즈 구간 주황색 점선 테두리 박스
          if (drawnCount >= 22) {
            const aSq = Math.min(1, (drawnCount - 22) / 5);
            const x1 = xForIdx(11);
            const x2 = xForIdx(27);
            const yTop = yForVal(Math.max(...dataset.upper.slice(11, 28))) - 7;
            const yBot = yForVal(Math.min(...dataset.lower.slice(11, 28))) + 7;

            ctx.save();
            ctx.globalAlpha = aSq;
            ctx.strokeStyle = COLORS.warn;
            ctx.lineWidth = 2;
            ctx.setLineDash([5, 4]);
            drawRoundRect(ctx, x1, yTop, x2 - x1, yBot - yTop, 10);
            ctx.stroke();
            ctx.restore();

            drawCalloutBadge(ctx, '띠가 좁아짐 (힘 모으는 중)', (x1 + x2) / 2, isUpBurst ? yTop : yBot, isUpBurst ? 'above' : 'below', COLORS.warn, w, splitY, theme, {
              fontSize: isCompare ? 11.2 : 12.2,
              height: isCompare ? 23 : 25,
              offset: isCompare ? 8 : 11,
              textColor: '#0F172A',
              alpha: aSq
            });
          }

          const candleW = Math.max(4.0, (plotW / dataset.count) * 0.60);
          drawSequentialCandles(ctx, dataset, xForIdx, yForVal, drawnCount, candleW, theme, {
            highlightIndices: elapsed >= T_SQ_HOLD + 250 ? [29, 30] : []
          });

          // 하단 거래량 막대
          const { volTop, volH } = drawVolumePane(ctx, dataset.candles, xForIdx, drawnCount, candleW, splitY, h, padL, w - padR, theme, {
            surgeIndices: [29, 30, 31],
            weakIndices: Array.from({ length: 17 }, (_, k) => 11 + k)
          });

          // ② 방향 터짐 + ③ 띠 크게 벌어짐 강조
          if (elapsed >= T_SQ_HOLD + 350) {
            const aB = easeOutCubic(Math.min(1, (elapsed - (T_SQ_HOLD + 350)) / 500));
            const bx = xForIdx(30);
            const by = yForVal(isUpBurst ? dataset.candles[30].high : dataset.candles[30].low);

            drawPulseMarker(ctx, bx, by, accent, (elapsed - T_SQ_HOLD) / 1000, theme, isCompare ? 0.8 : 0.95);

            // 거래량 폭발 라벨
            drawCalloutBadge(ctx, '거래량 ↑', bx + 40, volTop + volH * 0.42, 'center', accent, w, h, theme, {
              fontSize: 11, height: 20, noPointer: true, alpha: aB
            });

            if (elapsed >= T_BURST + 250) {
              const aW = easeOutCubic(Math.min(1, (elapsed - (T_BURST + 250)) / 550));
              const endX = xForIdx(44);
              const endY = yForVal(isUpBurst ? dataset.candles[44].close : dataset.candles[44].close);
              drawThickArrow(ctx, bx + 8, by + (isUpBurst ? -2 : 2), endX, endY, accent, theme, aW, 4.0);

              drawCalloutBadge(
                ctx,
                isUpBurst ? '위로 폭발! 띠 활짝 벌어짐' : '아래로 폭발! 띠 활짝 벌어짐',
                endX - 18,
                isUpBurst ? yForVal(dataset.upper[44]) : yForVal(dataset.lower[44]),
                isUpBurst ? 'above' : 'below',
                accent,
                w,
                splitY,
                theme,
                { fontSize: isCompare ? 11.2 : 12.2, height: isCompare ? 23 : 26, offset: 8, alpha: aW }
              );
            }
          }
        };
      };

      appState.activeRenderers = [];
      if (isCompare || mode === 'up') {
        const r1 = makeP2Renderer('canvas-p2-up', DATASETS.p2Up, true);
        if (r1) appState.activeRenderers.push(r1);
      }
      if (isCompare || mode === 'down') {
        const r2 = makeP2Renderer('canvas-p2-down', DATASETS.p2Down, false);
        if (r2) appState.activeRenderers.push(r2);
      }
    }

    /* ------------------------- PAGE 3: 실전 응용 ① 횡보장 띠 활용 ------------------------- */
    function renderPage3() {
      const ds = DATASETS.p3Sideways;
      const idxLow = DATASETS.p3IdxLow;
      const idxMid = DATASETS.p3IdxMid;
      const idxHigh = DATASETS.p3IdxHigh;

      // 3단계 멈칫 타임라인
      const T1 = 1400, T1_HOLD = 2600;
      const T2 = 3600, T2_HOLD = 4750;
      const T3 = 5800, T3_HOLD = 7050;
      const T_END = 8200, T_CYCLE = 10400;

      pageViewport.innerHTML = `
        <div class="page-enter">
          <span class="section-kicker tint-ok">3단계 · 실전 응용 ①</span>
          <h2 class="page-heading">옆으로 오르내릴 때 띠 활용하기</h2>
          <p class="page-lead">
            주가가 일정한 폭에서 옆으로 오르내릴 때는 <span class="accent-up">아래 띠</span>·<span class="accent-ok">초록선</span>·<span class="accent-warn">위 띠</span>를 길잡이로 활용해요.
          </p>

          <div class="step-btn-grid">
            <button type="button" data-step="1" class="step-jump-btn p3-step-btn">① 아래 띠<br/>닿고 반등</button>
            <button type="button" data-step="2" class="step-jump-btn p3-step-btn">② 초록선<br/>통과 확인</button>
            <button type="button" data-step="3" class="step-jump-btn p3-step-btn">③ 위 띠<br/>숨 고르기</button>
          </div>

          ${renderBaseLegendHtml()}

          <div class="chart-card">
            <div class="chart-card-head">
              <div class="chart-card-title">
                <span class="chart-dot" style="background:${COLORS.mid}"></span>
                <span>횡보장 · 아래 띠 ↔ 위 띠 왕복 흐름</span>
              </div>
              <span class="chart-pill-tag tint-ok">3단계 길잡이</span>
            </div>
            <div class="canvas-box h-single">
              <canvas id="canvas-p3" class="chart-canvas" aria-label="횡보장에서 볼린저 밴드 하단 중심선 상단을 활용하는 애니메이션 차트"></canvas>
            </div>
          </div>

          ${renderPlaybackBarHtml(false)}

          <div class="tip-box" id="p3-step-tip"></div>
        </div>
      `;

      const stepClassFn = (s) => (s === 1 ? 'active-up' : s === 2 ? 'active-ok' : 'active-warn');

      function updateP3Tip(step) {
        const box = $id('p3-step-tip');
        if (!box) return;
        if (step === 1) {
          box.className = 'tip-box tint-up';
          box.innerHTML = '<div class="tip-title">① 아래 띠 닿고 반등 — "너무 빠졌나? 관심"</div>평소보다 많이 내려와 아래 띠에 닿은 뒤 빨간 봉으로 고개를 들면 <strong>"너무 빠졌나?"</strong> 하고 관심을 가져볼 자리예요.';
        } else if (step === 2) {
          box.className = 'tip-box tint-ok';
          box.innerHTML = '<div class="tip-title">② 가운데 초록선(20일) 통과 — "흐름 회복 확인"</div>가운데 초록선(20일 평균)을 위로 넘어서면 <strong>내리던 기운이 꺾이고 흐름이 살아났구나</strong> 하고 안심할 수 있어요.';
        } else {
          box.className = 'tip-box tint-warn';
          box.innerHTML = '<div class="tip-title">③ 위 띠 닿고 숨 고르기 — "많이 올랐네, 일부 챙기기"</div>위 띠 근처까지 올라오면 단기적으로 많이 오른 구간이라 숨을 고르기 쉬워요. <strong>욕심을 줄이고 일부 수익을 챙겨 두면</strong> 마음 편해요.';
        }
      }

      pageViewport.querySelectorAll('.p3-step-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const s = parseInt(btn.dataset.step, 10);
          appState.p3Step = s;
          highlightStepButtons('.p3-step-btn', s, stepClassFn);
          updateP3Tip(s);
          const jumpMap = { 1: T1 + 550, 2: T2 + 550, 3: T3 + 550 };
          pauseAt(jumpMap[s]);
        });
      });

      bindPlaybackBar();
      highlightStepButtons('.p3-step-btn', appState.p3Step || 1, stepClassFn);
      updateP3Tip(appState.p3Step || 1);

      const canvas = $id('canvas-p3');
      let lastAutoStep = -1;

      appState.activeRenderers = [(rawElapsed) => {
        const elapsed = rawElapsed % T_CYCLE;
        const theme = getCanvasTheme();
        const { ctx, w, h } = syncCanvasSize(canvas);
        fillChartBg(ctx, w, h, theme);

        const padL = 12, padR = 38, padT = 20, padB = 20;
        const plotW = w - padL - padR;
        const plotH = h - padT - padB;
        const minV = ds.minV - 3.5;
        const maxV = ds.maxV + 3.5;

        const xForIdx = (i) => padL + (i / (ds.count - 1)) * plotW;
        const yForVal = (v) => padT + ((maxV - v) / (maxV - minV)) * plotH;

        let drawnCount = 0;
        let autoStep = 1;
        if (elapsed < T1) {
          drawnCount = (idxLow + 1) * easeOutCubic(elapsed / T1);
          autoStep = 1;
        } else if (elapsed < T1_HOLD) {
          drawnCount = idxLow + 1;
          autoStep = 1;
        } else if (elapsed < T2) {
          drawnCount = (idxLow + 1) + (idxMid - idxLow) * easeInOutQuad((elapsed - T1_HOLD) / (T2 - T1_HOLD));
          autoStep = 2;
        } else if (elapsed < T2_HOLD) {
          drawnCount = idxMid + 1;
          autoStep = 2;
        } else if (elapsed < T3) {
          drawnCount = (idxMid + 1) + (idxHigh - idxMid) * easeInOutQuad((elapsed - T2_HOLD) / (T3 - T2_HOLD));
          autoStep = 3;
        } else if (elapsed < T3_HOLD) {
          drawnCount = idxHigh + 1;
          autoStep = 3;
        } else {
          drawnCount = (idxHigh + 1) + (ds.count - (idxHigh + 1)) * easeOutCubic(Math.min(1, (elapsed - T3_HOLD) / (T_END - T3_HOLD)));
          autoStep = 3;
        }

        if (!appState.isPaused && autoStep !== lastAutoStep) {
          lastAutoStep = autoStep;
          highlightStepButtons('.p3-step-btn', autoStep, stepClassFn);
          updateP3Tip(autoStep);
        }

        const clipX = xForIdx(Math.min(ds.count - 1, Math.max(0, drawnCount)));

        drawSoftGrid(ctx, padL, w - padR, padT, plotH, theme, 3);
        drawBollingerBand(ctx, ds, xForIdx, yForVal, clipX + 2, h, theme);

        const candleW = Math.max(4.2, (plotW / ds.count) * 0.60);
        const hiList = [];
        if (elapsed >= T1) hiList.push(idxLow);
        if (elapsed >= T2) hiList.push(idxMid);
        if (elapsed >= T3) hiList.push(idxHigh);

        drawSequentialCandles(ctx, ds, xForIdx, yForVal, drawnCount, candleW, theme, { highlightIndices: hiList });

        // ① 아래 띠 반등
        if (elapsed >= T1) {
          const a1 = Math.min(1, (elapsed - T1) / 350);
          const x1 = xForIdx(idxLow);
          const y1 = yForVal(ds.lower[idxLow]);
          drawPulseMarker(ctx, x1, y1, COLORS.up, (elapsed - T1) / 1000, theme, 0.92);
          drawCalloutBadge(ctx, '① 너무 빠졌나? 관심', x1, y1, 'below', COLORS.up, w, h, theme, {
            fontSize: 12, height: 25, offset: 14, alpha: a1
          });
        }

        // ② 가운데 초록선 통과
        if (elapsed >= T2) {
          const a2 = Math.min(1, (elapsed - T2) / 350);
          const x2 = xForIdx(idxMid);
          const y2 = yForVal(ds.mid[idxMid]);
          drawPulseMarker(ctx, x2, y2, COLORS.mid, (elapsed - T2) / 1000, theme, 0.92);
          drawCalloutBadge(ctx, '② 흐름 회복 확인', x2, y2, 'below', '#059669', w, h, theme, {
            fontSize: 12, height: 25, offset: 18, alpha: a2
          });
        }

        // ③ 위 띠 도달 & 숨 고르기
        if (elapsed >= T3) {
          const a3 = Math.min(1, (elapsed - T3) / 350);
          const x3 = xForIdx(idxHigh);
          const y3 = yForVal(ds.upper[idxHigh]);
          drawPulseMarker(ctx, x3, y3, COLORS.warn, (elapsed - T3) / 1000, theme, 0.96);
          drawCalloutBadge(ctx, '③ 많이 올랐네, 일부 챙기기', x3, y3, 'above', COLORS.warn, w, h, theme, {
            fontSize: 12, height: 25, offset: 14, textColor: '#0F172A', alpha: a3
          });
        }

        if (drawnCount > ds.count - 5) {
          const aEnd = (drawnCount - (ds.count - 5)) / 5;
          const last = ds.count - 1;
          drawRightBandLabels(ctx, padL + plotW, yForVal(ds.upper[last]), yForVal(ds.mid[last]), yForVal(ds.lower[last]), w, padT, padT + plotH, theme, aEnd);
        }
      }];
    }

    /* ------------------------- PAGE 4: 주의할 점 (밴드워킹: 띠 타기) ------------------------- */
    function renderPage4() {
      const mode = appState.p4Mode; // 'compare' | 'up' | 'down'
      const isCompare = mode === 'compare';

      pageViewport.innerHTML = `
        <div class="page-enter">
          <span class="section-kicker tint-warn">4단계 · 최대 주의사항</span>
          <h2 class="page-heading">띠를 타고 계속 달릴 때 조심!</h2>
          <p class="page-lead">
            힘이 아주 셀 때는 띠가 활짝 벌어지며 주가가 <strong class="text-strong">띠에 바짝 붙어 계속 달립니다.</strong> 띠에 닿았다고 무조건 반대로 움직이진 않아요!
          </p>

          <div class="seg-tabs cols-3">
            <button type="button" data-p4-mode="compare" class="seg-tab-btn p4-tab ${mode === 'compare' ? 'active' : ''}">위·아래 비교</button>
            <button type="button" data-p4-mode="up" class="seg-tab-btn p4-tab ${mode === 'up' ? 'active up' : ''}">계속 오를 때<br/>(빨리 팜 주의)</button>
            <button type="button" data-p4-mode="down" class="seg-tab-btn p4-tab ${mode === 'down' ? 'active down' : ''}">계속 내릴 때<br/>(성급히 삼 주의)</button>
          </div>

          ${renderBaseLegendHtml()}

          <div class="charts-stack">
            ${(isCompare || mode === 'up') ? `
              <div class="chart-card">
                <div class="chart-card-head">
                  <div class="chart-card-title">
                    <span class="chart-dot" style="background:${COLORS.up}"></span>
                    <span>계속 오를 때 (위 띠 타고 달림)</span>
                  </div>
                  <span class="chart-pill-tag tint-up">너무 빨리 팜 주의</span>
                </div>
                <div class="canvas-box ${isCompare ? 'h-compare' : 'h-single'}">
                  <canvas id="canvas-p4-up" class="chart-canvas" aria-label="주가가 상단 볼린저 밴드를 타고 계속 상승하는 밴드워킹 차트"></canvas>
                </div>
              </div>
            ` : ''}

            ${(isCompare || mode === 'down') ? `
              <div class="chart-card">
                <div class="chart-card-head">
                  <div class="chart-card-title">
                    <span class="chart-dot" style="background:${COLORS.down}"></span>
                    <span>계속 내릴 때 (아래 띠 타고 미끄러짐)</span>
                  </div>
                  <span class="chart-pill-tag tint-down">성급히 삼 주의</span>
                </div>
                <div class="canvas-box ${isCompare ? 'h-compare' : 'h-single'}">
                  <canvas id="canvas-p4-down" class="chart-canvas" aria-label="주가가 하단 볼린저 밴드를 뚫고 계속 하락하는 밴드워킹 차트"></canvas>
                </div>
              </div>
            ` : ''}
          </div>

          ${renderPlaybackBarHtml(false)}

          <div class="tip-box tint-warn">
            <div class="tip-title">⚠ 가장 많이 속는 실전 함정!</div>
            • <strong>위 띠에 닿았다고 바로 다 팔면</strong> 큰 상승을 놓치기 쉬워요.<br/>
            • <strong>아래 띠에 닿았다고 바로 사면</strong> 띠가 아래로 열리며 계속 떨어질 수 있어요.
          </div>
        </div>
      `;

      pageViewport.querySelectorAll('.p4-tab').forEach((btn) => {
        btn.addEventListener('click', () => {
          appState.p4Mode = btn.dataset.p4Mode;
          mountCurrentPage();
        });
      });

      bindPlaybackBar();

      const T_TOUCH = 1650;
      const T_HOLD = 2850; // 첫 띠 터치에서 1.2초 멈칫 ("여기서 바로 팔면 / 사면...")
      const T_END = 5300;
      const T_CYCLE = 7800;

      const makeP4Renderer = (canvasId, dataset, isWalkUp) => {
        const canvas = $id(canvasId);
        if (!canvas) return null;
        const accent = isWalkUp ? COLORS.up : COLORS.down;
        const firstTouchIdx = 22;

        return (rawElapsed) => {
          const elapsed = rawElapsed % T_CYCLE;
          const theme = getCanvasTheme();
          const { ctx, w, h } = syncCanvasSize(canvas);
          fillChartBg(ctx, w, h, theme);

          const padL = 12, padR = 14, padT = 18, padB = 18;
          const plotW = w - padL - padR;
          const plotH = h - padT - padB;
          const minV = dataset.minV - 4;
          const maxV = dataset.maxV + 4;

          const xForIdx = (i) => padL + (i / (dataset.count - 1)) * plotW;
          const yForVal = (v) => padT + ((maxV - v) / (maxV - minV)) * plotH;

          let drawnCount = 0;
          if (elapsed < T_TOUCH) {
            drawnCount = (firstTouchIdx + 1) * easeOutCubic(elapsed / T_TOUCH);
          } else if (elapsed < T_HOLD) {
            drawnCount = firstTouchIdx + 1;
          } else {
            drawnCount = (firstTouchIdx + 1) + (dataset.count - (firstTouchIdx + 1)) * easeInOutQuad(Math.min(1, (elapsed - T_HOLD) / (T_END - T_HOLD)));
          }

          const clipX = xForIdx(Math.min(dataset.count - 1, Math.max(0, drawnCount)));

          drawSoftGrid(ctx, padL, w - padR, padT, plotH, theme, 3);
          drawBollingerBand(ctx, dataset, xForIdx, yForVal, clipX + 2, h, theme, {
            upperColor: isWalkUp ? COLORS.up : theme.bandEdge,
            lowerColor: !isWalkUp ? COLORS.down : theme.bandEdge,
            edgeWidth: 2.3
          });

          const candleW = Math.max(4.0, (plotW / dataset.count) * 0.60);
          drawSequentialCandles(ctx, dataset, xForIdx, yForVal, drawnCount, candleW, theme, {
            highlightIndices: elapsed >= T_TOUCH ? [firstTouchIdx] : []
          });

          // 첫 터치 지점 강조
          if (elapsed >= T_TOUCH) {
            const a1 = Math.min(1, (elapsed - T_TOUCH) / 360);
            const tx = xForIdx(firstTouchIdx);
            const ty = yForVal(isWalkUp ? dataset.candles[firstTouchIdx].high : dataset.candles[firstTouchIdx].low);

            drawPulseMarker(ctx, tx, ty, COLORS.warn, (elapsed - T_TOUCH) / 1000, theme, isCompare ? 0.8 : 0.92);

            if (elapsed < T_HOLD + 450) {
              drawCalloutBadge(
                ctx,
                isWalkUp ? '여기서 바로 팔면?' : '여기서 바로 사면?',
                tx,
                ty,
                isWalkUp ? 'above' : 'below',
                COLORS.warn,
                w,
                h,
                theme,
                { fontSize: isCompare ? 11.4 : 12.5, height: isCompare ? 23 : 26, offset: 12, textColor: '#0F172A', alpha: a1 }
              );
            }
          }

          // 띠 벌어지며 계속 달리는 연출 (화살표 + 주의 말풍선)
          if (elapsed >= T_HOLD + 350) {
            const walkP = easeOutCubic(Math.min(1, (elapsed - (T_HOLD + 350)) / 1300));
            const sX = xForIdx(firstTouchIdx + 2);
            const sY = yForVal(isWalkUp ? dataset.upper[firstTouchIdx + 2] : dataset.lower[firstTouchIdx + 2]);
            const eX = xForIdx(48);
            const eY = yForVal(isWalkUp ? dataset.upper[48] : dataset.lower[48]);

            // 띠를 타고 달리는 굵은 화살표
            drawThickArrow(ctx, sX, sY + (isWalkUp ? -10 : 10), eX, eY + (isWalkUp ? -10 : 10), accent, theme, walkP, 4.2);

            // 띠가 벌어지는 방향 표시(세로 확장 화살표)
            if (walkP > 0.45) {
              const widenP = Math.min(1, (walkP - 0.45) / 0.55);
              const wx = xForIdx(42);
              const wyMid = yForVal(dataset.mid[42]);
              const wyEdge = yForVal(isWalkUp ? dataset.lower[42] : dataset.upper[42]);
              drawThickArrow(ctx, wx, wyMid, wx, wyEdge + (isWalkUp ? 4 : -4), COLORS.warn, theme, widenP, 2.8);

              const warnMsg = isWalkUp
                ? '바로 팔면 큰 상승을 놓쳐요!'
                : '바로 사면 계속 떨어질 수 있어요!';
              drawCalloutBadge(
                ctx,
                warnMsg,
                xForIdx(34),
                isWalkUp ? yForVal(dataset.lower[34]) : yForVal(dataset.upper[34]),
                isWalkUp ? 'below' : 'above',
                accent,
                w,
                h,
                theme,
                { fontSize: isCompare ? 11.4 : 12.6, height: isCompare ? 24 : 27, offset: isCompare ? 8 : 12, alpha: widenP }
              );
            }
          }
        };
      };

      appState.activeRenderers = [];
      if (isCompare || mode === 'up') {
        const r1 = makeP4Renderer('canvas-p4-up', DATASETS.p4WalkUp, true);
        if (r1) appState.activeRenderers.push(r1);
      }
      if (isCompare || mode === 'down') {
        const r2 = makeP4Renderer('canvas-p4-down', DATASETS.p4WalkDown, false);
        if (r2) appState.activeRenderers.push(r2);
      }
    }

    /* ------------------------- PAGE 5: 실전 응용 ② 안전하게 확인하기 ------------------------- */
    function renderPage5() {
      const mode = appState.p5Mode; // 'compare' | 'safe' | 'rush'
      const isCompare = mode === 'compare';

      pageViewport.innerHTML = `
        <div class="page-enter">
          <span class="section-kicker tint-ok">5단계 · 실전 응용 ②</span>
          <h2 class="page-heading">띠 밖으로 나갔을 때 안전하게 확인하기</h2>
          <p class="page-lead">
            아래 띠 밖으로 빠졌을 때 바로 사지 말고, <span class="accent-up">거래량이 늘며 빨간 봉이 띠 안으로 돌아오는지</span> 확인하면 훨씬 안전해요.
          </p>

          <div class="seg-tabs cols-3">
            <button type="button" data-p5-mode="compare" class="seg-tab-btn p5-tab ${mode === 'compare' ? 'active' : ''}">위·아래 비교</button>
            <button type="button" data-p5-mode="safe" class="seg-tab-btn p5-tab ${mode === 'safe' ? 'active ok' : ''}">안전한 확인<br/>(안으로 복귀)</button>
            <button type="button" data-p5-mode="rush" class="seg-tab-btn p5-tab ${mode === 'rush' ? 'active down' : ''}">성급한 매수<br/>(계속 하락)</button>
          </div>

          <div class="charts-stack">
            ${(isCompare || mode === 'safe') ? `
              <div class="chart-card">
                <div class="chart-card-head">
                  <div class="chart-card-title">
                    <span class="chart-dot" style="background:${COLORS.up}"></span>
                    <span>✓ 안전한 확인 (거래량 ↑ + 띠 안 복귀)</span>
                  </div>
                  <span class="chart-pill-tag tint-ok">안전</span>
                </div>
                <div class="canvas-box ${isCompare ? 'h-compare-vol' : 'h-tall'}">
                  <canvas id="canvas-p5-safe" class="chart-canvas" aria-label="거래량 증가와 함께 빨간 봉이 볼린저 밴드 안으로 복귀하는 안전한 확인 차트"></canvas>
                </div>
              </div>
            ` : ''}

            ${(isCompare || mode === 'rush') ? `
              <div class="chart-card">
                <div class="chart-card-head">
                  <div class="chart-card-title">
                    <span class="chart-dot" style="background:${COLORS.down}"></span>
                    <span>⚠ 성급한 매수 (띠 밖 파란 봉 지속)</span>
                  </div>
                  <span class="chart-pill-tag tint-down">위험</span>
                </div>
                <div class="canvas-box ${isCompare ? 'h-compare-vol' : 'h-tall'}">
                  <canvas id="canvas-p5-rush" class="chart-canvas" aria-label="볼린저 밴드 밖에서 성급히 매수해 계속 하락하는 차트"></canvas>
                </div>
              </div>
            ` : ''}
          </div>

          ${renderPlaybackBarHtml(false)}

          <div class="tip-box tint-ok">
            <div class="tip-title">✔ 떨어지는 칼날을 맨손으로 잡지 마세요</div>
            아래 띠 밖으로 빠졌을 때 <strong>하루·이틀만 더 지켜보며</strong> 거래량이 늘고 빨간 봉이 띠 안으로 들어오는 걸 확인하면 위험을 크게 줄일 수 있어요.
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

      const T_DROP = 1700;
      const T_CONFIRM = 2300;
      const T_HOLD = 3550; // 약 1.25초 멈칫!
      const T_END = 5400;
      const T_CYCLE = 7900;

      const makeP5Renderer = (canvasId, dataset, isSafe) => {
        const canvas = $id(canvasId);
        if (!canvas) return null;
        const keyIdx = isSafe ? 27 : 25;

        return (rawElapsed) => {
          const elapsed = rawElapsed % T_CYCLE;
          const theme = getCanvasTheme();
          const { ctx, w, h } = syncCanvasSize(canvas);
          fillChartBg(ctx, w, h, theme);

          const padL = 12, padR = 14, padT = 16;
          const splitY = Math.round(h * 0.72);
          const plotW = w - padL - padR;
          const plotH = splitY - padT - 6;
          const minV = dataset.minV - 3;
          const maxV = dataset.maxV + 3;

          const xForIdx = (i) => padL + (i / (dataset.count - 1)) * plotW;
          const yForVal = (v) => padT + ((maxV - v) / (maxV - minV)) * plotH;

          let drawnCount = 0;
          if (elapsed < T_DROP) {
            drawnCount = 26 * easeOutCubic(elapsed / T_DROP);
          } else if (elapsed < T_CONFIRM) {
            drawnCount = 26 + 2 * easeInOutQuad((elapsed - T_DROP) / (T_CONFIRM - T_DROP));
          } else if (elapsed < T_HOLD) {
            drawnCount = 28; // 확인 순간 약 1.25초 멈칫!
          } else {
            drawnCount = 28 + (dataset.count - 28) * easeOutCubic(Math.min(1, (elapsed - T_HOLD) / (T_END - T_HOLD)));
          }

          const clipX = xForIdx(Math.min(dataset.count - 1, Math.max(0, drawnCount)));

          drawSoftGrid(ctx, padL, w - padR, padT, plotH, theme, 2);
          drawBollingerBand(ctx, dataset, xForIdx, yForVal, clipX + 2, splitY, theme);

          const candleW = Math.max(4.0, (plotW / dataset.count) * 0.60);
          drawSequentialCandles(ctx, dataset, xForIdx, yForVal, drawnCount, candleW, theme, {
            highlightIndices: elapsed >= T_CONFIRM ? [keyIdx] : []
          });

          const { volTop, volH } = drawVolumePane(ctx, dataset.candles, xForIdx, drawnCount, candleW, splitY, h, padL, w - padR, theme, {
            surgeIndices: isSafe ? [27, 28] : [],
            weakIndices: !isSafe ? [26, 27, 28, 29] : []
          });

          // 핵심 확인 순간 멈칫 강조
          if (elapsed >= T_CONFIRM) {
            const a = Math.min(1, (elapsed - T_CONFIRM) / 360);
            const kx = xForIdx(keyIdx);

            if (isSafe) {
              const ky = yForVal(dataset.candles[keyIdx].close);
              drawPulseMarker(ctx, kx, ky, COLORS.up, (elapsed - T_CONFIRM) / 1000, theme, isCompare ? 0.85 : 1.0);

              drawCalloutBadge(ctx, '띠 안으로 돌아올 때 확인!', kx, yForVal(dataset.candles[keyIdx].high), 'above', COLORS.up, w, splitY, theme, {
                fontSize: isCompare ? 11.4 : 12.6, height: isCompare ? 24 : 26, offset: 12, alpha: a
              });

              // 거래량 증가 점선 박스
              ctx.save();
              ctx.globalAlpha = a;
              ctx.strokeStyle = COLORS.up;
              ctx.lineWidth = 1.6;
              ctx.setLineDash([4, 3]);
              drawRoundRect(ctx, kx - candleW, volTop - 2, (xForIdx(28) - kx) + candleW * 2, volH + 4, 5);
              ctx.stroke();
              ctx.restore();

              drawCalloutBadge(ctx, '거래량 ↑', kx + 46, volTop + volH * 0.42, 'center', COLORS.up, w, h, theme, {
                fontSize: 11, height: 20, noPointer: true, alpha: a
              });

              if (elapsed >= T_HOLD + 250) {
                const upP = easeOutCubic(Math.min(1, (elapsed - (T_HOLD + 250)) / 650));
                drawThickArrow(ctx, kx + 12, ky - 4, xForIdx(42), yForVal(dataset.candles[42].close), COLORS.up, theme, upP, 4.0);
              }
            } else {
              const ky = yForVal(dataset.candles[keyIdx].low);
              drawPulseMarker(ctx, kx, ky, COLORS.down, (elapsed - T_CONFIRM) / 1000, theme, isCompare ? 0.82 : 0.96);

              drawCalloutBadge(ctx, '떨어지는 중엔 잠시 대기!', kx + 10, yForVal(dataset.candles[keyIdx].high), 'above', COLORS.down, w, splitY, theme, {
                fontSize: isCompare ? 11.4 : 12.6, height: isCompare ? 24 : 26, offset: 12, alpha: a
              });

              drawCalloutBadge(ctx, '반등 거래량 없음', kx + 54, volTop + volH * 0.45, 'center', theme.neutralBadge, w, h, theme, {
                fontSize: 10.8, height: 20, noPointer: true, alpha: a
              });

              if (elapsed >= T_HOLD + 250) {
                const dnP = easeOutCubic(Math.min(1, (elapsed - (T_HOLD + 250)) / 650));
                drawThickArrow(ctx, kx + 12, ky + 4, xForIdx(42), yForVal(dataset.candles[42].close), COLORS.down, theme, dnP, 4.0);
              }
            }
          }
        };
      };

      appState.activeRenderers = [];
      if (isCompare || mode === 'safe') {
        const r1 = makeP5Renderer('canvas-p5-safe', DATASETS.p5Safe, true);
        if (r1) appState.activeRenderers.push(r1);
      }
      if (isCompare || mode === 'rush') {
        const r2 = makeP5Renderer('canvas-p5-rush', DATASETS.p5Rush, false);
        if (r2) appState.activeRenderers.push(r2);
      }
    }

    /* ------------------------- PAGE 6: 실전 확인 (미니 퀴즈 & 핵심 3줄 정리) ------------------------- */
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
          <h2 class="page-heading">미니 퀴즈 &amp; 핵심 3줄 정리</h2>

          <!-- ==================== 문제 1 (스퀴즈 좁아짐) ==================== -->
          <article class="quiz-card">
            <p class="quiz-q-text">
              <span class="accent-warn">Q1.</span> 띠가 아주 좁아졌습니다. 어떻게 보는 게 좋을까요?
            </p>

            <!-- 다크모드 CSS 변수 실시간 반응 SVG 1 -->
            <div class="quiz-svg-box">
              <svg viewBox="0 0 340 132" role="img" aria-label="볼린저 밴드가 넓었다가 오른쪽으로 갈수록 아주 좁아져 힘을 모으는 차트">
                <line x1="12" y1="36" x2="328" y2="36" stroke="var(--border-main)" stroke-dasharray="3 4"/>
                <line x1="12" y1="68" x2="328" y2="68" stroke="var(--border-main)" stroke-dasharray="3 4"/>
                <line x1="12" y1="100" x2="328" y2="100" stroke="var(--border-main)" stroke-dasharray="3 4"/>

                <!-- 볼린저 띠 내부 채우기 (왼쪽 넓음 -> 오른쪽 아주 좁아짐) -->
                <path d="M 16 24 C 78 24, 125 50, 175 56 L 316 58 L 316 78 L 175 80 C 125 86, 78 112, 16 112 Z" fill="#6B7280" fill-opacity="0.16"/>
                <!-- 상단·하단 띠 선 -->
                <path d="M 16 24 C 78 24, 125 50, 175 56 L 316 58" fill="none" stroke="#6B7280" stroke-width="2.2"/>
                <path d="M 16 112 C 78 112, 125 86, 175 80 L 316 78" fill="none" stroke="#6B7280" stroke-width="2.2"/>
                <!-- 가운데 초록 20일선 -->
                <path d="M 16 68 L 316 68" fill="none" stroke="#10B981" stroke-width="2.6"/>

                <!-- 왼쪽 큰 변동 캔들들 -->
                <rect x="28" y="42" width="7" height="22" rx="1.4" fill="#E53935"/>
                <rect x="46" y="48" width="7" height="26" rx="1.4" fill="#1E88E5"/>
                <rect x="64" y="66" width="7" height="24" rx="1.4" fill="#1E88E5"/>
                <rect x="84" y="64" width="7" height="20" rx="1.4" fill="#E53935"/>
                <rect x="104" y="54" width="7" height="18" rx="1.4" fill="#E53935"/>
                <rect x="124" y="60" width="7" height="14" rx="1.4" fill="#1E88E5"/>
                <rect x="144" y="62" width="7" height="12" rx="1.4" fill="#E53935"/>

                <!-- 오른쪽 좁아진 구간 주황 점선 강조 + 작은 캔들들 -->
                <rect x="172" y="50" width="146" height="36" rx="9" fill="#F59E0B" fill-opacity="0.16" stroke="#F59E0B" stroke-width="2" stroke-dasharray="5 3"/>
                <rect x="184" y="64" width="7" height="8" rx="1.2" fill="#E53935"/>
                <rect x="202" y="65" width="7" height="7" rx="1.2" fill="#1E88E5"/>
                <rect x="220" y="64" width="7" height="7" rx="1.2" fill="#E53935"/>
                <rect x="238" y="66" width="7" height="6" rx="1.2" fill="#1E88E5"/>
                <rect x="256" y="64" width="7" height="7" rx="1.2" fill="#E53935"/>
                <rect x="274" y="65" width="7" height="6" rx="1.2" fill="#1E88E5"/>
                <rect x="292" y="64" width="7" height="7" rx="1.2" fill="#E53935"/>

                <!-- 라벨 -->
                <rect x="192" y="18" width="108" height="23" rx="11.5" fill="#F59E0B"/>
                <text x="246" y="33.5" text-anchor="middle" fill="#0F172A" font-size="11.5" font-weight="900">띠가 아주 좁아짐!</text>
              </svg>
            </div>

            <div class="quiz-options">
              ${[
                { id: '1', text: '① 무조건 위로 급등하니 지금 당장 전액 매수한다' },
                { id: '2', text: '② 곧 크게 움직일 수 있으니, 위·아래 어느 쪽으로 터지는지 지켜본다' },
                { id: '3', text: '③ 앞으로 영원히 움직이지 않을 종목이니 쳐다보지 않는다' }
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
                  ? '<strong>정답이에요! 👏</strong> 띠가 홀쭉하게 좁아지면 조용히 힘을 모으는 구간이라 곧 크게 움직일 가능성이 높아요. 하지만 <strong>위·아래 어느 쪽으로 터질지는 모르니 방향이 나올 때까지 지켜보는 것</strong>이 안전해요.'
                  : '<strong>아쉬워요, 정답은 ②번이에요!</strong> 띠가 좁아진 뒤에는 위로 터질 수도, 아래로 터질 수도 있어요. 미리 찍기보다 <strong>거래량과 함께 방향이 터지는 순간</strong>을 지켜보세요.'}
              </div>
            ` : ''}
          </article>

          <!-- ==================== 문제 2 (아래 띠 타기 하락) ==================== -->
          <article class="quiz-card">
            <p class="quiz-q-text">
              <span class="accent-down">Q2.</span> 주가가 아래 띠를 뚫고 계속 내려가고 있습니다. 안전한 행동은?
            </p>

            <!-- 다크모드 CSS 변수 실시간 반응 SVG 2 -->
            <div class="quiz-svg-box">
              <svg viewBox="0 0 340 138" role="img" aria-label="볼린저 밴드가 아래로 크게 벌어지며 파란 봉이 아래 띠를 타고 계속 내려가는 차트">
                <line x1="12" y1="36" x2="328" y2="36" stroke="var(--border-main)" stroke-dasharray="3 4"/>
                <line x1="12" y1="74" x2="328" y2="74" stroke="var(--border-main)" stroke-dasharray="3 4"/>
                <line x1="12" y1="112" x2="328" y2="112" stroke="var(--border-main)" stroke-dasharray="3 4"/>

                <!-- 아래로 활짝 벌어지는 띠 -->
                <path d="M 16 32 Q 115 30, 175 30 Q 250 30, 322 44 L 322 118 Q 245 104, 175 78 Q 115 62, 16 62 Z" fill="#6B7280" fill-opacity="0.16"/>
                <path d="M 16 32 Q 115 30, 175 30 Q 250 30, 322 44" fill="none" stroke="#6B7280" stroke-width="2.1"/>
                <path d="M 16 62 Q 115 62, 175 78 Q 245 104, 322 118" fill="none" stroke="#1E88E5" stroke-width="2.5"/>
                <path d="M 16 47 Q 115 46, 175 54 Q 245 66, 322 81" fill="none" stroke="#10B981" stroke-width="2.5"/>

                <!-- 초반 잔잔한 캔들 -->
                <rect x="28" y="42" width="7" height="10" rx="1.2" fill="#E53935"/>
                <rect x="52" y="44" width="7" height="10" rx="1.2" fill="#1E88E5"/>
                <rect x="76" y="40" width="7" height="11" rx="1.2" fill="#E53935"/>
                <rect x="102" y="44" width="7" height="11" rx="1.2" fill="#1E88E5"/>
                <rect x="128" y="48" width="7" height="14" rx="1.2" fill="#1E88E5"/>

                <!-- 아래 띠를 뚫고 계속 미끄러지는 파란 봉들 -->
                <rect x="156" y="60" width="8" height="18" rx="1.4" fill="#1E88E5"/>
                <rect x="184" y="74" width="8" height="18" rx="1.4" fill="#1E88E5"/>
                <rect x="212" y="84" width="8" height="19" rx="1.4" fill="#1E88E5"/>
                <rect x="240" y="95" width="8" height="20" rx="1.4" fill="#1E88E5"/>
                <rect x="268" y="106" width="8" height="20" rx="1.4" fill="#1E88E5"/>
                <rect x="296" y="114" width="8" height="18" rx="1.4" fill="#1E88E5"/>

                <!-- 하락 방향 안내 배지 -->
                <rect x="164" y="14" width="146" height="24" rx="12" fill="#1E88E5"/>
                <text x="237" y="30" text-anchor="middle" fill="#FFFFFF" font-size="11.5" font-weight="800">아래 띠 타고 계속 하락 중 ↓</text>
              </svg>
            </div>

            <div class="quiz-options">
              ${[
                { id: '1', text: '① 아래 띠를 벗어났으니 무조건 바닥이다 — 바로 전액 매수한다' },
                { id: '2', text: '② 내려가는 힘이 셀 수 있으니, 띠 안으로 다시 돌아오는지 기다린다' },
                { id: '3', text: '③ 초록선(20일선)보다 아래에 있으니 오르고 있는 중이다' }
              ].map((opt) => {
                let cls = '';
                if (q2Ans === opt.id) cls = opt.id === '2' ? 'correct' : 'wrong';
                else if (q2Ans && opt.id === '2') cls = 'reveal-correct';
                return `<button type="button" data-quiz="q2" data-choice="${opt.id}" class="quiz-opt-btn ${cls}">${opt.text}</button>`;
              }).join('')}
            </div>

            ${q2Ans ? `
              <div class="quiz-feedback ${q2Ans === '2' ? 'tint-ok' : 'tint-up'}">
                ${q2Ans === '2'
                  ? '<strong>정확해요! 👏</strong> 띠가 아래로 활짝 열리며 파란 봉이 이어질 때는 내려가는 힘이 아주 강한 상태예요. 성급히 사지 말고 <strong>거래량이 늘며 빨간 봉이 띠 안으로 돌아오는지 기다리는 것</strong>이 안전해요.'
                  : '<strong>아쉬워요, 정답은 ②번이에요!</strong> 아래 띠를 뚫고 계속 내려갈 때는 "떨어지는 칼날" 구간일 수 있어요. <strong>띠 안으로 다시 돌아와 멈추는지 확인</strong>한 뒤 천천히 판단하세요.'}
              </div>
            ` : ''}
          </article>

          <!-- ==================== 볼린저 밴드 실전 체크 3가지 ==================== -->
          <section class="summary-card">
            <h3 class="summary-head">
              <span class="summary-check-icon">✓</span>
              <span>볼린저 밴드 실전 체크 3가지</span>
            </h3>
            <ol class="summary-list">
              <li>
                <span class="summary-num">1</span>
                <span><strong style="color:#FFFFFF;">띠 밖은 속도 경고:</strong> <strong style="color:#FCA5A5;">위 띠 밖</strong>은 너무 빨리 오름(단기 과열), <strong style="color:#93C5FD;">아래 띠 밖</strong>은 너무 빨리 내림(단기 과매도).</span>
              </li>
              <li>
                <span class="summary-num">2</span>
                <span><strong style="color:#FFFFFF;">좁아지면 방향 대기:</strong> 띠가 홀쭉하게 좁아지면 곧 크게 움직일 신호! 미리 찍지 말고 <strong style="color:#FCD34D;">터지는 방향</strong>을 확인하기.</span>
              </li>
              <li>
                <span class="summary-num">3</span>
                <span><strong style="color:#FFFFFF;">띠 타기 조심 &amp; 복귀 확인:</strong> 띠가 벌어지며 계속 달릴 땐 성급히 반대로 매매하지 말고, <strong style="color:#6EE7B7;">띠 안으로 돌아올 때</strong> 확인하기.</span>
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

    // 폴백 리사이즈 대응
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
