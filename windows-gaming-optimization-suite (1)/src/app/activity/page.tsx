"use client";

import { useCallback, useEffect, useState } from "react";
import { api, useConfirm, useToast } from "@/components/providers";
import { Card, PageHeader, timeAgo } from "@/components/ui";

type H = { id: number; at: string; kind: string; subject: string; detail: string; ok: boolean };
type N = { id: number; at: string; title: string; body: string; level: string; read: boolean };

export default function Activity() {
  const [h, setH] = useState<H[]>([]); const [n, setN] = useState<N[]>([]); const [kind, setKind] = useState("all");
  const toast = useToast(); const confirm = useConfirm();
  const load = useCallback(async () => { try { const r = await api<{ history: H[]; notifications: N[] }>("/api/history"); setH(r.history); setN(r.notifications); } catch (e) { toast("error", (e as Error).message); } }, [toast]);
  useEffect(() => { load(); }, [load]);
  const act = async (action: string, ask?: string) => { if (ask && !(await confirm({ title: ask, danger: true, confirm: "Clear", body: "This cannot be undone." }))) return; await api("/api/history", { json: { action } }); load(); };
  const kinds = ["all", ...new Set(h.map((x) => x.kind))];
  const dot = (l: string) => (l === "error" ? "#f87171" : l === "warning" ? "#fbbf24" : l === "success" ? "#4ade80" : "var(--c-primary)");
  return (
    <div>
      <PageHeader title="History & Notifications" sub="Every queued, applied, verified, failed or restored change is recorded here, with the real outcome." />
      <div className="grid gap-5 lg:grid-cols-[1fr_1.4fr]">
        <Card className="p-5">
          <div className="mb-3 flex items-center justify-between"><div className="text-[15px] font-semibold">Notification center</div><div className="flex gap-2"><button className="btn btn-sm" onClick={() => act("read-all")}>Mark read</button><button className="btn btn-sm" onClick={() => act("clear-notifications", "Clear all notifications?")}>Clear</button></div></div>
          <div className="max-h-[560px] space-y-2 overflow-auto pr-1">
            {n.length === 0 && <p className="muted text-[12.5px]">No notifications.</p>}
            {n.map((x) => <div key={x.id} className="rounded-xl p-3 text-[12.5px]" style={{ background: "rgb(0 0 0 / .2)", opacity: x.read ? 0.7 : 1 }}><div className="flex items-center gap-2"><i className="h-2 w-2 shrink-0 rounded-full" style={{ background: dot(x.level) }} /><b className="flex-1">{x.title}</b><span className="muted text-[11px]">{timeAgo(x.at)}</span></div>{x.body && <div className="muted mt-1 leading-snug">{x.body}</div>}</div>)}
          </div>
        </Card>
        <Card className="p-5">
          <div className="mb-3 flex items-center justify-between gap-2"><div className="text-[15px] font-semibold">Optimization history</div><div className="flex gap-2"><select className="input !w-auto !py-1" value={kind} onChange={(e) => setKind(e.target.value)}>{kinds.map((k) => <option key={k}>{k}</option>)}</select><button className="btn btn-sm" onClick={() => act("clear-history", "Clear all history?")}>Clear</button></div></div>
          <div className="max-h-[560px] overflow-auto"><table className="tbl"><thead><tr><th>When</th><th>Type</th><th>Event</th><th>Result</th></tr></thead><tbody>
            {h.filter((x) => kind === "all" || x.kind === kind).map((x) => <tr key={x.id}><td className="muted whitespace-nowrap">{new Date(x.at).toLocaleString()}</td><td><span className="badge badge-mute">{x.kind}</span></td><td><b>{x.subject}</b>{x.detail && <div className="muted text-[11.5px]">{x.detail}</div>}</td><td><span className={`badge ${x.ok ? "badge-low" : "badge-high"}`}>{x.ok ? "OK" : "Failed"}</span></td></tr>)}
          </tbody></table>{h.length === 0 && <p className="muted py-6 text-center text-[12.5px]">Nothing recorded yet.</p>}</div>
        </Card>
      </div>
    </div>
  );
}
