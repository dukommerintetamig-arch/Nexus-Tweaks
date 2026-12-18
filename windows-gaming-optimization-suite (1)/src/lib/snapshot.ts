import { db } from "@/db";
import { tweakStates, profiles, themes, processLists, displayPresets, settings } from "@/db/schema";
import { eq, ne } from "drizzle-orm";

export type SnapshotData = {
  version: 1;
  createdAt: string;
  tweakStates: (typeof tweakStates.$inferSelect)[];
  profiles: (typeof profiles.$inferSelect)[];
  themes: { name: string; colors: unknown }[];
  lists: { name: string; kind: string; label: string }[];
  displayPresets: { game: string; name: string; values: unknown }[];
  settings: { key: string; value: unknown }[];
};

export async function buildSnapshot(): Promise<SnapshotData> {
  const [ts, pr, th, li, dp, se] = await Promise.all([
    db.select().from(tweakStates),
    db.select().from(profiles),
    db.select().from(themes).where(eq(themes.builtin, false)),
    db.select().from(processLists).where(eq(processLists.builtin, false)),
    db.select().from(displayPresets).where(eq(displayPresets.builtin, false)),
    db.select().from(settings),
  ]);
  return {
    version: 1, createdAt: new Date().toISOString(), tweakStates: ts, profiles: pr,
    themes: th.map((x) => ({ name: x.name, colors: x.colors })),
    lists: li.map((x) => ({ name: x.name, kind: x.kind, label: x.label })),
    displayPresets: dp.map((x) => ({ game: x.game, name: x.name, values: x.values })),
    settings: se.filter((s) => !s.key.startsWith("runtime-")),
  };
}

/** Replaces console state with the snapshot. Built-in themes/lists/presets are never removed. */
export async function applySnapshot(d: SnapshotData) {
  if (!d || d.version !== 1) throw new Error("This file is not a valid Nexus backup (unknown version).");
  await db.delete(tweakStates);
  for (const s of d.tweakStates ?? []) {
    await db.insert(tweakStates).values({ tweakId: s.tweakId, status: s.status, verified: s.verified, original: s.original, note: s.note, appliedAt: s.appliedAt ? new Date(s.appliedAt) : null });
  }
  for (const p of d.profiles ?? []) {
    await db.insert(profiles).values({ slug: p.slug, game: p.game, name: p.name, data: p.data, builtin: p.builtin, baseSlug: p.baseSlug, active: p.active, autoActivate: p.autoActivate })
      .onConflictDoUpdate({ target: profiles.slug, set: { name: p.name, data: p.data, active: p.active, autoActivate: p.autoActivate } });
  }
  await db.delete(themes).where(eq(themes.builtin, false));
  for (const t of d.themes ?? []) await db.insert(themes).values({ name: t.name, colors: t.colors, builtin: false }).onConflictDoNothing();
  await db.delete(processLists).where(eq(processLists.builtin, false));
  for (const l of d.lists ?? []) await db.insert(processLists).values({ name: l.name, kind: l.kind, label: l.label, builtin: false });
  await db.delete(displayPresets).where(eq(displayPresets.builtin, false));
  for (const p of d.displayPresets ?? []) await db.insert(displayPresets).values({ game: p.game, name: p.name, values: p.values, builtin: false });
  for (const s of d.settings ?? []) await db.insert(settings).values({ key: s.key, value: s.value }).onConflictDoUpdate({ target: settings.key, set: { value: s.value } });
  void ne;
}
