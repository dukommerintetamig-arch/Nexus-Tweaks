import { db } from "@/db";
import { themes } from "@/db/schema";
import { and, eq } from "drizzle-orm";
import { ensureReady, err, getSetting, setSetting, logHistory } from "@/lib/server";
import { BUILTIN_THEMES, validTheme, type ThemeColors } from "@/lib/themes";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await ensureReady();
    const list = await db.select().from(themes).orderBy(themes.id);
    const active = await getSetting<{ name: string; colors?: ThemeColors }>("theme", { name: "Midnight" });
    const colors = active.colors ?? (list.find((t) => t.name === active.name)?.colors as ThemeColors | undefined) ?? BUILTIN_THEMES.Midnight;
    return Response.json({ themes: list, active: { name: active.name, colors } });
  } catch (e) {
    return err(e);
  }
}

/** POST { name, colors } saves a custom theme. */
export async function POST(req: Request) {
  try {
    await ensureReady();
    const b = (await req.json()) as { name: string; colors: unknown };
    const name = String(b.name ?? "").trim().slice(0, 40);
    if (!name) return err(new Error("Give the theme a name."), 400);
    if (!validTheme(b.colors)) return err(new Error("The theme has invalid colors. Use HEX values like #7c8cff."), 400);
    const ex = await db.select().from(themes).where(eq(themes.name, name));
    if (ex.length && ex[0].builtin) return err(new Error("Built-in themes cannot be overwritten. Choose another name."), 400);
    await db.insert(themes).values({ name, colors: b.colors, builtin: false }).onConflictDoUpdate({ target: themes.name, set: { colors: b.colors } });
    await logHistory("theme", `Saved theme ${name}`);
    return Response.json({ ok: true });
  } catch (e) {
    return err(e);
  }
}

/** PUT { name, colors? } sets the active theme. */
export async function PUT(req: Request) {
  try {
    await ensureReady();
    const b = (await req.json()) as { name: string; colors?: unknown };
    if (b.colors !== undefined && !validTheme(b.colors)) return err(new Error("Invalid theme colors."), 400);
    await setSetting("theme", { name: b.name, colors: b.colors });
    return Response.json({ ok: true });
  } catch (e) {
    return err(e);
  }
}

export async function DELETE(req: Request) {
  try {
    await ensureReady();
    const id = Number(new URL(req.url).searchParams.get("id"));
    await db.delete(themes).where(and(eq(themes.id, id), eq(themes.builtin, false)));
    return Response.json({ ok: true });
  } catch (e) {
    return err(e);
  }
}
