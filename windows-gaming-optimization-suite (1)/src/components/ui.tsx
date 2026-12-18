"use client";

import { useState, type ReactNode } from "react";
import { api, downloadText, useToast } from "./providers";

export function PageHeader({ title, sub, children }: { title: string; sub?: string; children?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-[26px] font-semibold tracking-tight">{title}</h1>
        {sub && <p className="muted mt-1 max-w-3xl text-[13px] leading-relaxed">{sub}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </div>
  );
}

export function Card({ children, className = "", hover = false }: { children: ReactNode; className?: string; hover?: boolean }) {
  return <div className={`card ${hover ? "card-hover" : ""} ${className}`}>{children}</div>;
}

export function Toggle({ on, onChange, disabled, label }: { on: boolean; onChange: (v: boolean) => void; disabled?: boolean; label?: string }) {
  return <button type="button" role="switch" aria-checked={on} aria-label={label} className="toggle" data-on={on} disabled={disabled} onClick={() => onChange(!on)} />;
}

export function Slider({ label, value, min, max, step = 1, onChange, unit = "", disabled }: { label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void; unit?: string; disabled?: boolean }) {
  return (
    <label className={`block ${disabled ? "opacity-50" : ""}`}>
      <div className="mb-1.5 flex justify-between text-[12px]"><span className="muted">{label}</span><span className="code">{value}{unit}</span></div>
      <input type="range" min={min} max={max} step={step} value={value} disabled={disabled} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}

export function RiskBadge({ risk }: { risk: string }) {
  return <span className={`badge ${risk === "Low" ? "badge-low" : risk === "Medium" ? "badge-med" : "badge-high"}`}>{risk} risk</span>;
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="card px-6 py-10 text-center">
      <div className="text-[15px] font-semibold">{title}</div>
      <div className="muted mx-auto mt-1.5 max-w-lg text-[13px] leading-relaxed">{children}</div>
    </div>
  );
}

export function Stat({ label, value, sub, pct, color = "var(--c-g1)" }: { label: string; value: ReactNode; sub?: ReactNode; pct?: number | null; color?: string }) {
  return (
    <div className="card card-hover p-4">
      <div className="muted text-[11px] font-semibold uppercase tracking-wider">{label}</div>
      <div className="mt-1.5 text-[26px] font-semibold leading-none tracking-tight">{value}</div>
      {sub && <div className="muted mt-1.5 truncate text-[12px]">{sub}</div>}
      {pct != null && <div className="progress mt-3"><i style={{ width: `${Math.max(0, Math.min(100, pct))}%`, background: color }} /></div>}
    </div>
  );
}

/** Opens a dialog to paste a report produced by a Nexus script, then imports it. */
export function ImportReport({ endpoint = "/api/reports", onDone, label = "Import report" }: { endpoint?: string; onDone?: () => void; label?: string }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  async function submit() {
    setBusy(true);
    try {
      const r = await api<{ message?: string }>(endpoint, { method: "POST", body: text, headers: { "Content-Type": "application/json" } });
      toast("success", r.message ?? "Imported."); setText(""); setOpen(false); onDone?.();
    } catch (e) { toast("error", (e as Error).message); } finally { setBusy(false); }
  }
  return (
    <>
      <button className="btn" onClick={() => setOpen(true)}>⤓ {label}</button>
      {open && (
        <div className="fixed inset-0 z-[10001] grid place-items-center bg-black/60 p-4 backdrop-blur-sm" onClick={() => setOpen(false)}>
          <div className="card pop w-full max-w-2xl p-6" style={{ background: "rgb(var(--rgb-sidebar) / .97)" }} onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-semibold">{label}</h3>
            <p className="muted mt-1 text-[13px]">Scripts send their report automatically when they can reach this console. If they could not, the JSON is on your clipboard (and saved in <span className="kbd">%ProgramData%\NexusOptimizer</span>) - paste it here.</p>
            <textarea className="input mt-3 h-56" value={text} onChange={(e) => setText(e.target.value)} placeholder='{"agent":"tweaks", ...}' spellCheck={false} />
            <div className="mt-4 flex justify-end gap-2">
              <button className="btn" onClick={() => setOpen(false)}>Close</button>
              <button className="btn btn-primary" disabled={busy || !text.trim()} onClick={submit}>{busy ? "Importing…" : "Import"}</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export async function fetchScript(body: Record<string, unknown>): Promise<{ filename: string; text: string; count?: number }> {
  return api("/api/scripts", { json: body });
}
export async function downloadScript(body: Record<string, unknown>) {
  const r = await fetchScript(body);
  downloadText(r.filename, r.text);
  return r;
}

export function timeAgo(d: string | Date | null | undefined) {
  if (!d) return "never";
  const s = Math.max(0, (Date.now() - new Date(d).getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86400)} d ago`;
}
export const fmtDur = (sec: number) => { const d = Math.floor(sec / 86400), h = Math.floor((sec % 86400) / 3600), m = Math.floor((sec % 3600) / 60); return `${d ? d + "d " : ""}${h}h ${m}m`; };

export function RunSteps({ steps }: { steps: string[] }) {
  return (
    <ol className="muted list-decimal space-y-1 pl-5 text-[12.5px] leading-relaxed">
      {steps.map((s, i) => <li key={i}>{s}</li>)}
    </ol>
  );
}
