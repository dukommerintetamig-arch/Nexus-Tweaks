import { boolean, integer, jsonb, pgTable, serial, text, timestamp } from "drizzle-orm/pg-core";

/** Generic key/value store (active theme, gamemode state, update URL, ...). */
export const settings = pgTable("settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
});

/**
 * Per-tweak state. status values:
 *  - pending-apply / pending-undo : queued in the console, not yet executed on the PC
 *  - applied  : the agent REPORTED the change and verification passed
 *  - reverted : the agent REPORTED restoration and verification passed
 *  - failed   : agent reported an error or verification mismatch
 */
export const tweakStates = pgTable("tweak_states", {
  tweakId: text("tweak_id").primaryKey(),
  status: text("status").notNull().default("default"),
  verified: boolean("verified").notNull().default(false),
  original: jsonb("original"),
  note: text("note"),
  appliedAt: timestamp("applied_at"),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const history = pgTable("history", {
  id: serial("id").primaryKey(),
  at: timestamp("at").notNull().defaultNow(),
  kind: text("kind").notNull(),
  subject: text("subject").notNull(),
  detail: text("detail").notNull().default(""),
  ok: boolean("ok").notNull().default(true),
});

export const notifications = pgTable("notifications", {
  id: serial("id").primaryKey(),
  at: timestamp("at").notNull().defaultNow(),
  title: text("title").notNull(),
  body: text("body").notNull().default(""),
  level: text("level").notNull().default("info"),
  read: boolean("read").notNull().default(false),
});

export const themes = pgTable("themes", {
  id: serial("id").primaryKey(),
  name: text("name").notNull().unique(),
  colors: jsonb("colors").notNull(),
  builtin: boolean("builtin").notNull().default(false),
});

export const profiles = pgTable("profiles", {
  id: serial("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  game: text("game").notNull(),
  name: text("name").notNull(),
  data: jsonb("data").notNull(),
  builtin: boolean("builtin").notNull().default(false),
  baseSlug: text("base_slug"),
  active: boolean("active").notNull().default(false),
  autoActivate: boolean("auto_activate").notNull().default(false),
});

/** kind: white | black */
export const processLists = pgTable("process_lists", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  kind: text("kind").notNull(),
  label: text("label").notNull().default(""),
  builtin: boolean("builtin").notNull().default(false),
});

/** kind: system | processes | startup  (latest agent snapshot per kind) */
export const inventory = pgTable("inventory", {
  kind: text("kind").primaryKey(),
  data: jsonb("data").notNull(),
  capturedAt: timestamp("captured_at").notNull().defaultNow(),
});

export const displayPresets = pgTable("display_presets", {
  id: serial("id").primaryKey(),
  game: text("game").notNull(),
  name: text("name").notNull(),
  values: jsonb("values").notNull(),
  builtin: boolean("builtin").notNull().default(false),
});

export const snapshots = pgTable("snapshots", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  auto: boolean("auto").notNull().default(false),
  data: jsonb("data").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  size: integer("size").notNull().default(0),
});
