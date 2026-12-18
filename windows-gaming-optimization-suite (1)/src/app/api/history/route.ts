import { db } from "@/db";
import { history, notifications } from "@/db/schema";
import { desc, eq } from "drizzle-orm";
import { ensureReady, err } from "@/lib/server";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await ensureReady();
    const [h, n] = await Promise.all([
      db.select().from(history).orderBy(desc(history.id)).limit(200),
      db.select().from(notifications).orderBy(desc(notifications.id)).limit(100),
    ]);
    return Response.json({ history: h, notifications: n, unread: n.filter((x) => !x.read).length });
  } catch (e) {
    return err(e);
  }
}

export async function POST(req: Request) {
  try {
    await ensureReady();
    const b = (await req.json()) as { action: "read-all" | "clear-notifications" | "clear-history" };
    if (b.action === "read-all") await db.update(notifications).set({ read: true }).where(eq(notifications.read, false));
    if (b.action === "clear-notifications") await db.delete(notifications);
    if (b.action === "clear-history") await db.delete(history);
    return Response.json({ ok: true });
  } catch (e) {
    return err(e);
  }
}
