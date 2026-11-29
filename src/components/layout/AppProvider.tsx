"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { DataSource, StockSearchItem, WatchlistItem, WatchlistPatchBody } from "@/types";
import { api, ApiError } from "@/lib/client/api";
import { sha256Hex } from "@/lib/client/sha256";
import { STORAGE_KEYS, readStorage, writeStorage } from "@/lib/client/storage";
import { type MarketStatus, kstMarketStatus } from "@/lib/briefing/kst";

/** [Phase 6] 자동 갱신 주기 (장중 + 화면이 보일 때만) */
export const AUTO_REFRESH_MS = 2 * 60_000;
/** 장 상태(장중/장 시작 전/마감)를 다시 확인하는 주기 */
const MARKET_STATUS_CHECK_MS = 30_000;

/**
 * 개발 서버(npm run dev)에서만 쓰는 시험용 주소 옵션 — 주말·밤에도 자동 갱신을 확인할 수 있게.
 *   ?market=open|pre|closed  장 상태를 강제로 지정
 *   &auto=10                 자동 갱신 주기를 초 단위로 (최소 5초)
 * 배포(production) 빌드에서는 무시합니다.
 */
function devOverride(): { status: MarketStatus | null; intervalMs: number | null } {
  if (process.env.NODE_ENV === "production" || typeof window === "undefined") return { status: null, intervalMs: null };
  const q = new URLSearchParams(window.location.search);
  const m = q.get("market");
  const status: MarketStatus | null =
    m === "open" ? "MARKET_OPEN" : m === "pre" ? "PRE_MARKET" : m === "closed" ? "MARKET_CLOSED" : null;
  const sec = Number(q.get("auto"));
  return { status, intervalMs: Number.isFinite(sec) && sec >= 5 ? sec * 1000 : null };
}

function currentMarketStatus(): MarketStatus {
  return devOverride().status ?? kstMarketStatus();
}

export type WatchNotes = Pick<WatchlistPatchBody, "target_price" | "stop_price" | "memo">;

/** PIN 해시에 섞는 고정 접두어 (4자리 PIN 을 그대로 해시하는 것보다 레인보우 테이블 재사용을 어렵게) */
const PIN_SALT = "stock-helper:v1:";

export const PIN_RE = /^\d{4}$/;

interface Toast {
  id: number;
  text: string;
  tone: "info" | "error";
}

interface AppState {
  hydrated: boolean;
  pinHash: string | null;
  setPin: (pin: string) => Promise<void>;
  pinModalOpen: boolean;
  openPinModal: () => void;
  closePinModal: () => void;

  largeText: boolean;
  toggleLargeText: () => void;
  dark: boolean;
  toggleDark: () => void;

  watchlist: WatchlistItem[];
  watchlistMax: number;
  watchlistLoading: boolean;
  watchlistError: string | null;
  dataSource: DataSource | null;
  lastUpdated: Date | null;
  refreshWatchlist: () => Promise<void>;
  isInWatchlist: (code: string) => boolean;
  addToWatchlist: (stock: StockSearchItem) => Promise<boolean>;
  removeFromWatchlist: (code: string) => Promise<boolean>;
  /** [Phase 6] 관심종목 한 개 찾기 (없으면 null) */
  getWatchItem: (code: string) => WatchlistItem | null;
  /** [Phase 6] 목표가·손절가·메모 저장 */
  saveWatchNotes: (code: string, notes: WatchNotes) => Promise<boolean>;
  /** [Phase 6] 바로 위/아래 종목과 순서 맞바꾸기 */
  moveInWatchlist: (code: string, direction: "up" | "down") => Promise<boolean>;
  /** [Phase 6] 끌어다 놓기로 정한 전체 순서 저장 */
  reorderWatchlist: (order: string[]) => Promise<boolean>;
  pendingCodes: ReadonlySet<string>;

  /** [Phase 6] KST 기준 장 상태 (30초마다 다시 계산) */
  marketStatus: MarketStatus;
  autoRefresh: boolean;
  toggleAutoRefresh: () => void;
  /** 자동 갱신 때마다 1씩 증가 → 히트맵·관심종목 시세가 이 값을 보고 조용히 다시 받음 */
  autoRefreshTick: number;

  selected: StockSearchItem | null;
  /** 종목을 고를 때마다 1씩 증가 (같은 종목을 다시 눌러도 서랍을 다시 열기 위함) */
  selectionSeq: number;
  selectStock: (stock: StockSearchItem | null) => void;

  toast: Toast | null;
  showToast: (text: string, tone?: Toast["tone"]) => void;
}

const Ctx = createContext<AppState | null>(null);

export function useApp(): AppState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useApp must be used inside <AppProvider>");
  return v;
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [hydrated, setHydrated] = useState(false);
  const [pinHash, setPinHash] = useState<string | null>(null);
  const [pinModalOpen, setPinModalOpen] = useState(false);
  const [largeText, setLargeText] = useState(false);
  const [dark, setDark] = useState(false);

  const [watchlist, setWatchlist] = useState<WatchlistItem[]>([]);
  const [watchlistMax, setWatchlistMax] = useState(15);
  const [watchlistLoading, setWatchlistLoading] = useState(false);
  const [watchlistError, setWatchlistError] = useState<string | null>(null);
  const [dataSource, setDataSource] = useState<DataSource | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [pendingCodes, setPendingCodes] = useState<ReadonlySet<string>>(new Set());
  const [marketStatus, setMarketStatus] = useState<MarketStatus>("MARKET_CLOSED");
  const [autoRefresh, setAutoRefresh] = useState(false);
  const [autoRefreshTick, setAutoRefreshTick] = useState(0);

  const [selected, setSelected] = useState<StockSearchItem | null>(null);
  const [selectionSeq, setSelectionSeq] = useState(0);
  const selectStock = useCallback((stock: StockSearchItem | null) => {
    setSelected(stock);
    if (stock) setSelectionSeq((n) => n + 1);
  }, []);
  const [toast, setToast] = useState<Toast | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ── 최초 로드: localStorage 복원 ──
  useEffect(() => {
    const storedHash = readStorage(STORAGE_KEYS.pinHash);
    const validHash = storedHash && /^[a-f0-9]{64}$/.test(storedHash) ? storedHash : null;
    setPinHash(validHash);
    setPinModalOpen(!validHash);
    setLargeText(document.documentElement.classList.contains("large-text"));
    setDark(document.documentElement.classList.contains("dark"));
    setAutoRefresh(readStorage(STORAGE_KEYS.autoRefresh) === "1");
    setHydrated(true);
  }, []);

  const showToast = useCallback((text: string, tone: Toast["tone"] = "info") => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast({ id: Date.now(), text, tone });
    toastTimer.current = setTimeout(() => setToast(null), 3500);
  }, []);

  // ── 표시 설정 ──
  const toggleLargeText = useCallback(() => {
    setLargeText((prev) => {
      const next = !prev;
      document.documentElement.classList.toggle("large-text", next);
      writeStorage(STORAGE_KEYS.largeText, next ? "1" : "0");
      return next;
    });
  }, []);

  const toggleDark = useCallback(() => {
    setDark((prev) => {
      const next = !prev;
      document.documentElement.classList.toggle("dark", next);
      writeStorage(STORAGE_KEYS.theme, next ? "dark" : "light");
      return next;
    });
  }, []);

  // ── [Phase 6] 장 상태 + 선택형 자동 갱신 ──
  useEffect(() => {
    const check = () => setMarketStatus(currentMarketStatus());
    check();
    const t = setInterval(check, MARKET_STATUS_CHECK_MS);
    document.addEventListener("visibilitychange", check);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", check);
    };
  }, []);

  const toggleAutoRefresh = useCallback(() => {
    setAutoRefresh((prev) => {
      const next = !prev;
      writeStorage(STORAGE_KEYS.autoRefresh, next ? "1" : "0");
      return next;
    });
  }, []);

  // 켜져 있고 장중일 때만 타이머를 돌림 (장 마감이 되면 marketStatus 가 바뀌어 자동으로 멈춤)
  useEffect(() => {
    if (!autoRefresh || marketStatus !== "MARKET_OPEN") return;
    let last = Date.now();
    const tick = () => {
      // 화면이 안 보이는(다른 탭·최소화) 동안은 요청하지 않음
      if (document.visibilityState !== "visible") return;
      if (currentMarketStatus() !== "MARKET_OPEN") return;
      last = Date.now();
      setAutoRefreshTick((n) => n + 1);
    };
    const intervalMs = devOverride().intervalMs ?? AUTO_REFRESH_MS;
    const t = setInterval(tick, intervalMs);
    // 다른 탭에 있다가 돌아왔을 때 2분이 넘게 지났으면 바로 한 번 갱신
    const onVisible = () => {
      if (document.visibilityState === "visible" && Date.now() - last >= intervalMs) tick();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [autoRefresh, marketStatus]);

  // ── PIN ──
  const setPin = useCallback(async (pin: string) => {
    if (!PIN_RE.test(pin)) throw new Error("PIN은 숫자 4자리여야 합니다.");
    const hash = await sha256Hex(PIN_SALT + pin);
    writeStorage(STORAGE_KEYS.pinHash, hash);
    setPinHash(hash);
    setPinModalOpen(false);
  }, []);

  // ── 관심종목 ──
  const refreshWatchlist = useCallback(async () => {
    if (!pinHash) return;
    setWatchlistLoading(true);
    setWatchlistError(null);
    try {
      const res = await api.getWatchlist(pinHash);
      setWatchlist(res.items);
      setWatchlistMax(res.max);
      setDataSource(res.source);
      setLastUpdated(new Date());
    } catch (e) {
      setWatchlistError(e instanceof Error ? e.message : "관심종목을 불러오지 못했습니다.");
      if (e instanceof ApiError && e.code === "INVALID_PIN_HASH") setPinModalOpen(true);
    } finally {
      setWatchlistLoading(false);
    }
  }, [pinHash]);

  useEffect(() => {
    setWatchlist([]);
    void refreshWatchlist();
  }, [refreshWatchlist]);

  const watchCodes = useMemo(() => new Set(watchlist.map((w) => w.stock_code)), [watchlist]);
  const isInWatchlist = useCallback((code: string) => watchCodes.has(code), [watchCodes]);

  const markPending = (code: string, on: boolean) =>
    setPendingCodes((prev) => {
      const next = new Set(prev);
      if (on) next.add(code);
      else next.delete(code);
      return next;
    });

  const addToWatchlist = useCallback(
    async (stock: StockSearchItem) => {
      if (!pinHash) {
        setPinModalOpen(true);
        return false;
      }
      if (watchCodes.has(stock.stock_code)) return true;
      if (watchlist.length >= watchlistMax) {
        showToast(`관심종목은 최대 ${watchlistMax}개까지입니다. 하나를 지운 뒤 추가해 주세요.`, "error");
        return false;
      }
      const prev = watchlist;
      // 낙관적 반영 → 서버 응답으로 확정
      setWatchlist([
        ...prev,
        {
          ...stock,
          sort_order: prev.length,
          created_at: new Date().toISOString(),
          target_price: null,
          stop_price: null,
          memo: null,
        },
      ]);
      markPending(stock.stock_code, true);
      try {
        const res = await api.addWatchlist(pinHash, stock.stock_code);
        setWatchlist(res.items);
        setDataSource(res.source);
        setLastUpdated(new Date());
        showToast(`⭐ ${stock.stock_name}을(를) 관심종목에 담았습니다.`);
        return true;
      } catch (e) {
        if (e instanceof ApiError && e.code === "DUPLICATE") {
          await refreshWatchlist();
          return true;
        }
        setWatchlist(prev);
        showToast(e instanceof Error ? e.message : "추가하지 못했습니다.", "error");
        return false;
      } finally {
        markPending(stock.stock_code, false);
      }
    },
    [pinHash, watchCodes, watchlist, watchlistMax, showToast, refreshWatchlist],
  );

  const removeFromWatchlist = useCallback(
    async (code: string) => {
      if (!pinHash) return false;
      const prev = watchlist;
      const target = prev.find((w) => w.stock_code === code);
      setWatchlist(prev.filter((w) => w.stock_code !== code));
      markPending(code, true);
      try {
        const res = await api.removeWatchlist(pinHash, code);
        setWatchlist(res.items);
        setDataSource(res.source);
        setLastUpdated(new Date());
        if (target) showToast(`${target.stock_name}을(를) 관심종목에서 뺐습니다.`);
        return true;
      } catch (e) {
        setWatchlist(prev);
        showToast(e instanceof Error ? e.message : "삭제하지 못했습니다.", "error");
        return false;
      } finally {
        markPending(code, false);
      }
    },
    [pinHash, watchlist, showToast],
  );

  const getWatchItem = useCallback(
    (code: string) => watchlist.find((w) => w.stock_code === code) ?? null,
    [watchlist],
  );

  const saveWatchNotes = useCallback(
    async (code: string, notes: WatchNotes) => {
      if (!pinHash) {
        setPinModalOpen(true);
        return false;
      }
      markPending(code, true);
      try {
        const res = await api.patchWatchlist(pinHash, { stock_code: code, ...notes });
        setWatchlist(res.items);
        setDataSource(res.source);
        showToast("기준선과 메모를 저장했어요.");
        return true;
      } catch (e) {
        showToast(e instanceof Error ? e.message : "저장하지 못했어요.", "error");
        return false;
      } finally {
        markPending(code, false);
      }
    },
    [pinHash, showToast],
  );

  const moveInWatchlist = useCallback(
    async (code: string, direction: "up" | "down") => {
      if (!pinHash) return false;
      const prev = watchlist;
      const i = prev.findIndex((w) => w.stock_code === code);
      const j = direction === "up" ? i - 1 : i + 1;
      if (i < 0 || j < 0 || j >= prev.length) return false;
      // 낙관적 반영: 바로 자리를 바꿔 보여주고 서버 응답으로 확정
      const next = [...prev];
      [next[i], next[j]] = [next[j], next[i]];
      setWatchlist(next.map((w, k) => ({ ...w, sort_order: k })));
      try {
        const res = await api.patchWatchlist(pinHash, { stock_code: code, direction });
        setWatchlist(res.items);
        setDataSource(res.source);
        return true;
      } catch (e) {
        setWatchlist(prev);
        showToast(e instanceof Error ? e.message : "순서를 바꾸지 못했어요.", "error");
        return false;
      }
    },
    [pinHash, watchlist, showToast],
  );

  const reorderWatchlist = useCallback(
    async (order: string[]) => {
      if (!pinHash) return false;
      const prev = watchlist;
      const byCode = new Map(prev.map((w) => [w.stock_code, w]));
      const next = order.flatMap((c, k) => {
        const w = byCode.get(c);
        return w ? [{ ...w, sort_order: k }] : [];
      });
      if (next.length !== prev.length || next.every((w, k) => w.stock_code === prev[k].stock_code)) return false;
      setWatchlist(next); // 놓는 즉시 보여주고 서버 응답으로 확정
      try {
        const res = await api.patchWatchlist(pinHash, { order });
        setWatchlist(res.items);
        setDataSource(res.source);
        return true;
      } catch (e) {
        setWatchlist(prev);
        showToast(e instanceof Error ? e.message : "순서를 바꾸지 못했어요.", "error");
        return false;
      }
    },
    [pinHash, watchlist, showToast],
  );

  const value: AppState = {
    hydrated,
    pinHash,
    setPin,
    pinModalOpen,
    openPinModal: useCallback(() => setPinModalOpen(true), []),
    closePinModal: useCallback(() => setPinModalOpen(false), []),
    largeText,
    toggleLargeText,
    dark,
    toggleDark,
    watchlist,
    watchlistMax,
    watchlistLoading,
    watchlistError,
    dataSource,
    lastUpdated,
    refreshWatchlist,
    isInWatchlist,
    addToWatchlist,
    removeFromWatchlist,
    getWatchItem,
    saveWatchNotes,
    moveInWatchlist,
    reorderWatchlist,
    pendingCodes,
    marketStatus,
    autoRefresh,
    toggleAutoRefresh,
    autoRefreshTick,
    selected,
    selectionSeq,
    selectStock,
    toast,
    showToast,
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
