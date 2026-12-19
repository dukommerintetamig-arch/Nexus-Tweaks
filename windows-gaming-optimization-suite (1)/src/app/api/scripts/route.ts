import { db } from "@/db";
import { tweakStates, processLists, profiles } from "@/db/schema";
import { ensureReady, err, serverOrigin, getSetting, logHistory } from "@/lib/server";
import { tweaksScript, inventoryScript, agentScript, startupScript, displayScript, type StartupItem } from "@/lib/scripts";
import { TWEAK_MAP } from "@/lib/tweaks";
import { validateTweak, defaultWhitelistNames } from "@/lib/safety";
import { GM_MODES, GM_ACTIONS, type GmMode, type ProfileData, type DisplayVals } from "@/lib/games";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    await ensureReady();
    const b = (await req.json()) as Record<string, unknown>;
    const server = await serverOrigin();
    const kind = b.kind as string;

    if (kind === "tweaks") {
      const action = b.action as "Apply" | "Undo" | "Verify";
      let ids = (b.ids as string[] | undefined) ?? [];
      if (!ids.length) {
        const st = await db.select().from(tweakStates);
        const want = action === "Apply" ? ["pending-apply"] : action === "Undo" ? ["pending-undo"] : ["applied", "pending-apply", "failed"];
        ids = st.filter((s) => want.includes(s.status)).map((s) => s.tweakId);
      }
      ids = ids.filter((i) => TWEAK_MAP[i]);
      if (action === "Apply") {
        for (const id of ids) {
          const e = validateTweak(TWEAK_MAP[id]);
          if (e.length) return err(new Error(`Refusing to generate script: ${TWEAK_MAP[id].name} failed safety validation (${e[0]}).`), 400);
        }
      }
      if (!ids.length) return err(new Error(action === "Apply" ? "Nothing is queued. Select optimizations and click Apply first." : action === "Undo" ? "Nothing is queued to undo." : "Nothing to verify yet."), 400);
      const s = tweaksScript(ids, action, server);
      await logHistory("script", `${action} script generated`, `${s.count} optimization(s)`);
      return Response.json({ filename: `nexus-${action.toLowerCase()}.ps1`, text: s.text, count: s.count, adminRequired: ids.some((id) => TWEAK_MAP[id].admin) });
    }

    if (kind === "inventory") return Response.json({ filename: "nexus-inventory.ps1", text: inventoryScript(server) });

    if (kind === "agent") {
      const gm = await getSetting<{ mode: GmMode; actions: string[] }>("gamemode", { mode: "safe", actions: [...GM_MODES.safe.actions] });
      const lists = await db.select().from(processLists);
      const profs = await db.select().from(profiles);
      const actions = gm.mode === "custom" ? gm.actions : [...GM_MODES[gm.mode].actions];
      const valid = actions.filter((a) => GM_ACTIONS.some((x) => x.id === a));
      const white = Array.from(new Set([...defaultWhitelistNames(), ...lists.filter((l) => l.kind === "white").map((l) => l.name.toLowerCase())]));
      const black = lists.filter((l) => l.kind === "black").map((l) => l.name.toLowerCase()).filter((n) => !white.includes(n));
      const games = profs.map((p) => ({ exe: (p.data as ProfileData).exe, name: p.game })).filter((g) => g.exe);
      const uniq = games.filter((g, i) => games.findIndex((x) => x.exe.toLowerCase() === g.exe.toLowerCase()) === i);
      const text = agentScript({ mode: gm.mode, actions: valid, whitelist: white, blacklist: black, games: uniq }, server);
      return Response.json({ filename: "nexus-agent.ps1", text });
    }

    if (kind === "startup") {
      const items = (b.items as StartupItem[]) ?? [];
      const action = b.action as "Disable" | "Enable" | "Restore";
      if (!items.length) return err(new Error("Select at least one startup entry."), 400);
      const clean = items.filter((i) => ["HKCU", "HKLM"].includes(i.hive) && ["Run", "Run32", "StartupFolder"].includes(i.kind)).map((i) => ({ name: i.name, hive: i.hive, kind: i.kind }));
      return Response.json({ filename: `nexus-startup-${action.toLowerCase()}.ps1`, text: startupScript(clean, action, server) });
    }

    if (kind === "display") {
      const v = b.values as DisplayVals | null;
      const label = String(b.label ?? "preset");
      if (v) {
        const ok = v.gamma >= 0.4 && v.gamma <= 3 && v.contrast >= 20 && v.contrast <= 200 && v.temp >= 2500 && v.temp <= 10000 && [v.r, v.g, v.b].every((x) => x >= 20 && x <= 200);
        if (!ok) return err(new Error("These display values are outside the safe range and will not be applied."), 400);
      }
      return Response.json({ filename: v ? "nexus-display-apply.ps1" : "nexus-display-restore.ps1", text: displayScript(v, label, server) });
    }
    return err(new Error("Unknown script kind"), 400);
  } catch (e) {
    return err(e);
  }
}
