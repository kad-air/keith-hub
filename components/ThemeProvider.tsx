"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";

export type ThemeMode = "light" | "dark" | "auto";
export type TextSize = "default" | "large";

interface ThemeContextValue {
  mode: ThemeMode;
  setMode: (mode: ThemeMode) => void;
  textSize: TextSize;
  setTextSize: (size: TextSize) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  mode: "auto",
  setMode: () => {},
  textSize: "default",
  setTextSize: () => {},
});

export function useTheme() {
  return useContext(ThemeContext);
}

const STORAGE_KEY = "hub-theme";
const TEXT_SIZE_KEY = "hub-text-size";

function applyTheme(mode: ThemeMode) {
  document.documentElement.setAttribute("data-theme", mode);

  // Update the meta theme-color so the browser chrome matches
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    const resolved =
      mode === "auto"
        ? window.matchMedia("(prefers-color-scheme: light)").matches
          ? "#f6f3ee"
          : "#0c0a08"
        : mode === "light"
          ? "#f6f3ee"
          : "#0c0a08";
    meta.setAttribute("content", resolved);
  }
}

function applyTextSize(size: TextSize) {
  document.documentElement.setAttribute("data-text-size", size);
}

export default function ThemeProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [mode, setModeState] = useState<ThemeMode>("auto");
  const [textSize, setTextSizeState] = useState<TextSize>("default");

  // On mount, read saved preferences and apply
  useEffect(() => {
    const saved = localStorage.getItem(STORAGE_KEY) as ThemeMode | null;
    const initial = saved && ["light", "dark", "auto"].includes(saved) ? saved : "auto";
    setModeState(initial);
    applyTheme(initial);

    const savedSize = localStorage.getItem(TEXT_SIZE_KEY) as TextSize | null;
    const initialSize = savedSize === "large" ? "large" : "default";
    setTextSizeState(initialSize);
    applyTextSize(initialSize);
  }, []);

  // When auto and system preference changes, update the theme-color meta
  useEffect(() => {
    if (mode !== "auto") return;
    const mql = window.matchMedia("(prefers-color-scheme: light)");
    function onChange() {
      applyTheme("auto");
    }
    mql.addEventListener("change", onChange);
    return () => mql.removeEventListener("change", onChange);
  }, [mode]);

  const setMode = useCallback((next: ThemeMode) => {
    setModeState(next);
    localStorage.setItem(STORAGE_KEY, next);
    applyTheme(next);
  }, []);

  const setTextSize = useCallback((next: TextSize) => {
    setTextSizeState(next);
    localStorage.setItem(TEXT_SIZE_KEY, next);
    applyTextSize(next);
  }, []);

  return (
    <ThemeContext.Provider value={{ mode, setMode, textSize, setTextSize }}>
      {children}
    </ThemeContext.Provider>
  );
}
