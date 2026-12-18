"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { api, useToast } from "@/components/providers";
import { Card, Empty, ImportReport, PageHeader, downloadScript, timeAgo } from "@/components/ui";
import { classifyProcess, type Classification } from "@/lib/safety";

type Proc = { pid: number; name: string; cpu: number; ramMB: number; gpu?: number | null; publisher: string | null; path: string | null };
type ListRow = { id: number; name: string; kind: "white" | "black" };

const CLS: Record<Classification, { label: string; cls: string }> = {
  critical: { label: "Protected", cls: "badge-high" },
  whitelisted: { label: "Whitelisted", cls: "badge-low" },
  blacklisted: { label: "Blacklisted", cls: "badge-med" },
  "recommend-pause": { label: "Optional · can pause", cls: "badge-info" },
  game: { label: "Game", cls: "badge-low" },
  unknown: { label: "Unknown · untouched", cls: "badge-mute" },
};

export default function Processes() {
  const [procs, setProcs] = useState<Proc[]>([]);
  const [at, setAt] = useState<string | null>(null);
  const [lists, setLists] = useState<ListRow[]>([]);
  const [q, setQ] = useState(""); const [filter, setFilter] = useState("all"); const [sort, setSort] = useState<"ramMB" | "cpu" | "name">("ramMB");
  const toast = useToast();

  const load = useCallback(async () => {
    try {
      const [inv, l] = await Promise.all([api<Record<string, { data: Proc[]; capturedAt: string }>>("/api/inventory"), api<{ lists: ListRow[] }>("/api/lists")]);
      setProcs((inv.processes?.data as Proc[]) ?? []); setAt(inv.processes?.capturedAt ?? null); setLists(l.lists);
    } catch (e) { toast("error", (e as Error).message); }
  }, [toast]);
  useEffect(() => { load(); }, [load]);

  const white = useMemo(() => lists.filter((l) => l.kind === "white").map((l) => l.name), [lists]);
  const black = useMemo(() => lists.filter((l) => l.kind === "black").map((l) => l.name), [lists]);
  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    return procs.map((p) => ({ ...p, c: classifyProcess(p.name, white, black) }))
      .filter((p) => (filter === "all" || p.c.cls === filter) && (!s || `${p.name} ${p.publisher ?? ""} ${p.path ?? ""} ${p.pid}`.toLowerCase().includes(s)))
      .sort((a, b) => sort === "name" ? a.name.localeCompare(b.name) : (b[sort] as number) - (a[sort] as number));
  }, [procs, q, filter, sort, white, black]);

  async function add(name: string, kind: "white" | "black") {
    try { await api("/api/lists", { json: { name, kind } }); toast("success", `${name} added to the ${kind}list.`); load(); }
    catch (e) { toast("error", (e as Error).message); }
  }
  const total = procs.reduce((a, p) => a + p.ramMB, 0);
  const pausable = rows.filter((r) => r.c.cls === "recommend-pause");

  return (
    <div>
      <PageHeader title="Background Processes" sub="Review what is running and why Nexus would or would not touch it. Nexus gives recommendations only: it never ends unknown processes, never picks processes by CPU usage alone, and protects essential Windows, driver and security processes.">
        <button className="btn" onClick={async () => { try { await downloadScript({ kind: "inventory" }); toast("info", "Run nexus-inventory.ps1: it only reads information."); } catch (e) { toast("error", (e as Error).message); } }}>⤓ Get snapshot script</button>
        <ImportReport endpoint="/api/inventory" label="Import snapshot" onDone={load} />
      </PageHeader>

      {!procs.length ? (
        <Empty title="No process snapshot yet">Download and run the read-only snapshot script, then it reports your running processes here (name, PID, CPU, RAM, publisher, path). A web page cannot list processes on your PC by itself.</Empty>
      ) : (
        <>
          <div className="mb-4 grid gap-4 sm:grid-cols-3">
            <Card className="p-4"><div className="muted text-[11px] uppercase tracking-wider">Processes</div><div className="mt-1 text-[24px] font-semibold">{procs.length}</div><div className="muted text-[12px]">captured {timeAgo(at)}</div></Card>
            <Card className="p-4"><div className="muted text-[11px] uppercase tracking-wider">Working set (listed)</div><div className="mt-1 text-[24px] font-semibold">{(total / 1024).toFixed(1)} GB</div></Card>
            <Card className="p-4"><div className="muted text-[11px] uppercase tracking-wider">Optional apps you could pause</div><div className="mt-1 text-[24px] font-semibold">{pausable.length}</div><div className="muted truncate text-[12px]">{pausable.slice(0, 4).map((p) => p.name).join(", ") || "none running"}</div></Card>
          </div>
          <div className="mb-3 flex flex-wrap gap-2">
            <input className="input !w-[260px]" placeholder="Search name, publisher, path, PID…" value={q} onChange={(e) => setQ(e.target.value)} />
            <select className="input !w-auto" value={filter} onChange={(e) => setFilter(e.target.value)}><option value="all">All</option>{Object.entries(CLS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select>
            <select className="input !w-auto" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}><option value="ramMB">Sort: RAM</option><option value="cpu">Sort: CPU</option><option value="name">Sort: Name</option></select>
          </div>
          <Card className="overflow-hidden"><div className="max-h-[640px] overflow-auto">
            <table className="tbl"><thead><tr><th>Process</th><th>PID</th><th>CPU</th><th>RAM</th><th>GPU</th><th>Publisher</th><th>Status</th><th>Actions</th></tr></thead><tbody>
              {rows.map((p) => (
                <tr key={p.pid}>
                  <td><b>{p.name}</b><div className="muted code max-w-[280px] truncate" title={p.path ?? ""}>{p.path ?? "path unavailable (needs admin)"}</div></td>
                  <td className="code">{p.pid}</td><td>{p.cpu}%</td><td>{p.ramMB} MB</td><td>{p.gpu != null ? `${p.gpu}%` : <span className="muted">—</span>}</td>
                  <td className="max-w-[160px] truncate">{p.publisher ?? <span className="muted">unknown</span>}</td>
                  <td><span className={`badge ${CLS[p.c.cls].cls}`} title={p.c.reason}>{CLS[p.c.cls].label}</span></td>
                  <td>{!["critical", "whitelisted", "game"].includes(p.c.cls) ? <div className="flex gap-1"><button className="btn btn-sm" onClick={() => add(p.name, "white")}>Whitelist</button><button className="btn btn-sm" onClick={() => add(p.name, "black")}>Blacklist</button></div> : <span className="muted text-[11px]">{p.c.cls === "critical" ? "never touched" : "protected"}</span>}</td>
                </tr>
              ))}
            </tbody></table>
          </div></Card>
          <p className="muted mt-3 text-[12px]">GPU % per process is read from Windows GPU-engine counters when available. Hover a status for the reason. Unknown processes are listed for your review only and are never touched.</p>
        </>
      )}
    </div>
  );
}
