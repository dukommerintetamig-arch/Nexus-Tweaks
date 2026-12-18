"use client";

import { useCallback, useEffect, useState } from "react";
import { api, useToast } from "@/components/providers";
import { Card, ImportReport, PageHeader, downloadScript, fmtDur, timeAgo } from "@/components/ui";
import { APP_VERSION } from "@/lib/version";

type Sys = { host: string; os: string; build: string; arch: string; bios: string; board: string; uptimeSec: number; cpu: { name: string; cores: number; threads: number; maxClockMHz: number }; ram: { totalMB: number }; gpus: { name: string; driver: string; driverDate: string; vramMB: number; width: number; height: number; refresh: number }[] };
type Upd = { current: string; latest: string; newer: boolean; notes: string; downloadUrl: string };

const DEBLOAT = [
  { app: "Microsoft.549981C3F5F10", label: "Cortana (legacy app)", note: "Voice assistant app, deprecated." },
  { app: "Microsoft.BingNews", label: "Microsoft News", note: "News feed app; refreshes content in the background." },
  { app: "Microsoft.BingWeather", label: "Weather", note: "Only if you use another weather source." },
  { app: "Microsoft.GetHelp", label: "Get Help", note: "Support app you can open from the web." },
  { app: "Microsoft.Getstarted", label: "Tips", note: "Promotional tips." },
  { app: "Microsoft.MicrosoftSolitaireCollection", label: "Solitaire Collection", note: "Ad-supported games bundle." },
  { app: "Microsoft.WindowsFeedbackHub", label: "Feedback Hub", note: "Only needed for Insider feedback." },
  { app: "Microsoft.ZuneVideo", label: "Movies & TV", note: "Legacy media player." },
  { app: "Microsoft.MicrosoftOfficeHub", label: "Microsoft 365 hub", note: "Ad launcher for Office." },
  { app: "Clipchamp.Clipchamp", label: "Clipchamp", note: "Video editor." },
  { app: "MicrosoftTeams", label: "Teams (consumer)", note: "Chat app pre-installed on Windows 11." },
  { app: "Microsoft.YourPhone", label: "Phone Link", note: "Skip if you use it." },
];
const KEEP = "Do NOT remove: Microsoft Store, Xbox Identity Provider, Xbox app / Gaming Services (many games require them), Windows Security, .NET / VC++ runtimes, NVIDIA / AMD / Intel driver components.";

export default function System() {
  const [sys, setSys] = useState<Sys | null>(null); const [at, setAt] = useState<string | null>(null);
  const [url, setUrl] = useState(""); const [upd, setUpd] = useState<Upd | null>(null); const [checking, setChecking] = useState(false);
  const toast = useToast();
  const load = useCallback(async () => {
    try { const [i, u] = await Promise.all([api<Record<string, { data: Sys; capturedAt: string }>>("/api/inventory"), api<{ url: string }>("/api/update")]); setSys(i.system?.data ?? null); setAt(i.system?.capturedAt ?? null); setUrl(u.url); }
    catch (e) { toast("error", (e as Error).message); }
  }, [toast]);
  useEffect(() => { load(); }, [load]);
  async function check() {
    setChecking(true); setUpd(null);
    try { const r = await api<Upd>("/api/update", { json: { url } }); setUpd(r); toast(r.newer ? "info" : "success", r.newer ? `Version ${r.latest} is available.` : "You are on the latest version."); }
    catch (e) { toast("error", (e as Error).message); } finally { setChecking(false); }
  }
  const row = (k: string, v: React.ReactNode) => <div className="flex justify-between gap-4 border-t py-2 text-[12.5px]" style={{ borderColor: "rgb(var(--rgb-border) / .6)" }}><span className="muted">{k}</span><span className="text-right">{v}</span></div>;

  return (
    <div>
      <PageHeader title="System & Updates" sub="Hardware and driver information from your last snapshot, the update checker, and debloat recommendations.">
        <button className="btn" onClick={() => downloadScript({ kind: "inventory" }).then(() => toast("info", "Run nexus-inventory.ps1 (read-only).")).catch((e) => toast("error", e.message))}>⤓ Get snapshot script</button>
        <ImportReport endpoint="/api/inventory" label="Import snapshot" onDone={load} />
      </PageHeader>
      <div className="grid gap-5 lg:grid-cols-2">
        <Card className="p-5">
          <div className="text-[15px] font-semibold">System information</div>
          <p className="muted mb-2 text-[12px]">{sys ? `${sys.host} · captured ${timeAgo(at)}` : "No snapshot yet - import one to see your hardware and driver versions."}</p>
          {sys && <>
            {row("Windows", `${sys.os} · build ${sys.build} · ${sys.arch}`)}
            {row("Processor", `${sys.cpu.name} (${sys.cpu.cores}C/${sys.cpu.threads}T, up to ${(sys.cpu.maxClockMHz / 1000).toFixed(2)} GHz)`)}
            {row("Memory", `${(sys.ram.totalMB / 1024).toFixed(0)} GB`)}
            {row("Board", sys.board)}{row("BIOS", sys.bios)}{row("Uptime", fmtDur(sys.uptimeSec))}
            {sys.gpus.map((g, i) => <div key={i}>{row(`GPU ${i + 1}`, g.name)}{row("  Driver version", <span className="code">{g.driver}</span>)}{row("  Driver date", g.driverDate?.slice(0, 8).replace(/(\d{4})(\d{2})(\d{2})/, "$1-$2-$3") || "n/a")}{row("  Display", `${g.width}×${g.height} @ ${g.refresh} Hz`)}</div>)}
            <p className="muted mt-2 text-[11.5px]">VRAM reported by Windows WMI is capped at 4 GB for newer GPUs; check the GPU control panel for the real size.</p>
          </>}
        </Card>
        <div className="space-y-5">
          <Card className="p-5">
            <div className="text-[15px] font-semibold">Update checker</div>
            <p className="muted mt-1 text-[12px]">Running version <b>{APP_VERSION}</b>. Enter the https URL of your release manifest, a JSON file like <span className="kbd">{`{"version":"1.1.0","notes":"…","url":"…"}`}</span>.</p>
            <div className="mt-3 flex gap-2"><input className="input" placeholder="https://example.com/nexus/latest.json" value={url} onChange={(e) => setUrl(e.target.value)} /><button className="btn btn-primary" disabled={checking || !url} onClick={check}>{checking ? "Checking…" : "Check"}</button></div>
            {upd && <div className="mt-3 rounded-xl p-3 text-[12.5px]" style={{ background: "rgb(0 0 0 / .2)" }}><b>{upd.newer ? `Update available: ${upd.latest}` : `Up to date (${upd.current})`}</b>{upd.notes && <div className="muted mt-1">{upd.notes}</div>}{upd.newer && upd.downloadUrl && <a className="btn btn-sm mt-2" href={upd.downloadUrl} target="_blank" rel="noreferrer">Open download page</a>}</div>}
          </Card>
          <Card className="p-5">
            <div className="text-[15px] font-semibold">Debloat recommendations</div>
            <p className="muted mt-1 mb-3 text-[12px]">Recommendations only. Removing an app is not undone by Nexus; reinstall from the Microsoft Store if you change your mind. {KEEP}</p>
            <div className="max-h-[320px] space-y-1.5 overflow-auto pr-1">
              {DEBLOAT.map((d) => <div key={d.app} className="flex items-center justify-between gap-2 rounded-xl p-2.5 text-[12.5px]" style={{ background: "rgb(0 0 0 / .2)" }}><div className="min-w-0"><b>{d.label}</b><div className="muted text-[11.5px]">{d.note}</div></div><button className="btn btn-sm shrink-0" onClick={() => { navigator.clipboard.writeText(`Get-AppxPackage -Name ${d.app} | Remove-AppxPackage`); toast("success", "Command copied. Review it, then run it in PowerShell if you want to remove the app."); }}>Copy command</button></div>)}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
