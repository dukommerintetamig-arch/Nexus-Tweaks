import { db } from "@/db";
import { settings, themes, profiles, processLists, displayPresets, history, notifications } from "@/db/schema";
import { eq, sql } from "drizzle-orm";
import { BUILTIN_THEMES } from "./themes";
import { DEFAULT_PROFILES, DEFAULT_DISPLAY_PRESETS } from "./games";
import { DEFAULT_WHITELIST } from "./safety";
import { headers } from "next/headers";

let ready: Promise<void> | null = null;

/** Creates tables if missing (idempotent) and seeds built-in data once. */
export function ensureReady(): Promise<void> {
  if (!ready) ready = init().catch((e) => { ready = null; throw e; });
  return ready;
}

async function init() {
  await db.execute(sql`create table if not exists settings (key text primary key, value jsonb not null)`);
  await db.execute(sql`create table if not exists tweak_states (tweak_id text primary key, status text not null default 'default', verified boolean not null default false, original jsonb, note text, applied_at timestamp, updated_at timestamp not null default now())`);
  await db.execute(sql`create table if not exists history (id serial primary key, at timestamp not null default now(), kind text not null, subject text not null, detail text not null default '', ok boolean not null default true)`);
  await db.execute(sql`create table if not exists notifications (id serial primary key, at timestamp not null default now(), title text not null, body text not null default '', level text not null default 'info', read boolean not null default false)`);
  await db.execute(sql`create table if not exists themes (id serial primary key, name text not null unique, colors jsonb not null, builtin boolean not null default false)`);
  await db.execute(sql`create table if not exists profiles (id serial primary key, slug text not null unique, game text not null, name text not null, data jsonb not null, builtin boolean not null default false, base_slug text, active boolean not null default false, auto_activate boolean not null default false)`);
  await db.execute(sql`create table if not exists process_lists (id serial primary key, name text not null, kind text not null, label text not null default '', builtin boolean not null default false)`);
  await db.execute(sql`create table if not exists inventory (kind text primary key, data jsonb not null, captured_at timestamp not null default now())`);
  await db.execute(sql`create table if not exists display_presets (id serial primary key, game text not null, name text not null, values jsonb not null, builtin boolean not null default false)`);
  await db.execute(sql`create table if not exists snapshots (id serial primary key, name text not null, auto boolean not null default false, data jsonb not null, created_at timestamp not null default now(), size integer not null default 0)`);

  for (const [name, colors] of Object.entries(BUILTIN_THEMES)) {
    await db.insert(themes).values({ name, colors, builtin: true }).onConflictDoUpdate({ target: themes.name, set: { colors } });
  }
  const pc = await db.select({ c: sql<number>`count(*)::int` }).from(profiles);
  if (!pc[0].c) {
    for (const p of DEFAULT_PROFILES) await db.insert(profiles).values({ slug: p.slug, game: p.game, name: p.name, data: p.data, builtin: true, autoActivate: false });
  }
  const dc = await db.select({ c: sql<number>`count(*)::int` }).from(displayPresets);
  if (!dc[0].c) for (const p of DEFAULT_DISPLAY_PRESETS) await db.insert(displayPresets).values({ ...p, builtin: true });
  const lc = await db.select({ c: sql<number>`count(*)::int` }).from(processLists);
  if (!lc[0].c) {
    for (const w of DEFAULT_WHITELIST) for (const n of w.names) await db.insert(processLists).values({ name: n, kind: "white", label: w.label, builtin: true });
  }
  const sc = await db.select().from(settings).where(eq(settings.key, "theme"));
  if (!sc.length) await db.insert(settings).values({ key: "theme", value: { name: "Midnight" } });
}

export async function getSetting<T>(key: string, fallback: T): Promise<T> {
  await ensureReady();
  const r = await db.select().from(settings).where(eq(settings.key, key));
  return r.length ? (r[0].value as T) : fallback;
}
export async function setSetting(key: string, value: unknown) {
  await ensureReady();
  await db.insert(settings).values({ key, value }).onConflictDoUpdate({ target: settings.key, set: { value } });
}

export async function logHistory(kind: string, subject: string, detail = "", ok = true) {
  await db.insert(history).values({ kind, subject, detail, ok });
  const c = await db.select({ c: sql<number>`count(*)::int` }).from(history);
  if (c[0].c > 1000) await db.execute(sql`delete from history where id in (select id from history order by id asc limit ${c[0].c - 1000})`);
}
export async function notify(title: string, body = "", level: "info" | "success" | "warning" | "error" = "info") {
  await db.insert(notifications).values({ title, body, level });
}

export async function serverOrigin(): Promise<string> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https");
  return `${proto}://${host}`;
}

export function err(e: unknown, status = 500) {
  return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status });
}
