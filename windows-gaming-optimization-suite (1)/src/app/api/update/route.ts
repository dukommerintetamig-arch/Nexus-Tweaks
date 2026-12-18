import { ensureReady, err, getSetting, setSetting, logHistory } from "@/lib/server";
import { APP_VERSION } from "@/lib/version";

export const dynamic = "force-dynamic";

function cmp(a: string, b: string) {
  const pa = a.split(".").map(Number), pb = b.split(".").map(Number);
  for (let i = 0; i < 3; i++) { const d = (pa[i] || 0) - (pb[i] || 0); if (d) return d; }
  return 0;
}

export async function GET() {
  try {
    await ensureReady();
    return Response.json({ current: APP_VERSION, url: await getSetting<string>("updateUrl", "") });
  } catch (e) {
    return err(e);
  }
}

/** POST { url } - fetches a release manifest { version, notes?, url? } and compares to the running version. */
export async function POST(req: Request) {
  try {
    await ensureReady();
    const b = (await req.json()) as { url: string };
    const url = String(b.url ?? "").trim();
    if (!/^https:\/\//i.test(url)) return err(new Error("Enter an https:// URL to a JSON release manifest, e.g. { \"version\": \"1.2.0\" }."), 400);
    await setSetting("updateUrl", url);
    let res: Response;
    try { res = await fetch(url, { signal: AbortSignal.timeout(8000), cache: "no-store" }); } catch { return err(new Error("Could not reach the update server (network error or timeout)."), 502); }
    if (!res.ok) return err(new Error(`The update server answered HTTP ${res.status}.`), 502);
    let m: { version?: string; notes?: string; url?: string };
    try { m = await res.json(); } catch { return err(new Error("The manifest is not valid JSON."), 502); }
    if (!m.version || !/^\d+\.\d+(\.\d+)?$/.test(m.version)) return err(new Error("The manifest has no valid 'version' field."), 502);
    const newer = cmp(m.version, APP_VERSION) > 0;
    await logHistory("update", newer ? `Update ${m.version} available` : "Up to date", `current ${APP_VERSION}`);
    return Response.json({ current: APP_VERSION, latest: m.version, newer, notes: m.notes ?? "", downloadUrl: m.url ?? "" });
  } catch (e) {
    return err(e);
  }
}
