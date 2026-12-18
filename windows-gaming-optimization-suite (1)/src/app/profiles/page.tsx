"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { api, downloadText, useConfirm, useToast } from "@/components/providers";
import { Card, PageHeader, Toggle } from "@/components/ui";
import { GM_MODES, type GmMode, type ProfileData } from "@/lib/games";
import { TWEAKS, TWEAK_MAP } from "@/lib/tweaks";

type Profile = { id: number; slug: string; game: string; name: string; data: ProfileData; builtin: boolean; baseSlug: string | null; active: boolean; autoActivate: boolean };

function Section({ title, items }: { title: string; items: string[] }) {
  if (!items.length) return null;
  return (
    <div>
      <div className="muted mb-1.5 text-[11px] font-semibold uppercase tracking-wider">{title}</div>
      <ul className="space-y-1.5 text-[12.5px] leading-relaxed">{items.map((t, i) => <li key={i} className="flex gap-2"><span style={{ color: "var(--c-primary)" }}>›</span><span>{t}</span></li>)}</ul>
    </div>
  );
}

export default function Profiles() {
  const [list, setList] = useState<Profile[]>([]);
  const [slug, setSlug] = useState<string>("");
  const [edit, setEdit] = useState<(ProfileData & { _name: string }) | null>(null);
  const [q, setQ] = useState("");
  const toast = useToast(); const confirm = useConfirm();

  const load = useCallback(async () => {
    try { const r = await api<{ profiles: Profile[] }>("/api/profiles"); setList(r.profiles); setSlug((s) => s || r.profiles[0]?.slug || ""); }
    catch (e) { toast("error", (e as Error).message); }
  }, [toast]);
  useEffect(() => { load(); }, [load]);

  const p = list.find((x) => x.slug === slug);
  async function act(action: string, extra: Record<string, unknown> = {}, ask?: { title: string; body: string; danger?: boolean }) {
    if (!p) return;
    if (ask && !(await confirm({ ...ask, confirm: "Continue" }))) return;
    try { const r = await api<{ message: string }>("/api/profiles", { json: { action, slug: p.slug, ...extra } }); toast("success", r.message); await load(); }
    catch (e) { toast("error", (e as Error).message); }
  }
  function startEdit() { if (p) setEdit({ ...p.data, _name: p.name }); }
  async function save() {
    if (!edit || !p) return;
    const { _name, ...data } = edit;
    await act("save", { data, name: _name }); setEdit(null);
  }
  function backupScript() {
    if (!p) return;
    const path = p.data.configPath;
    const ps = `# Nexus: copy the game config before you change it. Nexus itself never edits game files.\n$src = [Environment]::ExpandEnvironmentVariables('${path.replace(/'/g, "")}')\nif (-not (Test-Path -LiteralPath $src)) { Write-Host ('Not found: ' + $src) -ForegroundColor Yellow; return }\n$dst = $src + '.nexus-backup-' + (Get-Date -Format 'yyyyMMdd-HHmmss')\nCopy-Item -LiteralPath $src -Destination $dst\nif (Test-Path -LiteralPath $dst) { Write-Host ('Backup created: ' + $dst) -ForegroundColor Green } else { Write-Host 'Backup FAILED' -ForegroundColor Red }\n`;
    downloadText(`backup-${p.slug}-config.ps1`, ps);
    toast("success", "Config backup script downloaded. Run it before editing the game's config manually.");
  }

  const tweaks = useMemo(() => (p ? p.data.tweaks.map((id) => TWEAK_MAP[id]).filter(Boolean) : []), [p]);
  const games = [...new Set(list.map((x) => x.game))];
  const fl = q.trim().toLowerCase();

  return (
    <div>
      <PageHeader title="Game Profiles" sub="Per-game recommendations plus a bundle of verified Windows optimizations. Activating a profile queues its optimizations and sets your Gamemode mode - it never edits game files. Nexus does not promise FPS gains: measure before and after." />
      <div className="grid gap-5 lg:grid-cols-[290px_1fr]">
        <div className="space-y-4">
          {games.map((g) => (
            <div key={g}>
              <div className="muted mb-1.5 px-1 text-[11px] font-semibold uppercase tracking-wider">{g}</div>
              <div className="space-y-2">
                {list.filter((x) => x.game === g).map((x) => (
                  <button key={x.slug} onClick={() => { setSlug(x.slug); setEdit(null); }} className="card card-hover block w-full p-3.5 text-left" style={slug === x.slug ? { borderColor: "var(--c-primary)" } : undefined}>
                    <div className="flex items-center justify-between gap-2"><b className="truncate text-[13px]">{x.name}</b>{x.active && <span className="badge badge-low">Active</span>}</div>
                    <div className="muted mt-0.5 text-[11.5px]">{x.builtin ? "Built-in" : "Personal"} · {x.data.tweaks.length} optimizations{x.autoActivate ? " · auto" : ""}</div>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>

        {p && !edit && (
          <div className="space-y-4">
            <Card className="p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-[20px] font-semibold">{p.name}</h2>
                  <div className="muted mt-1 text-[12px]">Executable <span className="kbd">{p.data.exe || "not set"}</span> · Gamemode: {GM_MODES[p.data.background.mode].label} · Display preset: <Link href="/display" className="underline">{p.data.colorPreset}</Link></div>
                  {!p.data.verified && <div className="badge badge-med mt-2">Generic profile: no verified title-specific data</div>}
                </div>
                <div className="flex flex-wrap gap-2">
                  <button className="btn btn-primary" onClick={() => act("activate", {}, { title: `Activate ${p.name}?`, body: `Queues ${p.data.tweaks.length}${p.data.network.enabled ? "+" + p.data.network.tweaks.length : ""} optimizations (already applied ones are skipped), sets Gamemode to ${GM_MODES[p.data.background.mode].label}, and creates an automatic backup of the console state first. Nothing changes on your PC until you run the generated script.` })}>Activate</button>
                  <button className="btn" onClick={startEdit}>Customize</button>
                  <button className="btn" onClick={() => act("duplicate")}>Duplicate</button>
                  <button className="btn" onClick={() => act("reset", {}, { title: "Reset to factory defaults?", body: "Your customizations of this profile will be replaced by the built-in recommendations.", danger: true })}>Reset</button>
                  {!p.builtin && <button className="btn btn-danger" onClick={() => act("delete", {}, { title: "Delete profile?", body: "This removes your personal profile. Applied optimizations are not changed.", danger: true })}>Delete</button>}
                </div>
              </div>
              <hr className="hr my-4" />
              <div className="flex items-center gap-3 text-[13px]"><Toggle on={p.autoActivate} onChange={(v) => act("auto", { value: v })} label="Auto activate" /> Automatically activate Gamemode when <span className="kbd">{p.data.exe}</span> launches <span className="muted">(requires the tray agent from the Gamemode page)</span></div>
            </Card>

            <Card className="p-5"><div className="grid gap-5 md:grid-cols-2">
              <Section title="Game-specific configuration" items={p.data.gameConfig} />
              <Section title="Performance" items={p.data.performance} />
              <Section title="Input latency" items={p.data.input} />
              <Section title="Graphics" items={p.data.graphics} />
              <Section title="Resolution" items={[p.data.resolution]} />
              <Section title="FPS cap" items={[p.data.fpsCap]} />
              <Section title="Background applications" items={[`Gamemode mode: ${GM_MODES[p.data.background.mode].label}. ${p.data.background.note}`]} />
              <Section title={`Optional network optimizations (${p.data.network.enabled ? "enabled" : "off by default"})`} items={[p.data.network.notes, ...p.data.network.tweaks.map((id) => TWEAK_MAP[id]?.name ?? id)]} />
            </div></Card>

            <Card className="p-5">
              <div className="mb-3 flex items-center justify-between"><div className="text-[15px] font-semibold">Recommended Windows settings ({tweaks.length})</div><Link href="/optimizations" className="btn btn-sm">Open library</Link></div>
              <div className="grid gap-2 md:grid-cols-2">{tweaks.map((t) => <div key={t.id} className="rounded-xl p-2.5 text-[12.5px]" style={{ background: "rgb(0 0 0 / .2)" }}><b>{t.name}</b><div className="muted mt-0.5 text-[11.5px]">{t.benefit}</div></div>)}</div>
            </Card>

            <Card className="p-5">
              <div className="text-[15px] font-semibold">Config file safety</div>
              <p className="muted mt-1 text-[12.5px] leading-relaxed">Nexus never writes to game configuration files. {p.data.configPath ? <>Config location: <span className="kbd break-all">{p.data.configPath}</span></> : "Set the config path when customizing to get a backup helper."}</p>
              <div className="mt-3 flex gap-2"><button className="btn" disabled={!p.data.configPath || p.data.configPath.includes("<")} onClick={backupScript}>⤓ Config backup script</button>{p.data.configPath.includes("<") && <span className="muted self-center text-[12px]">Path contains a Steam placeholder - copy the file manually.</span>}</div>
              <p className="muted mt-3 text-[11.5px]">{p.data.disclaimer}</p>
            </Card>
          </div>
        )}

        {p && edit && (
          <Card className="space-y-4 p-5">
            <div className="flex items-center justify-between"><h2 className="text-[18px] font-semibold">Customize profile</h2><div className="flex gap-2"><button className="btn" onClick={() => setEdit(null)}>Cancel</button><button className="btn btn-primary" onClick={save}>Save profile</button></div></div>
            <div className="grid gap-3 md:grid-cols-2">
              <label className="text-[12px]"><span className="muted">Profile name</span><input className="input mt-1" value={edit._name} onChange={(e) => setEdit({ ...edit, _name: e.target.value })} /></label>
              <label className="text-[12px]"><span className="muted">Game executable</span><input className="input mt-1" value={edit.exe} onChange={(e) => setEdit({ ...edit, exe: e.target.value })} /></label>
              <label className="text-[12px]"><span className="muted">Resolution guidance</span><input className="input mt-1" value={edit.resolution} onChange={(e) => setEdit({ ...edit, resolution: e.target.value })} /></label>
              <label className="text-[12px]"><span className="muted">FPS cap guidance</span><input className="input mt-1" value={edit.fpsCap} onChange={(e) => setEdit({ ...edit, fpsCap: e.target.value })} /></label>
              <label className="text-[12px]"><span className="muted">Game config path (for backup helper)</span><input className="input mt-1" value={edit.configPath} onChange={(e) => setEdit({ ...edit, configPath: e.target.value })} /></label>
              <label className="text-[12px]"><span className="muted">Gamemode mode</span>
                <select className="input mt-1" value={edit.background.mode} onChange={(e) => { const m = e.target.value as GmMode; setEdit({ ...edit, background: { ...edit.background, mode: m, actions: [...GM_MODES[m].actions] } }); }}>{(Object.keys(GM_MODES) as GmMode[]).map((m) => <option key={m} value={m}>{GM_MODES[m].label}</option>)}</select></label>
            </div>
            <label className="block text-[12px]"><span className="muted">Game configuration notes (one per line)</span><textarea className="input mt-1 h-28" value={edit.gameConfig.join("\n")} onChange={(e) => setEdit({ ...edit, gameConfig: e.target.value.split("\n").filter(Boolean) })} /></label>
            <label className="flex items-center gap-3 text-[13px]"><Toggle on={edit.network.enabled} onChange={(v) => setEdit({ ...edit, network: { ...edit.network, enabled: v } })} /> Include optional network optimizations when activating</label>
            <div>
              <div className="mb-2 flex items-center justify-between"><div className="text-[13px] font-semibold">Windows optimizations in this profile ({edit.tweaks.length})</div><input className="input !w-[220px]" placeholder="Filter…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
              <div className="max-h-[360px] overflow-auto rounded-xl p-2" style={{ background: "rgb(0 0 0 / .2)" }}>
                {TWEAKS.filter((t) => !fl || `${t.name} ${t.cat}`.toLowerCase().includes(fl)).map((t) => (
                  <label key={t.id} className="flex cursor-pointer items-start gap-2.5 rounded-lg px-2 py-1.5 text-[12.5px] hover:bg-white/5">
                    <input type="checkbox" className="mt-1" checked={edit.tweaks.includes(t.id)} onChange={(e) => setEdit({ ...edit, tweaks: e.target.checked ? [...edit.tweaks, t.id] : edit.tweaks.filter((x) => x !== t.id) })} />
                    <span><b>{t.name}</b> <span className="muted">· {t.cat} · {t.risk} risk{t.experimental ? " · experimental" : ""}</span></span>
                  </label>
                ))}
              </div>
              <p className="muted mt-2 text-[11.5px]">Experimental entries are never queued by profile activation. Apply them manually from the library if you want to test them.</p>
            </div>
          </Card>
        )}
      </div>
    </div>
  );
}
