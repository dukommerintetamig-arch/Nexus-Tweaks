import { db } from "@/db";
import { tweakStates, inventory } from "@/db/schema";
import { eq } from "drizzle-orm";
import { TWEAK_MAP } from "@/lib/tweaks";
import { ensureReady, err, logHistory, notify, setSetting, getSetting } from "@/lib/server";

export const dynamic = "force-dynamic";

type TweakResult = { id: string; action: "Apply" | "Undo" | "Verify"; ok: boolean; verified: boolean; error?: string | null; original?: unknown };

/** Receives reports from the Nexus PowerShell agent (or pasted by the user). */
export async function POST(req: Request) {
  try {
    await ensureReady();
    const text = await req.text();
    let r: Record<string, unknown>;
    try { r = JSON.parse(text.replace(/^\uFEFF/, "")); } catch { return err(new Error("This is not valid JSON. Paste the full report the script produced."), 400); }
    const agent = r.agent;

    if (agent === "tweaks") {
      const results = (r.results as TweakResult[] | undefined) ?? [];
      if (!Array.isArray(results) || !results.length) return err(new Error("The report contains no results."), 400);
      let okN = 0, failN = 0, unknown = 0;
      for (const x of results) {
        const tw = TWEAK_MAP[x.id];
        if (!tw) { unknown++; continue; }
        const action = x.action;
        const good = x.ok === true && x.verified === true;
        if (good) okN++; else failN++;
        const now = new Date();
        let status = "failed", verified = false, note: string | null = x.error ?? null, original: unknown = x.original ?? null, appliedAt: Date | null = null;
        if (action === "Apply") {
          if (good) { status = "applied"; verified = true; note = null; appliedAt = now; }
        } else if (action === "Undo") {
          if (good) { status = "reverted"; verified = true; note = null; original = null; }
        } else {
          if (good) { status = "applied"; verified = true; note = null; appliedAt = now; }
          else { status = "failed"; note = x.error ?? "Verification: the current value does not match this optimization."; }
        }
        await db.insert(tweakStates).values({ tweakId: x.id, status, verified, original: original as object | null, note, appliedAt })
          .onConflictDoUpdate({ target: tweakStates.tweakId, set: { status, verified, original: original as object | null, note, appliedAt: appliedAt ?? undefined, updatedAt: now } });
        await logHistory(action.toLowerCase(), tw.name, good ? "Verified on the PC" : (x.error ?? "Not verified"), good);
      }
      const act = String(results[0].action);
      await notify(`${act}: ${okN} verified, ${failN} failed`, failN ? "Open the Optimizations page to see the error for each failed item." : "All changes were verified by read-back on your PC.", failN ? "warning" : "success");
      return Response.json({ ok: true, message: `Imported ${results.length} result(s): ${okN} verified, ${failN} failed${unknown ? `, ${unknown} unknown id(s) ignored` : ""}.` });
    }

    if (agent === "gamemode") {
      const prev = await getSetting<Record<string, unknown>>("runtime-gamemode", {});
      const action = String(r.action);
      const next = { ...prev, lastAction: action, at: r.at, host: r.host, detail: r.detail };
      if (action === "activate") Object.assign(next, { active: true, paused: r.paused ?? 0, failed: [] });
      if (action === "restore") Object.assign(next, { active: r.ok ? false : true, failed: r.failed ?? [], restoreVerified: !!r.verified });
      if (action === "install") Object.assign(next, { autostart: true });
      if (action === "uninstall") Object.assign(next, { autostart: false, active: false });
      await setSetting("runtime-gamemode", next);
      await logHistory("gamemode", action, String(r.detail ?? ""), r.ok !== false);
      await notify(`Gamemode ${action}`, action === "restore" ? (r.ok ? "Everything was restored and verified." : `Restore incomplete: ${(r.failed as string[] | undefined)?.join(", ")}`) : String(r.detail ?? ""), r.ok === false ? "warning" : "success");
      return Response.json({ ok: true, message: `Gamemode report imported (${action}).` });
    }

    if (agent === "startup") {
      const results = (r.results as { name: string; hive: string; kind: string; ok: boolean; enabled: boolean | null; error?: string }[]) ?? [];
      const inv = await db.select().from(inventory).where(eq(inventory.kind, "startup"));
      if (inv.length) {
        const data = inv[0].data as { name: string; hive: string; kind: string; enabled: boolean }[];
        for (const x of results) if (x.ok) for (const d of data) if (d.name === x.name && d.hive === x.hive && d.kind === x.kind && x.enabled !== null) d.enabled = x.enabled;
        await db.update(inventory).set({ data }).where(eq(inventory.kind, "startup"));
      }
      for (const x of results) await logHistory("startup", x.name, x.ok ? `${r.action} verified` : (x.error ?? "failed"), x.ok);
      return Response.json({ ok: true, message: `Startup report imported (${results.filter((x) => x.ok).length}/${results.length} succeeded).` });
    }

    if (agent === "display") {
      const ok = r.ok === true;
      if (ok) await setSetting("runtime-display", { applied: r.action === "apply" ? r.label : null, at: r.at });
      await logHistory("display", `${r.action}: ${r.label ?? ""}`, ok ? "Verified by read-back" : String(r.error ?? "failed"), ok);
      await notify(ok ? "Display settings " + r.action : "Display change failed", ok ? "Verified by reading the gamma ramp back." : String(r.error ?? ""), ok ? "success" : "error");
      return Response.json({ ok: true, message: ok ? "Display report imported." : `The display change failed: ${r.error}` });
    }

    return err(new Error("Unknown report type. Expected output from a Nexus script."), 400);
  } catch (e) {
    return err(e);
  }
}
