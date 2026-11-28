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
import type { DataSource, StockSearchItem, WatchlistItem } from "@/types";
import { api, ApiError } from "@/lib/client/api";
import { sha256Hex } from "@/lib/client/sha256";
import { STORAGE_KEYS, readStorage, writeStorage } from "@/lib/client/storage";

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
  pendingCodes: ReadonlySet<string>;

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
        { ...stock, sort_order: prev.length, created_at: new Date().toISOString() },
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
    pendingCodes,
    selected,
    selectionSeq,
    selectStock,
    toast,
    showToast,
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
