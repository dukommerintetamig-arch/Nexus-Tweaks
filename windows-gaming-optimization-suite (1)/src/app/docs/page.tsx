"use client";

import { useEffect, useState } from "react";
import { api } from "@/components/providers";
import { Card, PageHeader } from "@/components/ui";

type Safety = { total: number; recommended: number; experimental: number; needAdmin: number; perCat: Record<string, number>; duplicates: string[]; failures: { id: string; errors: string[] }[]; passed: boolean };

const DELIVERED: [string, string, string][] = [
  ["100+ documented optimizations", "Delivered", "Registry, power-plan, service start-type and command entries with backup, apply, undo and read-back verification."],
  ["Backups & rollback", "Delivered", "Original values recorded before every change; undo restores and verifies; automatic restore point when run as admin."],
  ["Gamemode (Safe / Competitive / Custom)", "Delivered", "Pause/resume (never kill), priority, power plan, toasts, recording, services; whitelist-first, critical processes refused, verified restore."],
  ["Tray, autostart, auto-activation", "Delivered via PowerShell agent", "Scheduled task at sign-in, NotifyIcon tray menu, checks only for your 4 game executables every 5 s."],
  ["Game profiles & Display Tuner", "Delivered", "Profiles with activate / customize / duplicate / reset. Gamma-ramp colour control is applied and verified; vibrance & saturation are preset/preview only."],
  ["Startup manager", "Delivered", "Reads Run keys; disable/enable through the StartupApproved switch; original state stored for restore."],
  ["Process manager", "Delivered (snapshot)", "Per-process CPU/RAM/PID/publisher/path from a read-only snapshot; GPU% where Windows exposes it."],
  ["Themes", "Delivered", "All colours, transparency, blur, brightness; HEX/RGB/picker; save/import/export; 7 built-ins."],
  ["Native C#/.NET 10 EXE + MSI installer", "NOT delivered here", "This workspace is a Linux Next.js sandbox with no Windows SDK, so a signed Windows executable and installer cannot be compiled or tested in it. The PowerShell agent covers the same system actions; a WPF shell can call these same scripts."],
  ["Continuous native hardware monitor (CPU/GPU temps, live FPS, NVAPI)", "Snapshot only", "A web page cannot read them. Snapshot reports them when Windows/nvidia-smi exposes them. Live in-game FPS needs RTSS/PresentMon; NVAPI vibrance needs a native process."],
];

export default function Docs() {
  const [s, setS] = useState<Safety | null>(null);
  useEffect(() => { api<Safety>("/api/safety").then(setS).catch(() => {}); }, []);
  return (
    <div>
      <PageHeader title="Documentation & Setup" sub="How NEXUS OPTIMIZER is built, what is real, and what it cannot do." />
      <div className="grid gap-5 lg:grid-cols-2">
        <Card className="p-5">
          <div className="text-[15px] font-semibold">How it works</div>
          <ol className="mt-3 list-decimal space-y-2 pl-5 text-[13px] leading-relaxed">
            <li><b>Console (this web app)</b> stores your choices (queue, profiles, whitelist, themes) in PostgreSQL and generates scripts. It never touches the machine you view it on.</li>
            <li><b>Agent scripts (PowerShell 5.1+)</b> run on your Windows 11 PC. Each reads the original value, saves it to <span className="kbd">%ProgramData%\NexusOptimizer</span>, changes it, reads it back and reports the truth.</li>
            <li><b>Reports</b> are POSTed back automatically (or copied to the clipboard). Status becomes <i>Applied</i> / <i>Reverted</i> only when the PC confirmed it.</li>
            <li><b>Administrator</b> is requested only by scripts containing HKLM, power or service changes; user-level entries run unelevated.</li>
          </ol>
          <hr className="hr my-4" />
          <div className="text-[15px] font-semibold">Quick start</div>
          <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-[13px] leading-relaxed">
            <li>Dashboard → <i>Get snapshot script</i> → run it → live PC data appears.</li>
            <li>Optimizations → select entries (or <i>Apply recommended</i>) → <i>Apply script</i> → run as Administrator.</li>
            <li>Gamemode → pick a mode → install the tray agent for automatic activation.</li>
            <li>Backup & Restore → <i>Restore all</i> if you want everything back.</li>
          </ol>
          <p className="muted mt-3 text-[12px]">If PowerShell blocks scripts: <span className="kbd">powershell -ExecutionPolicy Bypass -File .\nexus-apply.ps1</span>. Reports saved to <span className="kbd">%ProgramData%\NexusOptimizer\report-*.json</span> can be pasted into any Import box.</p>
        </Card>
        <Card className="p-5">
          <div className="flex items-center justify-between"><div className="text-[15px] font-semibold">Live safety validation</div>{s && <span className={`badge ${s.passed ? "badge-low" : "badge-high"}`}>{s.passed ? "All checks passed" : "Problems found"}</span>}</div>
          {s ? <>
            <div className="mt-3 grid grid-cols-4 gap-2 text-center text-[12px]">{[["Entries", s.total], ["Recommended", s.recommended], ["Experimental", s.experimental], ["Need admin", s.needAdmin]].map(([l, n]) => <div key={String(l)} className="rounded-xl p-2.5" style={{ background: "rgb(0 0 0 / .2)" }}><div className="text-[20px] font-semibold">{String(n)}</div><div className="muted">{l}</div></div>)}</div>
            <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-[12.5px]">{Object.entries(s.perCat).map(([c, n]) => <div key={c} className="flex justify-between"><span className="muted">{c}</span><b>{n}</b></div>)}</div>
            <p className="muted mt-3 text-[12px] leading-relaxed">Every entry is checked for: forbidden targets (Defender, Security Center, Firewall, VBS/Memory Integrity/Core Isolation, Windows Update, UAC), valid registry paths and value types, allow-listed services only, no key deletion, and recommended ⇒ Low risk + documented + not experimental. The same checks run in <span className="kbd">npm test</span> (12 automated tests).</p>
          </> : <p className="muted mt-3 text-[12.5px]">Running checks…</p>}
          <hr className="hr my-4" />
          <div className="text-[15px] font-semibold">Visual reference</div>
          <p className="muted mt-1 text-[12.5px] leading-relaxed">The Pinterest pin could not be rendered by the build tooling (only its title, “Black hole animation / black hole video aesthetic”, was readable), so the background is a generated black-hole image in that spirit. Replace <span className="kbd">public/bg/blackhole.jpg</span> or set any image URL under Themes → Background image.</p>
        </Card>
      </div>

      <Card className="mt-5 p-5">
        <div className="mb-3 text-[15px] font-semibold">Requirements vs. what is delivered (honest scope)</div>
        <div className="overflow-auto"><table className="tbl"><thead><tr><th>Requirement</th><th>Status</th><th>Details</th></tr></thead><tbody>
          {DELIVERED.map(([a, b, c]) => <tr key={a}><td className="font-medium">{a}</td><td><span className={`badge ${b.startsWith("NOT") ? "badge-high" : b.includes("only") || b.includes("snapshot") ? "badge-med" : "badge-low"}`}>{b}</span></td><td className="muted">{c}</td></tr>)}
        </tbody></table></div>
        <p className="muted mt-3 text-[12px] leading-relaxed">Important: the PowerShell scripts could not be executed in this Linux sandbox, so they are validated by unit tests on the generated content and by review, not by a Windows run. Test on a non-critical PC first and create a restore point.</p>
      </Card>
    </div>
  );
}
