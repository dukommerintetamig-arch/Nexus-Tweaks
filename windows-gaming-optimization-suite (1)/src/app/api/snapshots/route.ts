import { db } from "@/db";
import { snapshots } from "@/db/schema";
import { desc, eq } from "drizzle-orm";
import { ensureReady, err, logHistory, notify } from "@/lib/server";
import { applySnapshot, buildSnapshot, type SnapshotData } from "@/lib/snapshot";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    await ensureReady();
    const id = new URL(req.url).searchParams.get("id");
    if (id) {
      const [s] = await db.select().from(snapshots).where(eq(snapshots.id, Number(id)));
      if (!s) return err(new Error("Backup not found."), 404);
      return Response.json({ name: s.name, data: s.data });
    }
    const rows = await db.select({ id: snapshots.id, name: snapshots.name, auto: snapshots.auto, createdAt: snapshots.createdAt, size: snapshots.size }).from(snapshots).orderBy(desc(snapshots.id));
    return Response.json({ snapshots: rows });
  } catch (e) {
    return err(e);
  }
}

export async function POST(req: Request) {
  try {
    await ensureReady();
    const b = (await req.json()) as { action: "create" | "restore" | "import" | "export-current"; name?: string; id?: number; data?: SnapshotData };
    if (b.action === "create") {
      const data = await buildSnapshot();
      await db.insert(snapshots).values({ name: b.name?.trim() || `Backup ${new Date().toLocaleString()}`, auto: false, data, size: JSON.stringify(data).length });
      await logHistory("backup", "Backup created", b.name ?? "");
      return Response.json({ ok: true, message: "Backup created." });
    }
    if (b.action === "export-current") return Response.json({ data: await buildSnapshot() });
    if (b.action === "import") {
      const d = b.data;
      if (!d || d.version !== 1 || !Array.isArray(d.tweakStates)) return err(new Error("This file is not a Nexus backup."), 400);
      await db.insert(snapshots).values({ name: `Imported ${new Date().toLocaleString()}`, auto: false, data: d, size: JSON.stringify(d).length });
      await logHistory("backup", "Backup imported");
      return Response.json({ ok: true, message: "Backup imported. You can now restore it from the list." });
    }
    if (b.action === "restore") {
      const [s] = await db.select().from(snapshots).where(eq(snapshots.id, Number(b.id)));
      if (!s) return err(new Error("Backup not found."), 404);
      const pre = await buildSnapshot();
      await db.insert(snapshots).values({ name: `Auto - before restoring "${s.name}"`, auto: true, data: pre, size: JSON.stringify(pre).length });
      await applySnapshot(s.data as SnapshotData);
      await logHistory("backup", `Restored console state from "${s.name}"`);
      await notify("Console state restored", "Recorded statuses were restored from the backup. They describe what the console last knew - run Verify on your PC to confirm the actual settings.", "warning");
      return Response.json({ ok: true, message: "Console state restored. This restores the console's records only; run 'Verify' on the PC to confirm real settings." });
    }
    return err(new Error("Unknown action"), 400);
  } catch (e) {
    return err(e);
  }
}

export async function DELETE(req: Request) {
  try {
    await ensureReady();
    const id = Number(new URL(req.url).searchParams.get("id"));
    await db.delete(snapshots).where(eq(snapshots.id, id));
    return Response.json({ ok: true });
  } catch (e) {
    return err(e);
  }
}
