"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, useToast } from "@/components/providers";
import { Card, ImportReport, PageHeader, Stat, downloadScript, fmtDur, timeAgo } from "@/components/ui";

type Sys = {
  host: string; os: string; build: string;
  cpu: { name: string; cores: number; threads: number; load: number | null; clockMHz: number; maxClockMHz: number; tempC: number | null };
  ram: { totalMB: number; freeMB: number };
  gpus: { name: string; driver: string; vramMB: number; refresh: number; width: number; height: number }[];
  gpuLoad: number | null; gpuTempC: number | null; gpuClockMHz: number | null; diskBusy: number | null; processCount: number; uptimeSec: number;
};
type Inv = Record<string, { data: unknown; capturedAt: string }>;
type Pt = { t: number; fps: number; heap: number | null };
const INTERVALS = [1, 2, 5, 10, 30];

function useLive(intervalSec: number) {
  const [pts, setPts] = useState<Pt[]>([]);
  const [info, setInfo] = useState<{ cores: number; mem: number | null; net: string; gpu: string; battery: string }>({ cores: 0, mem: null, net: "n/a", gpu: "n/a", battery: "n/a" });
  useEffect(() => {
    const nav = navigator as Navigator & { deviceMemory?: number; connection?: { effectiveType?: string; downlink?: number; rtt?: number }; getBattery?: () => Promise<{ level: number; charging: boolean }> };
    let gpu = "n/a";
    try {
      const c = document.createElement("canvas"); const gl = c.getContext("webgl");
      const ext = gl?.getExtension("WEBGL_debug_renderer_info");
      if (gl && ext) gpu = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)).replace(/ANGLE \(|\)$/g, "");
    } catch {}
    const c = nav.connection;
    setInfo((i) => ({ ...i, cores: nav.hardwareConcurrency ?? 0, mem: nav.deviceMemory ?? null, gpu, net: c ? `${c.effectiveType ?? "?"} · ${c.downlink ?? "?"} Mbps · ${c.rtt ?? "?"} ms RTT` : "not exposed by this browser" }));
    nav.getBattery?.().then((b) => setInfo((i) => ({ ...i, battery: `${Math.round(b.level * 100)}%${b.charging ? " (charging)" : ""}` }))).catch(() => {});
  }, []);
  useEffect(() => {
    let alive = true;
    const sample = () => {
      if (document.hidden) return; // no work while minimised / hidden
      let frames = 0; const start = performance.now();
      const loop = (now: number) => {
        frames++;
        if (now - start < 500 && alive) requestAnimationFrame(loop);
        else {
          const fps = Math.round((frames * 1000) / Math.max(1, now - start));
          const mem = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory;
          setPts((p) => [...p.slice(-119), { t: Date.now(), fps, heap: mem ? Math.round(mem.usedJSHeapSize / 1048576) : null }]);
        }
      };
      requestAnimationFrame(loop);
    };
    sample();
    const id = setInterval(sample, intervalSec * 1000);
    return () => { alive = false; clearInterval(id); };
  }, [intervalSec]);
  return { pts, info };
}

function Graph({ pts, k, color, max, unit }: { pts: Pt[]; k: "fps" | "heap"; color: string; max?: number; unit: string }) {
  const vals = pts.map((p) => p[k] ?? 0);
  const top = max ?? Math.max(10, ...vals) * 1.15;
  const W = 600, H = 120;
  const d = vals.map((v, i) => `${(i / Math.max(1, 119)) * W},${H - (v / top) * H}`);
  const last = vals[vals.length - 1];
  return (
    <div>
      <div className="mb-1 flex justify-between text-[12px]"><span className="muted">{k === "fps" ? "Display frame rate (this browser)" : "JS heap used"}</span><span className="code" style={{ color }}>{last ?? "–"} {unit}</span></div>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-[120px] w-full" preserveAspectRatio="none">
        <defs><linearGradient id={`g-${k}`} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor={color} stopOpacity=".35" /><stop offset="1" stopColor={color} stopOpacity="0" /></linearGradient></defs>
        {[0.25, 0.5, 0.75].map((f) => <line key={f} x1="0" x2={W} y1={H * f} y2={H * f} stroke="var(--c-border)" strokeDasharray="3 5" />)}
        {d.length > 1 && <><polygon points={`0,${H} ${d.join(" ")} ${((d.length - 1) / 119) * W},${H}`} fill={`url(#g-${k})`} /><polyline points={d.join(" ")} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" /></>}
      </svg>
    </div>
  );
}

export default function Dashboard() {
  const [interval, setIntervalSec] = useState(2);
  const { pts, info } = useLive(interval);
  const [inv, setInv] = useState<Inv>({});
  const [tw, setTw] = useState<{ status: string }[]>([]);
  const [gm, setGm] = useState<{ runtime: { active?: boolean; autostart?: boolean } }>({ runtime: {} });
  const [profile, setProfile] = useState<string>("none");
  const toast = useToast();

  const load = useCallback(async () => {
    try {
      const [i, t, g, p] = await Promise.all([api<Inv>("/api/inventory"), api<{ items: { status: string }[] }>("/api/tweaks"), api<typeof gm>("/api/gamemode"), api<{ profiles: { name: string; active: boolean }[] }>("/api/profiles")]);
      setInv(i); setTw(t.items); setGm(g); setProfile(p.profiles.find((x) => x.active)?.name ?? "none");
    } catch (e) { toast("error", (e as Error).message); }
  }, [toast]);
  useEffect(() => { load(); }, [load]);

  const sys = inv.system?.data as Sys | undefined;
  const cap = inv.system?.capturedAt;
  const ramUsed = sys ? sys.ram.totalMB - sys.ram.freeMB : 0;
  const count = (s: string) => tw.filter((x) => x.status === s).length;
  const fpsNow = pts[pts.length - 1]?.fps;
  const dash = <span className="muted">—</span>;

  return (
    <div>
      <PageHeader title="Dashboard" sub="Live metrics come from the device this page is open on. CPU/GPU load, temperatures, clocks and process counts come from a read-only snapshot of your PC, because a web page cannot read them directly.">
        <button className="btn" onClick={async () => { try { await downloadScript({ kind: "inventory" }); toast("info", "Run nexus-inventory.ps1 in PowerShell. It only reads information and reports back here."); } catch (e) { toast("error", (e as Error).message); } }}>⤓ Get snapshot script</button>
        <ImportReport endpoint="/api/inventory" label="Import snapshot" onDone={load} />
      </PageHeader>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="p-5 lg:col-span-2">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div><div className="text-[15px] font-semibold">Live performance</div><div className="muted text-[12px]">Sampled in 0.5 s bursts, paused when this tab is hidden</div></div>
            <div className="flex items-center gap-2 text-[12px]"><span className="muted">Interval</span>
              <select className="input !w-auto !py-1" value={interval} onChange={(e) => setIntervalSec(Number(e.target.value))}>{INTERVALS.map((s) => <option key={s} value={s}>{s} s</option>)}</select>
            </div>
          </div>
          <div className="grid gap-5 md:grid-cols-2">
            <Graph pts={pts} k="fps" color="var(--c-g1)" unit="fps" />
            <Graph pts={pts} k="heap" color="var(--c-g2)" unit="MB" />
          </div>
        </Card>
        <Card className="p-5">
          <div className="text-[15px] font-semibold">Optimization status</div>
          <div className="mt-4 space-y-3 text-[13px]">
            {[["Applied & verified", count("applied"), "var(--c-g1)"], ["Queued to apply", count("pending-apply"), "var(--c-g2)"], ["Queued to undo", count("pending-undo"), "var(--c-g3)"], ["Failed verification", count("failed"), "#f87171"]].map(([l, n, c]) => (
              <div key={String(l)} className="flex items-center justify-between"><span className="flex items-center gap-2"><i className="h-2 w-2 rounded-full" style={{ background: String(c) }} />{l}</span><b>{String(n)}</b></div>
            ))}
            <hr className="hr" />
            <div className="flex items-center justify-between"><span className="muted">Gamemode</span><span className={`badge ${gm.runtime.active ? "badge-low" : "badge-mute"}`}>{gm.runtime.active ? "Active" : "Inactive"}</span></div>
            <div className="flex items-center justify-between"><span className="muted">Tray agent autostart</span><span className={`badge ${gm.runtime.autostart ? "badge-low" : "badge-mute"}`}>{gm.runtime.autostart ? "Installed" : "Not installed"}</span></div>
            <div className="flex items-center justify-between"><span className="muted">Active profile</span><span className="truncate pl-3 text-right">{profile === "none" ? "None" : profile}</span></div>
          </div>
          <Link href="/optimizations" className="btn btn-primary mt-5 w-full">Open optimizations</Link>
        </Card>
      </div>

      <h2 className="mb-3 mt-8 flex items-center gap-2 text-[13px] font-semibold uppercase tracking-wider"><span className="muted">This device · live</span></h2>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Frame rate" value={fpsNow ?? "…"} sub="Browser render rate, not game FPS" pct={fpsNow ? (fpsNow / 240) * 100 : 0} />
        <Stat label="Logical cores" value={info.cores || dash} sub={info.mem ? `Device RAM ≈ ${info.mem} GB (browser-capped)` : "RAM size not exposed"} />
        <Stat label="Network" value={<span className="text-[16px]">{info.net.split(" · ")[0]}</span>} sub={info.net} />
        <Stat label="Render GPU" value={<span className="text-[14px] leading-tight">{info.gpu}</span>} sub={`Battery: ${info.battery}`} />
      </div>

      <h2 className="mb-1 mt-8 text-[13px] font-semibold uppercase tracking-wider"><span className="muted">Your PC · snapshot</span></h2>
      <p className="muted mb-3 text-[12px]">{sys ? <>Captured from <b>{sys.host}</b> · {sys.os} (build {sys.build}) · {timeAgo(cap)}</> : "No snapshot yet. Run the snapshot script (top right) to populate these cards with real values."}</p>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="CPU usage" value={sys?.cpu.load != null ? `${sys.cpu.load}%` : dash} sub={sys?.cpu.name} pct={sys?.cpu.load} />
        <Stat label="GPU usage" value={sys?.gpuLoad != null ? `${sys.gpuLoad}%` : dash} sub={sys ? (sys.gpuLoad == null ? "Needs nvidia-smi (NVIDIA)" : sys.gpus[0]?.name) : undefined} pct={sys?.gpuLoad} color="var(--c-g2)" />
        <Stat label="RAM" value={sys ? `${(ramUsed / 1024).toFixed(1)} GB` : dash} sub={sys ? `of ${(sys.ram.totalMB / 1024).toFixed(0)} GB · ${Math.round((ramUsed / sys.ram.totalMB) * 100)}% used` : undefined} pct={sys ? (ramUsed / sys.ram.totalMB) * 100 : null} color="var(--c-g3)" />
        <Stat label="Disk activity" value={sys?.diskBusy != null ? `${sys.diskBusy}%` : dash} sub="Physical disk busy time" pct={sys?.diskBusy} />
        <Stat label="CPU temperature" value={sys?.cpu.tempC != null ? `${sys.cpu.tempC}°C` : dash} sub={sys && sys.cpu.tempC == null ? "Not exposed by this PC's firmware via WMI" : "ACPI thermal zone"} />
        <Stat label="GPU temperature" value={sys?.gpuTempC != null ? `${sys.gpuTempC}°C` : dash} sub={sys && sys.gpuTempC == null ? "Needs nvidia-smi (NVIDIA)" : undefined} />
        <Stat label="CPU clock" value={sys ? `${(sys.cpu.clockMHz / 1000).toFixed(2)} GHz` : dash} sub={sys ? `max ${(sys.cpu.maxClockMHz / 1000).toFixed(2)} GHz · ${sys.cpu.cores}C/${sys.cpu.threads}T` : undefined} />
        <Stat label="GPU clock" value={sys?.gpuClockMHz != null ? `${sys.gpuClockMHz} MHz` : dash} sub={sys?.gpus[0] ? `${sys.gpus[0].width}×${sys.gpus[0].height} @ ${sys.gpus[0].refresh} Hz` : undefined} />
        <Stat label="Background processes" value={sys?.processCount ?? dash} sub="Running processes" />
        <Stat label="Windows uptime" value={sys ? fmtDur(sys.uptimeSec) : dash} sub="At capture time" />
        <Stat label="In-game FPS" value={dash} sub="Needs an in-game source: use the RTSS / NVIDIA overlay or PresentMon" />
        <Stat label="Driver" value={<span className="text-[15px]">{sys?.gpus[0]?.driver ?? "—"}</span>} sub={sys?.gpus[0]?.name} />
      </div>
    </div>
  );
}
