import { db } from "@/db";
import { tweakStates, snapshots } from "@/db/schema";
import { inArray, sql } from "drizzle-orm";
import { TWEAKS, TWEAK_MAP, describeOps, CATEGORIES } from "@/lib/tweaks";
import { validateTweak } from "@/lib/safety";
import { ensureReady, err, logHistory, notify } from "@/lib/server";
import { buildSnapshot } from "@/lib/snapshot";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await ensureReady();
    const states = await db.select().from(tweakStates);
    const map = new Map(states.map((s) => [s.tweakId, s]));
    const items = TWEAKS.map((t) => {
      const s = map.get(t.id);
      return { ...t, details: describeOps(t), status: s?.status ?? "default", verified: s?.verified ?? false, note: s?.note ?? null, appliedAt: s?.appliedAt ?? null, hasBackup: !!s?.original, original: s?.original ?? null };
    });
    return Response.json({ items, categories: CATEGORIES });
  } catch (e) {
    return err(e);
  }
}

type Body = { action: "apply" | "undo" | "recommended" | "reset-category" | "restore-all" | "cancel"; ids?: string[]; category?: string };

export async function POST(req: Request) {
  try {
    await ensureReady();
    const b = (await req.json()) as Body;
    const states = await db.select().from(tweakStates);
    const st = new Map(states.map((s) => [s.tweakId, s]));
    let targets: string[] = [];
    let setStatus: "pending-apply" | "pending-undo" = "pending-apply";
    switch (b.action) {
      case "apply": targets = b.ids ?? []; break;
      case "recommended": targets = TWEAKS.filter((t) => t.recommended).map((t) => t.id); break;
      case "undo": targets = b.ids ?? []; setStatus = "pending-undo"; break;
      case "reset-category": targets = TWEAKS.filter((t) => t.cat === b.category).map((t) => t.id); setStatus = "pending-undo"; break;
      case "restore-all": targets = TWEAKS.map((t) => t.id); setStatus = "pending-undo"; break;
      case "cancel": targets = b.ids ?? []; break;
      default: return err(new Error("Unknown action"), 400);
    }
    targets = targets.filter((id) => TWEAK_MAP[id]);
    if (!targets.length) return Response.json({ changed: 0, skipped: 0, message: "No optimizations selected." });

    if (b.action === "cancel") {
      const del = targets.filter((id) => ["pending-apply", "pending-undo"].includes(st.get(id)?.status ?? ""));
      if (del.length) await db.delete(tweakStates).where(inArray(tweakStates.tweakId, del));
      return Response.json({ changed: del.length, skipped: targets.length - del.length, message: `Removed ${del.length} from the queue.` });
    }

    let changed = 0, skipped = 0;
    const problems: string[] = [];
    // Automatic pre-optimization snapshot of console state (the agent separately backs up original PC values).
    if (setStatus === "pending-apply") {
      const data = await buildSnapshot();
      await db.insert(snapshots).values({ name: `Auto - before ${b.action} (${targets.length})`, auto: true, data, size: JSON.stringify(data).length });
      await db.execute(sql`delete from snapshots where auto = true and id not in (select id from snapshots where auto = true order by id desc limit 20)`);
    }
    for (const id of targets) {
      const tw = TWEAK_MAP[id];
      const cur = st.get(id)?.status ?? "default";
      if (setStatus === "pending-apply") {
        const errs = validateTweak(tw);
        if (errs.length) { problems.push(`${tw.name}: ${errs[0]}`); skipped++; continue; }
        if (cur === "applied" || cur === "pending-apply") { skipped++; continue; }
      } else {
        if (cur === "pending-apply") { await db.delete(tweakStates).where(inArray(tweakStates.tweakId, [id])); changed++; continue; }
        if (!["applied", "failed", "pending-undo"].includes(cur)) { skipped++; continue; }
        if (cur === "pending-undo") { skipped++; continue; }
      }
      await db.insert(tweakStates).values({ tweakId: id, status: setStatus, verified: false })
        .onConflictDoUpdate({ target: tweakStates.tweakId, set: { status: setStatus, verified: false, updatedAt: new Date() } });
      changed++;
    }
    const verb = setStatus === "pending-apply" ? "queued to apply" : "queued to undo";
    await logHistory("queue", `${changed} optimization(s) ${verb}`, b.category ? `Category ${b.category}` : targets.slice(0, 8).join(", "));
    if (changed) await notify(`${changed} optimization(s) ${verb}`, "Generate the script on the Optimizations page and run it on your PC. Status becomes 'Applied' only after the agent verifies it.", "info");
    return Response.json({ changed, skipped, problems, message: `${changed} ${verb}${skipped ? `, ${skipped} skipped (already in that state or not applicable)` : ""}.` });
  } catch (e) {
    return err(e);
  }
}
