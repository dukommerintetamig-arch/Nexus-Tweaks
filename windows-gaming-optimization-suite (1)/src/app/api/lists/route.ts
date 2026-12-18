import { db } from "@/db";
import { processLists } from "@/db/schema";
import { and, eq } from "drizzle-orm";
import { ensureReady, err, logHistory } from "@/lib/server";
import { CRITICAL_PROCESSES } from "@/lib/safety";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await ensureReady();
    return Response.json({ lists: await db.select().from(processLists).orderBy(processLists.id), critical: CRITICAL_PROCESSES });
  } catch (e) {
    return err(e);
  }
}

export async function POST(req: Request) {
  try {
    await ensureReady();
    const b = (await req.json()) as { name: string; kind: "white" | "black"; label?: string };
    let name = String(b.name ?? "").trim().toLowerCase();
    if (!name || name.length > 80 || /[\\/:*?"<>|]/.test(name)) return err(new Error("Enter a process file name such as 'obs64.exe' (no paths)."), 400);
    if (!name.includes(".")) name += ".exe";
    if (!["white", "black"].includes(b.kind)) return err(new Error("Invalid list."), 400);
    if (b.kind === "black" && CRITICAL_PROCESSES.includes(name)) return err(new Error(`${name} is a protected Windows/security/driver process and can never be blacklisted.`), 400);
    const all = await db.select().from(processLists);
    if (b.kind === "black" && all.some((l) => l.kind === "white" && l.name === name)) return err(new Error(`${name} is on your whitelist. Remove it from the whitelist first (whitelist always wins).`), 400);
    if (all.some((l) => l.kind === b.kind && l.name === name)) return err(new Error(`${name} is already on that list.`), 400);
    await db.insert(processLists).values({ name, kind: b.kind, label: b.label?.trim() || "", builtin: false });
    await logHistory("list", `${name} added to ${b.kind}list`);
    return Response.json({ ok: true });
  } catch (e) {
    return err(e);
  }
}

export async function DELETE(req: Request) {
  try {
    await ensureReady();
    const id = Number(new URL(req.url).searchParams.get("id"));
    const [row] = await db.select().from(processLists).where(eq(processLists.id, id));
    if (!row) return err(new Error("Entry not found."), 404);
    if (row.builtin) return err(new Error("Default whitelist entries are protected and cannot be removed."), 400);
    await db.delete(processLists).where(and(eq(processLists.id, id), eq(processLists.builtin, false)));
    return Response.json({ ok: true });
  } catch (e) {
    return err(e);
  }
}
