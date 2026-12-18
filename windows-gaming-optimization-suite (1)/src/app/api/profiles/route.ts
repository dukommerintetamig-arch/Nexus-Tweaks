import { db } from "@/db";
import { profiles, tweakStates, snapshots } from "@/db/schema";
import { eq, inArray, sql } from "drizzle-orm";
import { ensureReady, err, logHistory, notify, setSetting } from "@/lib/server";
import { DEFAULT_PROFILES, type ProfileData, GM_MODES } from "@/lib/games";
import { TWEAK_MAP } from "@/lib/tweaks";
import { validateTweak } from "@/lib/safety";
import { buildSnapshot } from "@/lib/snapshot";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await ensureReady();
    const rows = await db.select().from(profiles).orderBy(profiles.id);
    return Response.json({ profiles: rows });
  } catch (e) {
    return err(e);
  }
}

type Body = { action: "activate" | "duplicate" | "reset" | "save" | "delete" | "auto"; slug: string; data?: ProfileData; name?: string; value?: boolean };

export async function POST(req: Request) {
  try {
    await ensureReady();
    const b = (await req.json()) as Body;
    const [p] = await db.select().from(profiles).where(eq(profiles.slug, b.slug));
    if (!p) return err(new Error("Profile not found."), 404);

    if (b.action === "activate") {
      const data = p.data as ProfileData;
      const ids = data.tweaks.filter((id) => TWEAK_MAP[id] && !TWEAK_MAP[id].experimental && validateTweak(TWEAK_MAP[id]).length === 0);
      if (data.network.enabled) for (const id of data.network.tweaks) if (TWEAK_MAP[id] && !TWEAK_MAP[id].experimental && !ids.includes(id)) ids.push(id);
      const snap = await buildSnapshot();
      await db.insert(snapshots).values({ name: `Auto - before activating ${p.name}`, auto: true, data: snap, size: JSON.stringify(snap).length });
      const st = await db.select().from(tweakStates).where(inArray(tweakStates.tweakId, ids));
      const have = new Set(st.filter((s) => ["applied", "pending-apply"].includes(s.status)).map((s) => s.tweakId));
      let queued = 0;
      for (const id of ids) {
        if (have.has(id)) continue;
        await db.insert(tweakStates).values({ tweakId: id, status: "pending-apply" }).onConflictDoUpdate({ target: tweakStates.tweakId, set: { status: "pending-apply", verified: false, updatedAt: new Date() } });
        queued++;
      }
      await db.update(profiles).set({ active: false });
      await db.update(profiles).set({ active: true }).where(eq(profiles.slug, b.slug));
      await setSetting("gamemode", { mode: data.background.mode, actions: data.background.actions.length ? data.background.actions : [...GM_MODES[data.background.mode].actions] });
      await logHistory("profile", `Activated ${p.name}`, `${queued} optimization(s) queued`);
      await notify(`Profile ${p.name} activated`, `${queued} optimization(s) queued (${ids.length - queued} already applied/queued). Game config files are never edited by Nexus.`, "success");
      return Response.json({ ok: true, message: `${p.name} activated: ${queued} optimization(s) queued. Generate the script on the Optimizations page to apply them. Gamemode config updated.` });
    }
    if (b.action === "duplicate") {
      const slug = `${p.slug}-copy-${Date.now().toString(36)}`;
      await db.insert(profiles).values({ slug, game: p.game, name: `${p.name} (copy)`, data: p.data, builtin: false, baseSlug: p.baseSlug ?? p.slug });
      await logHistory("profile", `Duplicated ${p.name}`);
      return Response.json({ ok: true, message: "Profile duplicated." });
    }
    if (b.action === "reset") {
      const base = DEFAULT_PROFILES.find((d) => d.slug === (p.baseSlug ?? p.slug));
      if (!base) return err(new Error("No factory defaults exist for this profile."), 400);
      await db.update(profiles).set({ data: base.data }).where(eq(profiles.slug, b.slug));
      await logHistory("profile", `Reset ${p.name} to factory defaults`);
      return Response.json({ ok: true, message: "Profile reset to factory defaults." });
    }
    if (b.action === "save") {
      if (!b.data) return err(new Error("Nothing to save."), 400);
      const bad = b.data.tweaks.filter((id) => !TWEAK_MAP[id]);
      if (bad.length) return err(new Error(`Unknown optimization ids: ${bad.join(", ")}`), 400);
      await db.update(profiles).set({ data: b.data, name: b.name?.trim() || p.name }).where(eq(profiles.slug, b.slug));
      await logHistory("profile", `Saved ${p.name}`);
      return Response.json({ ok: true, message: "Profile saved." });
    }
    if (b.action === "delete") {
      if (p.builtin) return err(new Error("Built-in profiles cannot be deleted. Use Reset instead."), 400);
      await db.delete(profiles).where(eq(profiles.slug, b.slug));
      return Response.json({ ok: true, message: "Profile deleted." });
    }
    if (b.action === "auto") {
      await db.update(profiles).set({ autoActivate: !!b.value }).where(eq(profiles.slug, b.slug));
      void sql;
      return Response.json({ ok: true, message: b.value ? "Auto-activation on game launch enabled. Install the Gamemode agent so it can watch for the game." : "Auto-activation disabled." });
    }
    return err(new Error("Unknown action"), 400);
  } catch (e) {
    return err(e);
  }
}
