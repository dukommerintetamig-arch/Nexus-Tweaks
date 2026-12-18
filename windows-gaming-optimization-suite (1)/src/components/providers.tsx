"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { themeVars, BUILTIN_THEMES, type ThemeColors } from "@/lib/themes";

/* ───────── API helper ───────── */
export async function api<T = Record<string, unknown>>(url: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const opts: RequestInit = { ...init };
  if (init?.json !== undefined) { opts.method = opts.method ?? "POST"; opts.body = JSON.stringify(init.json); opts.headers = { "Content-Type": "application/json" }; }
  let res: Response;
  try { res = await fetch(url, opts); } catch { throw new Error("Cannot reach the Nexus server. Check that it is running."); }
  const text = await res.text();
  let data: unknown = {};
  try { data = text ? JSON.parse(text) : {}; } catch { throw new Error(`Unexpected server response (HTTP ${res.status}).`); }
  if (!res.ok) throw new Error((data as { error?: string }).error ?? `Request failed (HTTP ${res.status}).`);
  return data as T;
}

export function downloadText(filename: string, text: string, mime = "text/plain") {
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const a = document.createElement("a");
  a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/* ───────── Toasts ───────── */
type Toast = { id: number; kind: "success" | "error" | "info"; text: string };
const ToastCtx = createContext<(kind: Toast["kind"], text: string) => void>(() => {});
export const useToast = () => useContext(ToastCtx);

/* ───────── Confirm dialog ───────── */
type ConfirmOpts = { title: string; body: ReactNode; confirm?: string; danger?: boolean };
const ConfirmCtx = createContext<(o: ConfirmOpts) => Promise<boolean>>(async () => false);
export const useConfirm = () => useContext(ConfirmCtx);

/* ───────── Theme ───────── */
type ThemeState = { name: string; colors: ThemeColors };
const ThemeCtx = createContext<{ theme: ThemeState; setTheme: (t: ThemeState, persist?: boolean) => Promise<void>; apply: (c: ThemeColors) => void }>({
  theme: { name: "Midnight", colors: BUILTIN_THEMES.Midnight }, setTheme: async () => {}, apply: () => {},
});
export const useTheme = () => useContext(ThemeCtx);

function applyVars(c: ThemeColors) {
  const v = themeVars(c);
  const root = document.documentElement;
  for (const [k, val] of Object.entries(v)) root.style.setProperty(k, val);
  root.style.setProperty("--dim", String(Math.max(0, (100 - c.brightness) / 100)));
  root.style.setProperty("--lift", String(Math.max(0, (c.brightness - 100) / 100) * 0.5));
}

export function Providers({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [dlg, setDlg] = useState<(ConfirmOpts & { resolve: (v: boolean) => void }) | null>(null);
  const [theme, setThemeState] = useState<ThemeState>({ name: "Midnight", colors: BUILTIN_THEMES.Midnight });
  const idRef = useRef(1);

  const toast = useCallback((kind: Toast["kind"], text: string) => {
    const id = idRef.current++;
    setToasts((t) => [...t.slice(-3), { id, kind, text }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === "error" ? 8000 : 4500);
  }, []);
  const confirm = useCallback((o: ConfirmOpts) => new Promise<boolean>((resolve) => setDlg({ ...o, resolve })), []);

  useEffect(() => {
    try { const c = localStorage.getItem("nexus-theme"); if (c) { const t = JSON.parse(c) as ThemeState; applyVars(t.colors); setThemeState(t); } } catch {}
    api<{ active: ThemeState }>("/api/themes").then((r) => { applyVars(r.active.colors); setThemeState(r.active); localStorage.setItem("nexus-theme", JSON.stringify(r.active)); }).catch(() => {});
    const vis = () => document.documentElement.setAttribute("data-hidden", String(document.hidden));
    document.addEventListener("visibilitychange", vis); vis();
    return () => document.removeEventListener("visibilitychange", vis);
  }, []);

  const setTheme = useCallback(async (t: ThemeState, persist = true) => {
    applyVars(t.colors); setThemeState(t);
    if (persist) {
      localStorage.setItem("nexus-theme", JSON.stringify(t));
      await api("/api/themes", { method: "PUT", json: { name: t.name, colors: t.colors } });
    }
  }, []);
  const apply = useCallback((c: ThemeColors) => applyVars(c), []);
  const themeCtx = useMemo(() => ({ theme, setTheme, apply }), [theme, setTheme, apply]);

  return (
    <ThemeCtx.Provider value={themeCtx}>
      <ToastCtx.Provider value={toast}>
        <ConfirmCtx.Provider value={confirm}>
          {children}
          <div className="dim-layer" /><div className="lift-layer" />
          <div className="fixed bottom-5 right-5 z-[10000] flex w-[360px] max-w-[92vw] flex-col gap-2" aria-live="polite">
            {toasts.map((t) => (
              <div key={t.id} className="card pop px-4 py-3 text-[13px]" style={{ borderColor: t.kind === "error" ? "rgb(239 68 68 / .6)" : t.kind === "success" ? "rgb(34 197 94 / .5)" : undefined }}>
                <div className="flex items-start gap-2.5">
                  <span className="mt-0.5">{t.kind === "error" ? "⚠️" : t.kind === "success" ? "✅" : "ℹ️"}</span>
                  <span className="leading-snug">{t.text}</span>
                </div>
              </div>
            ))}
          </div>
          {dlg && (
            <div className="fixed inset-0 z-[10001] grid place-items-center bg-black/60 p-4 backdrop-blur-sm" onClick={() => { dlg.resolve(false); setDlg(null); }}>
              <div className="card pop w-full max-w-md p-6" style={{ background: "rgb(var(--rgb-sidebar) / .96)" }} onClick={(e) => e.stopPropagation()}>
                <h3 className="text-lg font-semibold">{dlg.title}</h3>
                <div className="muted mt-2 text-[13px] leading-relaxed">{dlg.body}</div>
                <div className="mt-5 flex justify-end gap-2">
                  <button className="btn" onClick={() => { dlg.resolve(false); setDlg(null); }}>Cancel</button>
                  <button className={`btn ${dlg.danger ? "btn-danger" : "btn-primary"}`} autoFocus onClick={() => { dlg.resolve(true); setDlg(null); }}>{dlg.confirm ?? "Confirm"}</button>
                </div>
              </div>
            </div>
          )}
        </ConfirmCtx.Provider>
      </ToastCtx.Provider>
    </ThemeCtx.Provider>
  );
}
