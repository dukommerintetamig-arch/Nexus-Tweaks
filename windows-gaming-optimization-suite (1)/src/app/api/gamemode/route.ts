import { ensureReady, err, getSetting, setSetting, logHistory } from "@/lib/server";
import { GM_ACTIONS, GM_MODES, type GmMode } from "@/lib/games";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await ensureReady();
    const config = await getSetting<{ mode: GmMode; actions: string[] }>("gamemode", { mode: "safe", actions: [...GM_MODES.safe.actions] });
    const runtime = await getSetting<Record<string, unknown>>("runtime-gamemode", {});
    return Response.json({ config, runtime, actions: GM_ACTIONS });
  } catch (e) {
    return err(e);
  }
}

export async function POST(req: Request) {
  try {
    await ensureReady();
    const b = (await req.json()) as { mode: GmMode; actions?: string[] };
    if (!(b.mode in GM_MODES)) return err(new Error("Unknown mode"), 400);
    const actions = b.mode === "custom" ? (b.actions ?? []).filter((a) => GM_ACTIONS.some((x) => x.id === a)) : [...GM_MODES[b.mode].actions];
    await setSetting("gamemode", { mode: b.mode, actions });
    await logHistory("gamemode", `Mode set to ${GM_MODES[b.mode].label}`, `${actions.length} action(s)`);
    return Response.json({ ok: true, message: `${GM_MODES[b.mode].label} saved. Re-download the agent script to use the new configuration.` });
  } catch (e) {
    return err(e);
  }
}
