"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { api, downloadText, useConfirm, useToast } from "@/components/providers";
import { Card, ImportReport, PageHeader, Slider, fetchScript, timeAgo } from "@/components/ui";
import { NEUTRAL, type DisplayVals } from "@/lib/games";

type Preset = { id: number; game: string; name: string; values: DisplayVals; builtin: boolean };
type Cap = { control: string; support: string; how: string; ok: boolean };
const GAMES = ["Fortnite", "CS2", "Rust", "RobRun"];

function kelvin(k: number) {
  const t = k / 100;
  const r = t <= 66 ? 255 : Math.min(255, Math.max(0, 329.698727446 * Math.pow(t - 60, -0.1332047592)));
  const g = t <= 66 ? Math.min(255, Math.max(0, 99.4708025861 * Math.log(t) - 161.1195681661)) : Math.min(255, Math.max(0, 288.1221695283 * Math.pow(t - 60, -0.0755148492)));
  const b = t >= 66 ? 255 : t <= 19 ? 0 : Math.min(255, Math.max(0, 138.5177312231 * Math.log(t - 10) - 305.0447927307));
  return [r / 255, g / 255, b / 255];
}

export default function Display() {
  const [presets, setPresets] = useState<Preset[]>([]);
  const [caps, setCaps] = useState<Cap[]>([]);
  const [runtime, setRuntime] = useState<{ applied: string | null; at?: string }>({ applied: null });
  const [game, setGame] = useState("CS2");
  const [v, setV] = useState<DisplayVals>(NEUTRAL);
  const [label, setLabel] = useState("Custom");
  const [saveName, setSaveName] = useState("");
  const toast = useToast(); const confirm = useConfirm();

  const load = useCallback(async () => {
    try { const r = await api<{ presets: Preset[]; caps: Cap[]; runtime: typeof runtime }>("/api/display"); setPresets(r.presets); setCaps(r.caps); setRuntime(r.runtime); }
    catch (e) { toast("error", (e as Error).message); }
  }, [toast]);
  useEffect(() => { load(); }, [load]);

  const set = (k: keyof DisplayVals) => (x: number) => { setV((o) => ({ ...o, [k]: x })); setLabel("Custom"); };
  const ref = kelvin(6500), kk = kelvin(v.temp);
  const tg = [kk[0] / ref[0], kk[1] / ref[1], kk[2] / ref[2]]; const mx = Math.max(...tg);
  const gain = [(v.r / 100) * (tg[0] / mx), (v.g / 100) * (tg[1] / mx), (v.b / 100) * (tg[2] / mx)];
  const vibSat = (v.saturation / 100) * (1 + (v.vibrance - 50) / 100);
  const css = `brightness(${1 + v.brightness / 100}) contrast(${v.contrast / 100}) saturate(${Math.max(0, vibSat)}) url(#nx-ch)`;

  const gamePresets = useMemo(() => presets.filter((p) => p.game === game), [presets, game]);

  async function gen(values: DisplayVals | null, lbl: string, file: string) {
    try {
      const r = await fetchScript({ kind: "display", values, label: lbl });
      downloadText(file, r.text);
      toast("success", `${file} downloaded. Run it in PowerShell: it saves your current gamma ramp first, applies, then reads the ramp back to verify.`);
    } catch (e) { toast("error", (e as Error).message); }
  }
  async function apply() {
    const ok = await confirm({ title: "Apply display settings?", confirm: "Download apply script", body: "Applies gamma, brightness, contrast, RGB balance and colour temperature through the Windows gamma ramp. Your current ramp is saved first, and 'Restore previous' undoes it. Digital vibrance and saturation cannot be applied this way (see the capability list)." });
    if (ok) gen(v, label, "nexus-display-apply.ps1");
  }
  async function savePreset() {
    try { await api("/api/display", { json: { game, name: saveName, values: v } }); toast("success", `Preset "${saveName}" saved for ${game}.`); setSaveName(""); load(); }
    catch (e) { toast("error", (e as Error).message); }
  }
  async function del(p: Preset) { try { await api(`/api/display?id=${p.id}`, { method: "DELETE" }); load(); } catch (e) { toast("error", (e as Error).message); } }

  const supportedGamma = (k: string) => ["brightness", "contrast", "gamma", "rgb", "temp"].includes(k);
  return (
    <div>
      <PageHeader title="Display Tuner" sub="Tune colour for competitive visibility. The preview is live and instant; applying uses only what Windows can really do, verified by read-back. Controls that need GPU-vendor APIs are labelled instead of faked.">
        <ImportReport onDone={load} label="Import report" />
      </PageHeader>

      <svg width="0" height="0" className="absolute"><filter id="nx-ch" colorInterpolationFilters="sRGB"><feComponentTransfer>
        <feFuncR type="gamma" amplitude={gain[0]} exponent={1 / v.gamma} offset="0" /><feFuncG type="gamma" amplitude={gain[1]} exponent={1 / v.gamma} offset="0" /><feFuncB type="gamma" amplitude={gain[2]} exponent={1 / v.gamma} offset="0" />
      </feComponentTransfer></filter></svg>

      <div className="grid gap-5 lg:grid-cols-[1.1fr_1fr]">
        <div className="space-y-4">
          <Card className="overflow-hidden p-3">
            <div className="mb-2 flex items-center justify-between px-2 pt-1 text-[12px]"><span className="muted">Live preview · {label}</span><span className="badge badge-info">Preview approximates your GPU output</span></div>
            <div className="grid gap-2" style={{ filter: css.replace(" url(#nx-ch)", "") + " url(#nx-ch)", borderRadius: 14, overflow: "hidden" }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/bg/blackhole.jpg" alt="Preview scene" className="h-[190px] w-full object-cover" />
              <div className="grid grid-cols-8">{["#e11d48", "#f97316", "#facc15", "#22c55e", "#06b6d4", "#3b82f6", "#a855f7", "#ec4899"].map((c) => <div key={c} className="h-12" style={{ background: c }} />)}</div>
              <div className="grid grid-cols-12">{Array.from({ length: 12 }, (_, i) => <div key={i} className="h-9" style={{ background: `hsl(0 0% ${(i / 11) * 100}%)` }} />)}</div>
              <div className="grid grid-cols-6"><div className="h-9" style={{ background: "#7c4a21" }} /><div className="h-9" style={{ background: "#3f6b2b" }} /><div className="h-9" style={{ background: "#6b7280" }} /><div className="h-9" style={{ background: "#1e3a5f" }} /><div className="h-9" style={{ background: "#c8a97e" }} /><div className="h-9" style={{ background: "#1c1917" }} /></div>
            </div>
            <div className="flex flex-wrap gap-2 p-3">
              <button className="btn btn-primary" onClick={apply}>Apply (gamma ramp)</button>
              <button className="btn" onClick={() => gen(null, "restore", "nexus-display-restore.ps1")}>↺ Restore previous</button>
              <button className="btn" onClick={() => { setV(NEUTRAL); setLabel("Neutral"); }}>Reset sliders</button>
              <span className="muted self-center text-[12px]">{runtime.applied ? `On PC: "${runtime.applied}" · ${timeAgo(runtime.at)}` : "No applied preset reported yet."}</span>
            </div>
          </Card>

          <Card className="p-5">
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <div className="text-[15px] font-semibold">Game presets</div>
              <div className="ml-auto flex gap-1.5">{GAMES.map((g) => <button key={g} onClick={() => setGame(g)} className={`badge cursor-pointer !px-3 !py-1 !text-[12px] ${game === g ? "badge-info" : "badge-mute"}`}>{g === "CS2" ? "CS2" : g}</button>)}</div>
            </div>
            <div className="flex flex-wrap gap-2">
              {gamePresets.map((p) => (
                <div key={p.id} className="flex">
                  <button className="btn btn-sm" style={label === `${game} · ${p.name}` ? { borderColor: "var(--c-primary)", background: "rgb(var(--rgb-primary) / .18)" } : undefined} onClick={() => { setV(p.values); setLabel(`${game} · ${p.name}`); }}>{p.name}{!p.builtin && " ★"}</button>
                  {!p.builtin && <button className="btn btn-sm !px-2" aria-label="Delete preset" onClick={() => del(p)}>✕</button>}
                </div>
              ))}
            </div>
            <form className="mt-4 flex gap-2" onSubmit={(e) => { e.preventDefault(); savePreset(); }}>
              <input className="input" placeholder={`Save current sliders as a ${game} preset…`} value={saveName} onChange={(e) => setSaveName(e.target.value)} />
              <button className="btn" disabled={!saveName.trim()}>Save preset</button>
            </form>
          </Card>
        </div>

        <div className="space-y-4">
          <Card className="space-y-4 p-5">
            <div className="text-[15px] font-semibold">Controls</div>
            {[
              { k: "brightness", label: "Brightness", min: -30, max: 30, step: 1, key: "brightness" },
              { k: "contrast", label: "Contrast", min: 50, max: 150, step: 1, key: "contrast", unit: "%" },
              { k: "gamma", label: "Gamma", min: 0.6, max: 2.2, step: 0.05, key: "gamma" },
              { k: "rgb", label: "Red", min: 50, max: 150, step: 1, key: "r", unit: "%" },
              { k: "rgb", label: "Green", min: 50, max: 150, step: 1, key: "g", unit: "%" },
              { k: "rgb", label: "Blue", min: 50, max: 150, step: 1, key: "b", unit: "%" },
              { k: "temp", label: "Colour temperature", min: 4000, max: 9000, step: 100, key: "temp", unit: " K" },
            ].map((s) => <Slider key={s.label} label={s.label} value={v[s.key as keyof DisplayVals]} min={s.min} max={s.max} step={s.step} unit={s.unit} onChange={set(s.key as keyof DisplayVals)} />)}
            <hr className="hr" />
            <div className="flex items-center justify-between"><span className="text-[12px] font-semibold">Needs GPU-vendor control panel</span><span className="badge badge-med">Preview + preset only</span></div>
            <Slider label="Digital vibrance (NVIDIA NVAPI)" value={v.vibrance} min={0} max={100} onChange={set("vibrance")} unit="%" />
            <Slider label="Saturation (GPU driver)" value={v.saturation} min={0} max={200} onChange={set("saturation")} unit="%" />
            <p className="muted text-[11.5px] leading-relaxed">Vibrance and saturation are stored in your presets and shown in the preview, but Nexus cannot apply them: they need NVAPI / the Adrenalin driver. Copy the value to your GPU control panel.</p>
            <div className="flex gap-3 text-[11px]">{["brightness", "contrast", "gamma"].map((x) => <span key={x} className={`badge ${supportedGamma(x) ? "badge-low" : ""}`}>{x} ✓ gamma ramp</span>)}</div>
          </Card>
          <Card className="p-5">
            <div className="mb-2 text-[15px] font-semibold">What Nexus can and cannot control</div>
            <div className="space-y-3">
              {caps.map((c) => (
                <div key={c.control} className="text-[12.5px]"><div className="flex items-center gap-2"><span className={`badge ${c.ok ? "badge-low" : "badge-med"}`}>{c.ok ? "Supported" : "Limited"}</span><b>{c.control}</b></div><div className="muted mt-1 leading-relaxed">{c.support}. {c.how}</div></div>
              ))}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
