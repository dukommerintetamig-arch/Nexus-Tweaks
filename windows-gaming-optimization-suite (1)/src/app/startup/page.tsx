"use client";

import { useCallback, useEffect, useState } from "react";
import { api, useConfirm, useToast } from "@/components/providers";
import { Card, Empty, ImportReport, PageHeader, downloadScript, timeAgo } from "@/components/ui";
import { defaultWhitelistNames } from "@/lib/safety";

type Item = { name: string; command: string; location: string; hive: string; kind: string; enabled: boolean; publisher: string | null; path: string | null };

const HIGH = ["teams", "onedrive", "adobe", "creative cloud", "skype", "zoom", "dropbox", "googledrive", "icloud", "itunes", "javaupdate", "cortana", "yourphone", "phone"];
const MED = ["discord", "spotify", "steam", "epic", "battle.net", "origin", "uplay", "ubisoft", "ea ", "nvidia", "razer", "corsair", "logitech", "lghub", "msi", "icue", "wallpaper"];
function impact(i: Item) {
  const s = `${i.name} ${i.path ?? ""}`.toLowerCase();
  if (HIGH.some((h) => s.includes(h))) return { l: "High", c: "badge-high" };
  if (MED.some((h) => s.includes(h))) return { l: "Medium", c: "badge-med" };
  return { l: "Low", c: "badge-low" };
}

export default function Startup() {
  const [items, setItems] = useState<Item[]>([]);
  const [at, setAt] = useState<string | null>(null);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [loc, setLoc] = useState<string | null>(null);
  const toast = useToast(); const confirm = useConfirm();
  const key = (i: Item) => `${i.hive}|${i.kind}|${i.name}`;

  const load = useCallback(async () => {
    try { const r = await api<Record<string, { data: Item[]; capturedAt: string }>>("/api/inventory"); setItems((r.startup?.data as Item[]) ?? []); setAt(r.startup?.capturedAt ?? null); }
    catch (e) { toast("error", (e as Error).message); }
  }, [toast]);
  useEffect(() => { load(); }, [load]);

  const wl = defaultWhitelistNames();
  const gaming = (i: Item) => wl.some((w) => `${i.name} ${i.path ?? ""}`.toLowerCase().includes(w.replace(".exe", "")));

  async function run(action: "Disable" | "Enable" | "Restore", list: Item[]) {
    if (!list.length) return toast("info", "Select at least one startup entry.");
    if (action === "Disable") {
      const g = list.filter(gaming);
      const ok = await confirm({ title: `Disable ${list.length} startup item(s)?`, confirm: "Download script", body: <div><p>Entries are only marked disabled in Windows' own StartupApproved list (the same switch Task Manager uses). Nothing is deleted, and the previous state is saved so you can restore it.</p>{g.length > 0 && <p className="mt-2" style={{ color: "#fde68a" }}>Includes gaming apps: {g.map((x) => x.name).join(", ")}. They will not auto-start with Windows (they stay whitelisted for Gamemode).</p>}</div> });
      if (!ok) return;
    }
    try {
      const r = await downloadScript({ kind: "startup", action, items: list.map((i) => ({ name: i.name, hive: i.hive, kind: i.kind })) });
      toast("success", `${r.filename} downloaded. Run it in PowerShell${list.some((i) => i.hive === "HKLM") ? " as Administrator (machine-wide entries)" : ""}. The result is reported back and verified.`);
    } catch (e) { toast("error", (e as Error).message); }
  }

  const tog = (i: Item) => setSel((s) => { const n = new Set(s); n.has(key(i)) ? n.delete(key(i)) : n.add(key(i)); return n; });
  const chosen = items.filter((i) => sel.has(key(i)));

  return (
    <div>
      <PageHeader title="Startup Manager" sub="See what launches with Windows, its publisher and location, and disable or re-enable entries reversibly. Nexus never removes startup entries automatically; the impact column is a heuristic estimate, not a boot-time measurement.">
        <button className="btn" onClick={async () => { try { await downloadScript({ kind: "inventory" }); toast("info", "Run nexus-inventory.ps1 to list your startup entries."); } catch (e) { toast("error", (e as Error).message); } }}>⤓ Get snapshot script</button>
        <ImportReport endpoint="/api/inventory" label="Import snapshot" onDone={load} />
      </PageHeader>

      {!items.length ? (
        <Empty title="No startup data yet">Run the read-only snapshot script to list the Run-key startup entries (current user, all users, 32-bit) with their publisher and enabled state.</Empty>
      ) : (
        <>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <span className="muted text-[12px]">{items.length} entries · captured {timeAgo(at)} · {items.filter((i) => i.enabled).length} enabled</span>
            <div className="ml-auto flex gap-2">
              <button className="btn btn-sm" disabled={!chosen.length} onClick={() => run("Disable", chosen)}>Disable selected</button>
              <button className="btn btn-sm" disabled={!chosen.length} onClick={() => run("Enable", chosen)}>Enable selected</button>
              <button className="btn btn-sm" disabled={!chosen.length} onClick={() => run("Restore", chosen)}>Restore original state</button>
            </div>
          </div>
          <Card className="overflow-hidden"><table className="tbl"><thead><tr><th></th><th>Application</th><th>Publisher</th><th>Location</th><th>Est. impact</th><th>Status</th><th></th></tr></thead><tbody>
            {items.map((i) => {
              const im = impact(i);
              return (
                <tr key={key(i)}>
                  <td><input type="checkbox" checked={sel.has(key(i))} onChange={() => tog(i)} aria-label={`Select ${i.name}`} /></td>
                  <td><b>{i.name}</b> {gaming(i) && <span className="badge badge-low ml-1">Gaming app</span>}<div className="muted code max-w-[340px] truncate" title={i.command}>{i.command}</div></td>
                  <td>{i.publisher ?? <span className="muted">unknown</span>}</td>
                  <td>{i.location}</td>
                  <td><span className={`badge ${im.c}`}>{im.l}</span></td>
                  <td><span className={`badge ${i.enabled ? "badge-low" : "badge-mute"}`}>{i.enabled ? "Enabled" : "Disabled"}</span></td>
                  <td><button className="btn btn-sm" onClick={() => setLoc(loc === key(i) ? null : key(i))}>Location</button></td>
                </tr>
              );
            })}
          </tbody></table></Card>
          {loc && (() => { const i = items.find((x) => key(x) === loc); return i ? <Card className="mt-3 p-4 text-[12.5px]"><b>{i.name}</b><div className="code mt-2 break-all">{i.hive}:\Software\{i.kind === "Run32" ? "WOW6432Node\\" : ""}Microsoft\Windows\CurrentVersion\Run → {i.name}</div><div className="code mt-1 break-all">Switch: {i.hive}:\Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\{i.kind}</div><div className="muted mt-1 break-all">Executable: {i.path ?? "unknown"}</div></Card> : null; })()}
        </>
      )}
    </div>
  );
}
