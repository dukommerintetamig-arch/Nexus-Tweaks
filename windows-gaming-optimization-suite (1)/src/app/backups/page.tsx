"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api, downloadText, useConfirm, useToast } from "@/components/providers";
import { Card, ImportReport, PageHeader, downloadScript, timeAgo } from "@/components/ui";

type Snap = { id: number; name: string; auto: boolean; createdAt: string; size: number };
type Mod = { id: string; name: string; cat: string; status: string; appliedAt: string | null; hasBackup: boolean; original: unknown };

export default function Backups() {
  const [snaps, setSnaps] = useState<Snap[]>([]);
  const [mods, setMods] = useState<Mod[]>([]);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const toast = useToast(); const confirm = useConfirm();

  const load = useCallback(async () => {
    try {
      const [s, t] = await Promise.all([api<{ snapshots: Snap[] }>("/api/snapshots"), api<{ items: Mod[] }>("/api/tweaks")]);
      setSnaps(s.snapshots); setMods(t.items.filter((i) => i.hasBackup || ["applied", "failed", "pending-undo"].includes(i.status)));
    } catch (e) { toast("error", (e as Error).message); }
  }, [toast]);
  useEffect(() => { load(); }, [load]);

  async function post(body: Record<string, unknown>, ask?: { title: string; body: string; danger?: boolean }) {
    if (ask && !(await confirm({ ...ask, confirm: "Continue" }))) return;
    setBusy(true);
    try { const r = await api<{ message?: string }>("/api/snapshots", { json: body }); toast("success", r.message ?? "Done."); setName(""); await load(); }
    catch (e) { toast("error", (e as Error).message); } finally { setBusy(false); }
  }
  async function exportSnap(id: number, n: string) {
    try { const r = await api<{ data: unknown }>(`/api/snapshots?id=${id}`); downloadText(`nexus-backup-${n.replace(/\W+/g, "-")}.json`, JSON.stringify(r.data, null, 2), "application/json"); } catch (e) { toast("error", (e as Error).message); }
  }
  async function exportCurrent() {
    try { const r = await api<{ data: unknown }>("/api/snapshots", { json: { action: "export-current" } }); downloadText(`nexus-settings-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(r.data, null, 2), "application/json"); toast("success", "Settings and state exported."); } catch (e) { toast("error", (e as Error).message); }
  }
  async function importFile(f: File) {
    try { const data = JSON.parse(await f.text()); await post({ action: "import", data }); } catch (e) { toast("error", e instanceof SyntaxError ? "That file is not valid JSON." : (e as Error).message); }
  }
  async function rollbackAll() {
    if (!(await confirm({ title: "Restore all modified settings?", danger: true, confirm: "Queue & download undo script", body: "Queues an undo for every applied or failed optimization and downloads the undo script. Each original value is restored from the PC-side backup and verified; anything that cannot be verified is reported as failed - never as restored." }))) return;
    try { await api("/api/tweaks", { json: { action: "restore-all" } }); const r = await downloadScript({ kind: "tweaks", action: "Undo" }); toast("success", `${r.filename} downloaded (${r.count} item${r.count === 1 ? "" : "s"}).`); load(); }
    catch (e) { toast("error", (e as Error).message); }
  }

  return (
    <div>
      <PageHeader title="Backup & Restore Center" sub="Two layers of protection: the PC-side agent records every original value before it changes anything (and restores + verifies on undo); this console keeps snapshots of its own state (statuses, profiles, themes, lists, presets).">
        <ImportReport onDone={load} label="Import agent report" />
      </PageHeader>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card className="p-5">
          <div className="text-[15px] font-semibold">Console snapshots</div>
          <p className="muted mt-1 text-[12px]">An automatic snapshot is taken before every optimization, profile activation or restore (last 20 kept).</p>
          <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); post({ action: "create", name }); }}><input className="input" placeholder="Backup name (optional)" value={name} onChange={(e) => setName(e.target.value)} /><button className="btn btn-primary" disabled={busy}>Create backup</button></form>
          <div className="mt-3 flex gap-2"><button className="btn btn-sm" onClick={exportCurrent}>⤓ Export settings</button><button className="btn btn-sm" onClick={() => fileRef.current?.click()}>⤒ Import backup / settings</button><input ref={fileRef} hidden type="file" accept=".json,application/json" onChange={(e) => { const f = e.target.files?.[0]; if (f) importFile(f); e.target.value = ""; }} /></div>
          <div className="mt-4 max-h-[420px] space-y-1.5 overflow-auto pr-1">
            {snaps.length === 0 && <p className="muted text-[12.5px]">No snapshots yet.</p>}
            {snaps.map((s) => (
              <div key={s.id} className="flex items-center gap-2 rounded-xl p-2.5 text-[12.5px]" style={{ background: "rgb(0 0 0 / .2)" }}>
                <div className="min-w-0 flex-1"><div className="truncate font-medium">{s.name}</div><div className="muted text-[11px]">{timeAgo(s.createdAt)} · {(s.size / 1024).toFixed(1)} KB {s.auto && "· automatic"}</div></div>
                <button className="btn btn-sm" disabled={busy} onClick={() => post({ action: "restore", id: s.id }, { title: "Restore this snapshot?", body: "Replaces the console's records (statuses, profiles, custom themes, lists, presets) with this snapshot. A new automatic snapshot of the current state is taken first. Real PC settings are not changed - run Verify afterwards." })}>Restore</button>
                <button className="btn btn-sm" onClick={() => exportSnap(s.id, s.name)}>⤓</button>
                <button className="btn btn-sm" aria-label="Delete" onClick={async () => { await api(`/api/snapshots?id=${s.id}`, { method: "DELETE" }); load(); }}>✕</button>
              </div>
            ))}
          </div>
        </Card>

        <Card className="p-5">
          <div className="flex items-start justify-between gap-3"><div><div className="text-[15px] font-semibold">Modified settings on your PC</div><p className="muted mt-1 text-[12px]">Original values are stored on the PC in <span className="kbd">%ProgramData%\NexusOptimizer\originals.json</span>, with a timestamped copy in <span className="kbd">\backups</span> for every run.</p></div><button className="btn btn-danger shrink-0" disabled={!mods.length} onClick={rollbackAll}>Restore all</button></div>
          <div className="mt-4 max-h-[460px] space-y-1.5 overflow-auto pr-1">
            {mods.length === 0 && <p className="muted text-[12.5px]">No optimization is currently applied. Nothing to restore.</p>}
            {mods.map((m) => (
              <div key={m.id} className="rounded-xl p-2.5 text-[12.5px]" style={{ background: "rgb(0 0 0 / .2)" }}>
                <div className="flex items-center justify-between gap-2"><b className="truncate">{m.name}</b><span className={`badge ${m.status === "applied" ? "badge-low" : m.status === "failed" ? "badge-high" : "badge-med"}`}>{m.status}</span></div>
                <div className="muted mt-1 text-[11.5px]">{m.cat} · changed by: optimization “{m.id}” · {m.appliedAt ? new Date(m.appliedAt).toLocaleString() : "not yet verified"}</div>
                {m.hasBackup && <div className="code muted mt-1 break-all">original: {JSON.stringify(m.original).slice(0, 220)}</div>}
                <button className="btn btn-sm mt-2" disabled={m.status === "pending-undo"} onClick={async () => { try { await api("/api/tweaks", { json: { action: "undo", ids: [m.id] } }); toast("success", "Rollback queued. Download the undo script from the Optimizations page."); load(); } catch (e) { toast("error", (e as Error).message); } }}>Roll back this one</button>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}
