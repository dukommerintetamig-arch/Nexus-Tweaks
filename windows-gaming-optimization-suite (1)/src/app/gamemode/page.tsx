"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { api, downloadText, useConfirm, useToast } from "@/components/providers";
import { Card, ImportReport, PageHeader, RunSteps, Toggle, fetchScript, timeAgo } from "@/components/ui";
import { GM_MODES, type GmAction, type GmMode } from "@/lib/games";
import { PAUSE_CATALOG, classifyProcess } from "@/lib/safety";

type ListRow = { id: number; name: string; kind: "white" | "black"; label: string; builtin: boolean };
type Runtime = { active?: boolean; autostart?: boolean; at?: string; failed?: string[]; paused?: number; lastAction?: string; restoreVerified?: boolean };
type Proc = { pid: number; name: string; ramMB: number; cpu: number };

export default function Gamemode() {
  const [config, setConfig] = useState<{ mode: GmMode; actions: string[] }>({ mode: "safe", actions: [] });
  const [runtime, setRuntime] = useState<Runtime>({});
  const [actions, setActions] = useState<GmAction[]>([]);
  const [lists, setLists] = useState<ListRow[]>([]);
  const [critical, setCritical] = useState<string[]>([]);
  const [procs, setProcs] = useState<Proc[]>([]);
  const [wl, setWl] = useState(""); const [bl, setBl] = useState("");
  const [showCrit, setShowCrit] = useState(false);
  const toast = useToast(); const confirm = useConfirm();

  const load = useCallback(async () => {
    try {
      const [g, l, inv] = await Promise.all([api<{ config: typeof config; runtime: Runtime; actions: GmAction[] }>("/api/gamemode"), api<{ lists: ListRow[]; critical: string[] }>("/api/lists"), api<Record<string, { data: Proc[] }>>("/api/inventory")]);
      setConfig(g.config); setRuntime(g.runtime); setActions(g.actions); setLists(l.lists); setCritical(l.critical); setProcs((inv.processes?.data as Proc[]) ?? []);
    } catch (e) { toast("error", (e as Error).message); }
  }, [toast]);
  useEffect(() => { load(); }, [load]);

  const white = useMemo(() => lists.filter((l) => l.kind === "white"), [lists]);
  const black = useMemo(() => lists.filter((l) => l.kind === "black"), [lists]);
  const effective = config.mode === "custom" ? config.actions : GM_MODES[config.mode].actions;

  async function saveMode(mode: GmMode, acts?: string[]) {
    try { const r = await api<{ message: string }>("/api/gamemode", { json: { mode, actions: acts ?? config.actions } }); setConfig({ mode, actions: acts ?? config.actions }); toast("success", r.message); }
    catch (e) { toast("error", (e as Error).message); }
  }
  async function addList(kind: "white" | "black", name: string) {
    try { await api("/api/lists", { json: { name, kind } }); toast("success", `${name} added to the ${kind}list.`); kind === "white" ? setWl("") : setBl(""); load(); }
    catch (e) { toast("error", (e as Error).message); }
  }
  async function remove(r: ListRow) {
    try { await api(`/api/lists?id=${r.id}`, { method: "DELETE" }); load(); } catch (e) { toast("error", (e as Error).message); }
  }
  async function getAgent(mode: "Activate" | "Restore" | "Install" | "Uninstall" | "Status", filename: string, elevated = false) {
    try {
      const r = await fetchScript({ kind: "agent" });
      let text = r.text.replace("$Mode = 'Status'", `$Mode = '${mode}'`);
      if (elevated) text = text.replace("[switch]$Elevated)", "[switch]$Elevated = $true)");
      downloadText(filename, text);
      toast("success", `${filename} downloaded. Right-click → Run with PowerShell (or run it from a PowerShell window). Its report is sent back to this console.`);
    } catch (e) { toast("error", (e as Error).message); }
  }
  async function restoreEverything() {
    const ok = await confirm({ title: "Restore everything?", confirm: "Download restore script", body: "Downloads a script that resumes every paused process, restarts stopped services, re-activates your previous power plan, restores notification/recording settings and the priority of the game. It only reports 'restored' after verifying each item." });
    if (ok) getAgent("Restore", "nexus-restore-everything.ps1");
  }
  async function activate() {
    const ok = await confirm({ title: `Activate ${GM_MODES[config.mode].label}?`, confirm: "Download activate script", body: <div>The script will perform: <ul className="mt-2 list-disc pl-5">{effective.map((id) => <li key={id}>{actions.find((a) => a.id === id)?.label}</li>)}</ul><p className="mt-2">Whitelisted and critical processes are never touched. Nothing is killed; processes are paused and resumed.</p></div> });
    if (ok) getAgent("Activate", "nexus-gamemode-activate.ps1", false);
  }

  const candidates = procs.map((p) => ({ ...p, c: classifyProcess(p.name, white.map((x) => x.name), black.map((x) => x.name)) })).filter((p) => p.c.cls === "recommend-pause" || p.c.cls === "blacklisted");

  return (
    <div>
      <PageHeader title="Gamemode" sub="Prepare Windows for gaming without disturbing your normal apps. Gamemode pauses (never kills) optional background apps, can raise the game's priority, and reverts every change afterwards - and tells you if anything could not be verified as restored.">
        <ImportReport onDone={load} label="Import agent report" />
      </PageHeader>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="p-5 lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2.5"><span className={`h-2.5 w-2.5 rounded-full ${runtime.active ? "pulse" : ""}`} style={{ background: runtime.active ? "#4ade80" : "var(--c-muted)" }} /><span className="text-[18px] font-semibold">{runtime.active ? "Gamemode is ACTIVE" : "Gamemode is inactive"}</span></div>
              <div className="muted mt-1 text-[12px]">{runtime.at ? `Last agent report: ${runtime.lastAction} · ${timeAgo(runtime.at)}` : "No agent report received yet."}{runtime.active && runtime.paused ? ` · ${runtime.paused} process(es) paused` : ""}</div>
              {runtime.failed && runtime.failed.length > 0 && <div className="mt-1 text-[12px]" style={{ color: "#fca5a5" }}>Restore incomplete: {runtime.failed.join(", ")}. Run Restore again.</div>}
            </div>
            <div className="flex gap-2">
              <button className="btn btn-primary" onClick={activate}>⚡ Activate</button>
              <button className="btn btn-danger" onClick={restoreEverything}>↺ Restore everything</button>
            </div>
          </div>
          <hr className="hr my-5" />
          <div className="grid gap-3 md:grid-cols-3">
            {(Object.keys(GM_MODES) as GmMode[]).map((m) => (
              <button key={m} onClick={() => saveMode(m, m === "custom" && !config.actions.length ? [...GM_MODES.safe.actions] : undefined)} className="card card-hover p-4 text-left" style={config.mode === m ? { borderColor: "var(--c-primary)", boxShadow: "0 0 0 1px var(--c-primary), 0 12px 34px -16px var(--c-primary)" } : undefined}>
                <div className="flex items-center justify-between"><b className="text-[14px]">{GM_MODES[m].label}</b>{config.mode === m && <span className="badge badge-info">Selected</span>}</div>
                <p className="muted mt-1.5 text-[12px] leading-relaxed">{GM_MODES[m].desc}</p>
              </button>
            ))}
          </div>
          <div className="mt-5 space-y-2.5">
            {actions.map((a) => {
              const on = effective.includes(a.id);
              const editable = config.mode === "custom";
              return (
                <div key={a.id} className="flex items-start gap-3 rounded-xl p-3" style={{ background: "rgb(0 0 0 / .2)" }}>
                  <Toggle on={on} disabled={!editable} label={a.label} onChange={(v) => saveMode("custom", v ? [...config.actions, a.id] : config.actions.filter((x) => x !== a.id))} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-[13px] font-semibold">{a.label}<span className={`badge ${a.tier === "safe" ? "badge-low" : "badge-med"}`}>{a.tier === "safe" ? "Safe" : "Competitive"}</span>{a.admin && <span className="badge badge-mute">🛡 Admin</span>}</div>
                    <p className="muted mt-0.5 text-[12px] leading-relaxed">{a.desc}</p>
                  </div>
                </div>
              );
            })}
            {config.mode !== "custom" && <p className="muted text-[12px]">Choose Custom Mode to toggle individual actions.</p>}
          </div>
        </Card>

        <div className="space-y-4">
          <Card className="p-5">
            <div className="text-[15px] font-semibold">Run on your PC</div>
            <p className="muted mt-1 mb-3 text-[12px]">Scripts are generated with your current mode and lists. The tray agent watches for your games and does this automatically.</p>
            <div className="grid gap-2">
              <button className="btn" onClick={() => getAgent("Install", "nexus-agent-install.ps1")}>⤓ Install tray agent + autostart</button>
              <button className="btn" onClick={() => getAgent("Install", "nexus-agent-install-elevated.ps1", true)}>⤓ Install (elevated: services support)</button>
              <button className="btn" onClick={() => getAgent("Uninstall", "nexus-agent-uninstall.ps1")}>⤓ Uninstall agent</button>
              <button className="btn" onClick={() => getAgent("Status", "nexus-agent.ps1")}>⤓ Full agent (all modes)</button>
            </div>
            <div className="mt-3 flex items-center justify-between text-[12px]"><span className="muted">Autostart task</span><span className={`badge ${runtime.autostart ? "badge-low" : "badge-mute"}`}>{runtime.autostart ? "Installed" : "Not installed"}</span></div>
            <hr className="hr my-4" />
            <RunSteps steps={["Download a script above.", "Right-click → Run with PowerShell (the elevated installer: Run as administrator).", "The tray icon offers: Activate now · Restore everything · Open console · Exit (restores first).", "The agent checks for your supported game executables every 5 seconds with a single lightweight call - no hooks, no drivers."]} />
          </Card>
          <Card className="p-5">
            <div className="text-[15px] font-semibold">Hard safety rules</div>
            <ul className="muted mt-2 list-disc space-y-1 pl-5 text-[12px] leading-relaxed">
              <li>Critical Windows processes are refused ({critical.length} protected names).</li>
              <li>Whitelisted apps are never paused. Whitelist always beats blacklist.</li>
              <li>Processes are never chosen by CPU usage alone.</li>
              <li>Defender, Firewall, Windows Security, VBS/HVCI and Windows Update are never touched.</li>
              <li>No process is killed: only suspended and resumed.</li>
            </ul>
            <button className="btn btn-sm mt-3" onClick={() => setShowCrit(!showCrit)}>{showCrit ? "Hide" : "Show"} protected processes</button>
            {showCrit && <div className="code mt-2 max-h-40 overflow-auto break-words text-[11px] leading-relaxed">{critical.join(", ")}</div>}
          </Card>
        </div>
      </div>

      <div className="mt-5 grid gap-4 lg:grid-cols-2">
        <Card className="p-5">
          <div className="mb-3 flex items-center justify-between"><div className="text-[15px] font-semibold">Whitelist · never closed or suspended</div><span className="badge badge-low">{white.length}</span></div>
          <form className="mb-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); wl.trim() && addList("white", wl); }}><input className="input" placeholder="e.g. obs64.exe" value={wl} onChange={(e) => setWl(e.target.value)} /><button className="btn btn-primary">Add</button></form>
          <div className="max-h-[340px] space-y-1 overflow-auto pr-1">
            {white.map((w) => (
              <div key={w.id} className="flex items-center justify-between rounded-lg px-2.5 py-1.5 text-[12.5px] hover:bg-white/5">
                <span><span className="code">{w.name}</span> {w.label && <span className="muted">· {w.label}</span>}</span>
                {w.builtin ? <span className="badge badge-mute">🔒 default</span> : <button className="btn btn-sm" onClick={() => remove(w)}>Remove</button>}
              </div>
            ))}
          </div>
        </Card>
        <Card className="p-5">
          <div className="mb-3 flex items-center justify-between"><div className="text-[15px] font-semibold">Blacklist · eligible to pause in Competitive</div><span className="badge badge-mute">{black.length}</span></div>
          <form className="mb-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); bl.trim() && addList("black", bl); }}><input className="input" placeholder="e.g. cloudsync.exe" value={bl} onChange={(e) => setBl(e.target.value)} /><button className="btn btn-primary">Add</button></form>
          <div className="space-y-1">
            {black.length === 0 && <p className="muted text-[12px]">Empty. Protected Windows processes and whitelisted apps cannot be added.</p>}
            {black.map((w) => <div key={w.id} className="flex items-center justify-between rounded-lg px-2.5 py-1.5 text-[12.5px] hover:bg-white/5"><span className="code">{w.name}</span><button className="btn btn-sm" onClick={() => remove(w)}>Remove</button></div>)}
          </div>
        </Card>
      </div>

      <Card className="mt-5 p-5">
        <div className="mb-1 text-[15px] font-semibold">What Gamemode would pause on your PC</div>
        <p className="muted mb-3 text-[12px]">{procs.length ? "Based on your last process snapshot." : "Import a snapshot from the Dashboard to see the exact list for your PC."} Catalog of known optional apps ({PAUSE_CATALOG.length}); only those actually running and not whitelisted are paused.</p>
        {procs.length > 0 && (
          candidates.length ? <div className="grid gap-1.5 md:grid-cols-2">{candidates.map((p) => <div key={p.pid} className="flex justify-between rounded-lg px-3 py-2 text-[12.5px]" style={{ background: "rgb(0 0 0 / .2)" }}><span><b>{p.name}</b> <span className="muted">PID {p.pid}</span></span><span className="muted">{p.ramMB} MB · {p.c.cls === "blacklisted" ? "blacklist" : "catalog"}</span></div>)}</div>
            : <p className="text-[13px]">Nothing from the catalog is currently running. Gamemode would not pause anything.</p>
        )}
        <details className="mt-3"><summary className="muted cursor-pointer text-[12px]">Show full catalog</summary>
          <div className="mt-2 grid gap-1 md:grid-cols-2">{PAUSE_CATALOG.map((c) => <div key={c.name} className="text-[12px]"><span className="code">{c.name}</span> <span className="muted">- {c.label}</span></div>)}</div>
        </details>
      </Card>
    </div>
  );
}
