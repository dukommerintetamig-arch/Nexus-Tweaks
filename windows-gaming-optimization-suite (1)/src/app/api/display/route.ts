import { db } from "@/db";
import { displayPresets } from "@/db/schema";
import { and, eq } from "drizzle-orm";
import { ensureReady, err, getSetting, logHistory } from "@/lib/server";
import { DISPLAY_CAPS, type DisplayVals } from "@/lib/games";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await ensureReady();
    const presets = await db.select().from(displayPresets).orderBy(displayPresets.id);
    const runtime = await getSetting<{ applied: string | null; at?: string }>("runtime-display", { applied: null });
    return Response.json({ presets, runtime, caps: DISPLAY_CAPS });
  } catch (e) {
    return err(e);
  }
}

export async function POST(req: Request) {
  try {
    await ensureReady();
    const b = (await req.json()) as { game: string; name: string; values: DisplayVals };
    const name = String(b.name ?? "").trim().slice(0, 40);
    if (!name || !b.game) return err(new Error("Choose a game and enter a preset name."), 400);
    await db.insert(displayPresets).values({ game: b.game, name, values: b.values, builtin: false });
    await logHistory("display", `Saved preset ${b.game} / ${name}`);
    return Response.json({ ok: true });
  } catch (e) {
    return err(e);
  }
}

export async function DELETE(req: Request) {
  try {
    await ensureReady();
    const id = Number(new URL(req.url).searchParams.get("id"));
    await db.delete(displayPresets).where(and(eq(displayPresets.id, id), eq(displayPresets.builtin, false)));
    return Response.json({ ok: true });
  } catch (e) {
    return err(e);
  }
}
