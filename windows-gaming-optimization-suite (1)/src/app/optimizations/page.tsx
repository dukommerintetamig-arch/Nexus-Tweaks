"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { api, useConfirm, useToast } from "@/components/providers";
import { Card, ImportReport, PageHeader, RiskBadge, downloadScript } from "@/components/ui";

declare global { interface Window { nexus?: { runTweaks: (action: "Apply" | "Undo" | "Verify") => Promise<{ action: string; count: number; adminRequired: boolean; exitCode: number; stdout: string; stderr: string }> } } }

type Item = {
  id: string; cat: string; name: string; desc: string; benefit: string; risk: string; admin: boolean; recommended: boolean; experimental: boolean;
  reboot: boolean; evidence: string; details: string[]; status: string; verified: boolean; note: string | null; appliedAt: string | null; hasBackup: boolean; original: unknown;
};

const STATUS: Record<string, { label: string; cls: string }> = {
  default: { label: "Not applied", cls: "badge-mute" },
  "pending-apply": { label: "Queued: apply", cls: "badge-info" },
  "pending-undo": { label: "Queued: undo", cls: "badge-med" },
  applied: { label: "Applied · verified", cls: "badge-low" },
  reverted: { label: "Reverted · verified", cls: "badge-mute" },
  failed: { label: "Failed", cls: "badge-high" },
};

export default function Optimizations() {
  const [items, setItems] = useState<Item[]>([]);
  const [cats, setCats] = useState<string[]>([]);
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("All");
  const [filter, setFilter] = useState("all");
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const confirm = useConfirm();

  const load = useCallback(async () => {
    try { const r = await api<{ items: Item[]; categories: string[] }>("/api/tweaks"); setItems(r.items); setCats(r.categories); }
    catch (e) { toast("error", (e as Error).message); }
  }, [toast]);
  useEffect(() => { load(); }, [load]);

  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return items.filter((i) =>
      (cat === "All" || i.cat === cat) &&
      (filter === "all" || (filter === "recommended" ? i.recommended : filter === "queued" ? i.status.startsWith("pending") : filter === "applied" ? i.status === "applied" : filter === "failed" ? i.status === "failed" : filter === "admin" ? i.admin : filter === "experimental" ? i.experimental : true)) &&
      (!s || `${i.name} ${i.desc} ${i.benefit} ${i.cat} ${i.id} ${i.details.join(" ")}`.toLowerCase().includes(s)));
  }, [items, q, cat, filter]);

  const queue = items.filter((i) => i.status.startsWith("pending"));
  const toApply = queue.filter((i) => i.status === "pending-apply").length;
  const toUndo = queue.filter((i) => i.status === "pending-undo").length;
  const verifiedN = items.filter((i) => i.status === "applied").length;

  async function run(action: string, ids?: string[], category?: string, needsConfirm?: Item[]) {
    if (needsConfirm?.length) {
      const risky = needsConfirm.filter((i) => i.risk !== "Low" || i.experimental || i.reboot);
      if (risky.length) {
        const ok = await confirm({
          title: "Review before queueing", confirm: "Queue them",
          body: <div><p>These entries need extra care:</p><ul className="mt-2 list-disc space-y-1 pl-5">{risky.slice(0, 8).map((i) => <li key={i.id}><b>{i.name}</b> - {i.risk} risk{i.experimental ? ", experimental" : ""}{i.reboot ? ", needs reboot" : ""}</li>)}</ul>{risky.length > 8 && <p className="mt-1">…and {risky.length - 8} more.</p>}<p className="mt-3">Nothing changes on your PC until you run the generated script. Every change is backed up and can be undone.</p></div>,
        });
        if (!ok) return;
      }
    }
    if (action === "restore-all" || action === "reset-category") {
      const ok = await confirm({ title: action === "restore-all" ? "Restore everything?" : `Reset ${category}?`, danger: true, confirm: "Queue undo", body: "This queues an undo for every optimization in scope that is currently applied or failed. The undo script restores each saved original value and verifies it." });
      if (!ok) return;
    }
    setBusy(true);
    try {
      const r = await api<{ message: string; problems?: string[] }>("/api/tweaks", { json: { action, ids, category } });
      toast(r.problems?.length ? "error" : "success", r.problems?.length ? `${r.message} Blocked: ${r.problems.join("; ")}` : r.message);
      setSel(new Set()); await load();
    } catch (e) { toast("error", (e as Error).message); } finally { setBusy(false); }
  }

  async function script(action: "Apply" | "Undo" | "Verify") {
    const adminNeeded = items.filter((i) => (action === "Apply" ? i.status === "pending-apply" : action === "Undo" ? i.status === "pending-undo" : ["applied", "failed", "pending-apply"].includes(i.status)) && i.admin).length;
    setBusy(true);
    try {
      if (window.nexus?.runTweaks) {
        const result = await window.nexus.runTweaks(action);
        await load();
        const failures = (result.stdout.match(/\[FAIL\]/g) || []).length;
        const summary = `${result.action}: ${result.count} item(s), ${result.count - failures} without reported failures${result.adminRequired ? " (Administrator approved)" : ""}.`;
        toast(result.exitCode === 0 && failures === 0 ? "success" : "error", `${summary} ${result.stdout.slice(-900)} ${result.stderr.slice(-400)}`);
      } else {
        const r = await downloadScript({ kind: "tweaks", action });
        toast("success", `${r.filename} downloaded (${r.count} item${r.count === 1 ? "" : "s"}). Run it in PowerShell${adminNeeded ? " as Administrator (required for " + adminNeeded + " of them)" : ""}. Right-click → Run with PowerShell, or: powershell -ExecutionPolicy Bypass -File .\\${r.filename}`);
      }
    } catch (e) { toast("error", (e as Error).message); } finally { setBusy(false); }
  }

  const toggle = (id: string) => setSel((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const selItems = items.filter((i) => sel.has(i.id));
  const allShownSel = shown.length > 0 && shown.every((i) => sel.has(i.id));

  return (
    <div>
      <PageHeader title="Optimizations" sub={`${items.length} documented optimizations. Nothing here edits your PC directly: queue changes, generate one script, run it. Each change records the original value, is verified by read-back, and shows 'Applied' only after your PC confirms it.`}>
        <ImportReport onDone={load} label="Import report" />
      </PageHeader>

      <Card className="mb-5 p-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex min-w-[220px] flex-1 items-center gap-3">
            <div className="text-[12px]"><b>{verifiedN}</b> <span className="muted">verified</span> · <b>{toApply}</b> <span className="muted">to apply</span> · <b>{toUndo}</b> <span className="muted">to undo</span></div>
            <div className="progress min-w-[80px] flex-1"><i style={{ width: `${(verifiedN / Math.max(1, items.length)) * 100}%` }} /></div>
          </div>
          <button className="btn btn-primary" disabled={!toApply} onClick={() => script("Apply")}>⤓ Apply script ({toApply})</button>
          <button className="btn" disabled={!toUndo} onClick={() => script("Undo")}>⤓ Undo script ({toUndo})</button>
          <button className="btn" disabled={!verifiedN && !toApply} onClick={() => script("Verify")}>⤓ Verify script</button>
        </div>
      </Card>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <input className="input !w-[260px]" placeholder="Search 100+ optimizations…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="input !w-auto" value={filter} onChange={(e) => setFilter(e.target.value)}>
          <option value="all">All entries</option><option value="recommended">Recommended only</option><option value="queued">Queued</option><option value="applied">Applied</option><option value="failed">Failed</option><option value="admin">Needs administrator</option><option value="experimental">Experimental</option>
        </select>
        <div className="ml-auto flex flex-wrap gap-2">
          <button className="btn btn-sm btn-primary" disabled={busy || !sel.size} onClick={() => run("apply", [...sel], undefined, selItems)}>Apply selected ({sel.size})</button>
          <button className="btn btn-sm" disabled={busy} onClick={() => run("recommended", undefined, undefined, items.filter((i) => i.recommended))}>Apply recommended</button>
          <button className="btn btn-sm" disabled={busy || !sel.size} onClick={() => run("undo", [...sel])}>Undo selected</button>
          <button className="btn btn-sm" disabled={busy || cat === "All"} onClick={() => run("reset-category", undefined, cat)}>Reset category</button>
          <button className="btn btn-sm btn-danger" disabled={busy} onClick={() => run("restore-all")}>Restore all</button>
        </div>
      </div>

      <div className="mb-4 flex flex-wrap gap-1.5">
        {["All", ...cats].map((c) => (
          <button key={c} onClick={() => setCat(c)} className={`badge cursor-pointer !px-3 !py-1 !text-[12px] ${cat === c ? "badge-info" : "badge-mute hover:!text-white"}`}>
            {c} <span className="opacity-60">{c === "All" ? items.length : items.filter((i) => i.cat === c).length}</span>
          </button>
        ))}
      </div>

      <div className="muted mb-2 flex items-center gap-2 text-[12px]">
        <input type="checkbox" checked={allShownSel} onChange={() => setSel(allShownSel ? new Set() : new Set(shown.map((i) => i.id)))} /> Select all {shown.length} shown
      </div>

      <div className="space-y-2.5">
        {shown.map((i) => {
          const st = STATUS[i.status] ?? STATUS.default;
          const isOpen = open === i.id;
          return (
            <Card key={i.id} hover className="p-4">
              <div className="flex items-start gap-3">
                <input type="checkbox" className="mt-1.5" checked={sel.has(i.id)} onChange={() => toggle(i.id)} aria-label={`Select ${i.name}`} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="text-[14px] font-semibold">{i.name}</span>
                    {i.recommended && <span className="badge badge-info">★ Recommended</span>}
                    {i.experimental && <span className="badge badge-high">Experimental</span>}
                    <RiskBadge risk={i.risk} />
                    <span className={`badge ${i.admin ? "badge-med" : "badge-mute"}`}>{i.admin ? "🛡 Admin" : "No admin"}</span>
                    {i.reboot && <span className="badge badge-mute">↻ Reboot</span>}
                    <span className="badge badge-mute">{i.cat}</span>
                  </div>
                  <p className="muted mt-1 text-[12.5px] leading-relaxed">{i.desc}</p>
                  <p className="mt-1 text-[12.5px]"><span className="muted">Expected benefit: </span>{i.benefit} <span className="muted">· Evidence: {i.evidence}</span></p>
                  {i.note && <p className="mt-1 text-[12px]" style={{ color: "#fca5a5" }}>⚠ {i.note}</p>}
                  {isOpen && (
                    <div className="mt-3 rounded-xl p-3" style={{ background: "rgb(0 0 0 / .25)" }}>
                      <div className="muted mb-1 text-[11px] font-semibold uppercase tracking-wider">Exactly what changes</div>
                      <ul className="code space-y-1 break-all">{i.details.map((d, k) => <li key={k}>{d}</li>)}</ul>
                      <div className="muted mt-3 text-[11px] font-semibold uppercase tracking-wider">Backup & restore</div>
                      <p className="mt-1 text-[12px]">The script reads and stores the original value (or the fact that it did not exist) in <span className="kbd">%ProgramData%\NexusOptimizer\originals.json</span> before changing anything. Undo restores it and verifies by read-back; a value that did not exist is removed - only that value, never the key.</p>
                      {i.hasBackup && <p className="mt-2 text-[12px]">Original recorded by the agent: <span className="code break-all">{JSON.stringify(i.original).slice(0, 400)}</span></p>}
                      {i.appliedAt && <p className="muted mt-1 text-[12px]">Verified applied: {new Date(i.appliedAt).toLocaleString()}</p>}
                    </div>
                  )}
                </div>
                <div className="flex shrink-0 flex-col items-end gap-2">
                  <span className={`badge ${st.cls}`}>{st.label}</span>
                  <div className="flex gap-1.5">
                    {i.status.startsWith("pending") ? (
                      <button className="btn btn-sm" onClick={() => run("cancel", [i.id])}>Cancel</button>
                    ) : (
                      <>
                        <button className="btn btn-sm btn-primary" disabled={busy || i.status === "applied"} onClick={() => run("apply", [i.id], undefined, [i])}>Apply</button>
                        <button className="btn btn-sm" disabled={busy || !["applied", "failed"].includes(i.status)} onClick={() => run("undo", [i.id])}>Undo</button>
                      </>
                    )}
                    <button className="btn btn-sm" onClick={() => setOpen(isOpen ? null : i.id)}>{isOpen ? "Hide" : "Details"}</button>
                  </div>
                </div>
              </div>
            </Card>
          );
        })}
        {shown.length === 0 && <Card className="p-10 text-center text-[13px] muted">No optimizations match your filters.</Card>}
      </div>
    </div>
  );
}
