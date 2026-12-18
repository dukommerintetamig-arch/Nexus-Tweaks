import { db } from "@/db";
import { inventory } from "@/db/schema";
import { ensureReady, err, logHistory, notify } from "@/lib/server";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await ensureReady();
    const rows = await db.select().from(inventory);
    const out: Record<string, { data: unknown; capturedAt: Date }> = {};
    for (const r of rows) out[r.kind] = { data: r.data, capturedAt: r.capturedAt };
    return Response.json(out);
  } catch (e) {
    return err(e);
  }
}

export async function POST(req: Request) {
  try {
    await ensureReady();
    const text = await req.text();
    let b: { agent?: string; system?: unknown; processes?: unknown; startup?: unknown };
    try { b = JSON.parse(text.replace(/^\uFEFF/, "")); } catch { return err(new Error("This is not valid JSON. Paste the complete output of nexus-inventory.ps1."), 400); }
    if (b.agent !== "inventory" || !b.system) return err(new Error("This does not look like a Nexus inventory report."), 400);
    const now = new Date();
    const put = async (kind: string, data: unknown) =>
      db.insert(inventory).values({ kind, data: data as object, capturedAt: now }).onConflictDoUpdate({ target: inventory.kind, set: { data: data as object, capturedAt: now } });
    await put("system", b.system);
    await put("processes", Array.isArray(b.processes) ? b.processes : []);
    await put("startup", Array.isArray(b.startup) ? b.startup : []);
    await logHistory("inventory", "System snapshot imported", `${(b.processes as unknown[] | undefined)?.length ?? 0} processes`);
    await notify("System snapshot updated", "Dashboard, Processes and Startup now show data captured from your PC.", "success");
    return Response.json({ ok: true, message: "Snapshot imported." });
  } catch (e) {
    return err(e);
  }
}
