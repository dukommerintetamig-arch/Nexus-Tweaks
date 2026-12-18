"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api, downloadText, useConfirm, useTheme, useToast } from "@/components/providers";
import { Card, PageHeader, Slider } from "@/components/ui";
import { COLOR_FIELDS, hexToRgb, rgbToHex, validTheme, type ThemeColors } from "@/lib/themes";

type Row = { id: number; name: string; colors: ThemeColors; builtin: boolean };

function ColorRow({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const [hex, setHex] = useState(value);
  useEffect(() => setHex(value), [value]);
  const rgb = hexToRgb(value) ?? [0, 0, 0];
  const setRgb = (i: number, n: number) => { const c = [...rgb]; c[i] = Math.max(0, Math.min(255, n || 0)); onChange(rgbToHex(c[0], c[1], c[2])); };
  return (
    <div className="flex items-center gap-2.5 rounded-xl p-2" style={{ background: "rgb(0 0 0 / .18)" }}>
      <input type="color" value={value} onChange={(e) => onChange(e.target.value)} className="h-9 w-9 shrink-0 cursor-pointer rounded-lg border-0 bg-transparent p-0" aria-label={`${label} picker`} />
      <div className="min-w-0 flex-1">
        <div className="muted text-[11px]">{label}</div>
        <div className="mt-1 flex gap-1.5">
          <input className="input !w-[92px] !px-2 !py-1 code" value={hex} maxLength={7} onChange={(e) => { setHex(e.target.value); if (hexToRgb(e.target.value)) onChange(e.target.value.startsWith("#") ? e.target.value : "#" + e.target.value); }} aria-label={`${label} HEX`} />
          {[0, 1, 2].map((i) => <input key={i} type="number" min={0} max={255} className="input !w-[54px] !px-1.5 !py-1 code" value={rgb[i]} onChange={(e) => setRgb(i, Number(e.target.value))} aria-label={`${label} ${"RGB"[i]}`} />)}
        </div>
      </div>
    </div>
  );
}

export default function Themes() {
  const { theme, setTheme, apply } = useTheme();
  const [rows, setRows] = useState<Row[]>([]);
  const [draft, setDraft] = useState<ThemeColors>(theme.colors);
  const [name, setName] = useState("My theme");
  const [paste, setPaste] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const toast = useToast(); const confirm = useConfirm();

  const load = useCallback(async () => { try { const r = await api<{ themes: Row[] }>("/api/themes"); setRows(r.themes); } catch (e) { toast("error", (e as Error).message); } }, [toast]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { setDraft(theme.colors); }, [theme.colors]);

  const edit = <K extends keyof ThemeColors>(k: K, v: ThemeColors[K]) => { const n = { ...draft, [k]: v }; setDraft(n); apply(n); };
  const dirty = JSON.stringify(draft) !== JSON.stringify(theme.colors);

  async function choose(r: Row) { try { await setTheme({ name: r.name, colors: r.colors }); setName(r.builtin ? `${r.name} custom` : r.name); toast("success", `Theme "${r.name}" applied.`); } catch (e) { toast("error", (e as Error).message); } }
  async function applyDraft() { try { await setTheme({ name: name || "Custom", colors: draft }); toast("success", "Theme applied and saved as your active look."); } catch (e) { toast("error", (e as Error).message); } }
  async function save() {
    try { await api("/api/themes", { json: { name, colors: draft } }); await setTheme({ name, colors: draft }); toast("success", `Theme "${name}" saved.`); load(); } catch (e) { toast("error", (e as Error).message); }
  }
  async function del(r: Row) { if (!(await confirm({ title: `Delete "${r.name}"?`, danger: true, confirm: "Delete", body: "This custom theme will be removed." }))) return; try { await api(`/api/themes?id=${r.id}`, { method: "DELETE" }); load(); } catch (e) { toast("error", (e as Error).message); } }
  function exportTheme() { downloadText(`nexus-theme-${name.replace(/\W+/g, "-")}.json`, JSON.stringify({ nexusTheme: 1, name, colors: draft }, null, 2), "application/json"); toast("success", "Theme exported."); }
  function importText(t: string) {
    try { const j = JSON.parse(t); const c = j.colors ?? j; if (!validTheme(c)) throw new Error("This file does not contain a valid Nexus theme."); setDraft(c); apply(c); if (j.name) setName(String(j.name)); toast("success", "Theme imported into the editor. Click Apply or Save to keep it."); setPaste(""); }
    catch (e) { toast("error", e instanceof SyntaxError ? "That is not valid JSON." : (e as Error).message); }
  }

  return (
    <div>
      <PageHeader title="Themes" sub="Every colour of the interface is customizable, with live preview. Pick a built-in theme, tweak it, then apply or save your own." />
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        {rows.map((r) => (
          <div key={r.id} className="card card-hover relative cursor-pointer overflow-hidden p-0" style={theme.name === r.name ? { borderColor: "var(--c-primary)", boxShadow: "0 0 0 1px var(--c-primary)" } : undefined} onClick={() => choose(r)}>
            <div className="h-16" style={{ background: `linear-gradient(120deg, ${r.colors.bg}, ${r.colors.card} 60%, ${r.colors.primary})` }}>
              <div className="flex h-full items-end gap-1 p-2">{[r.colors.primary, r.colors.secondary, r.colors.highlight, r.colors.graph3].map((c, i) => <i key={i} className="h-3 w-3 rounded-full" style={{ background: c }} />)}</div>
            </div>
            <div className="flex items-center justify-between px-3 py-2 text-[12.5px]"><b>{r.name}</b>{r.builtin ? <span className="badge badge-mute">built-in</span> : <button className="btn btn-sm !px-2" onClick={(e) => { e.stopPropagation(); del(r); }} aria-label="Delete theme">✕</button>}</div>
          </div>
        ))}
      </div>

      <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
        <Card className="p-5">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <div className="text-[15px] font-semibold">Editor</div>
            {dirty && <span className="badge badge-med">Unsaved preview</span>}
            <div className="ml-auto flex gap-2">
              <button className="btn btn-sm" disabled={!dirty} onClick={() => { setDraft(theme.colors); apply(theme.colors); }}>Revert</button>
              <button className="btn btn-sm btn-primary" onClick={applyDraft}>Apply</button>
            </div>
          </div>
          <div className="grid gap-2 md:grid-cols-2">{COLOR_FIELDS.map((f) => <ColorRow key={f.key} label={f.label} value={draft[f.key] as string} onChange={(v) => edit(f.key, v as never)} />)}</div>
          <div className="mt-5 grid gap-4 md:grid-cols-2">
            <Slider label="Window / card transparency" value={Math.round(draft.opacity * 100)} min={30} max={100} unit="%" onChange={(x) => edit("opacity", x / 100)} />
            <Slider label="Background blur" value={draft.blur} min={0} max={40} unit="px" onChange={(x) => edit("blur", x)} />
            <Slider label="Interface brightness" value={draft.brightness} min={60} max={140} unit="%" onChange={(x) => edit("brightness", x)} />
            <Slider label="Background image strength" value={Math.round(draft.bgImageOpacity * 100)} min={0} max={100} unit="%" onChange={(x) => edit("bgImageOpacity", x / 100)} />
          </div>
          <label className="mt-4 block text-[12px]"><span className="muted">Background image URL (path under /public or https URL; leave empty for none)</span><input className="input mt-1" value={draft.bgImage} onChange={(e) => edit("bgImage", e.target.value)} placeholder="/bg/blackhole.jpg" /></label>
        </Card>

        <div className="space-y-4">
          <Card className="p-5">
            <div className="text-[15px] font-semibold">Save / share</div>
            <input className="input mt-3" value={name} onChange={(e) => setName(e.target.value)} placeholder="Theme name" />
            <div className="mt-3 flex flex-wrap gap-2"><button className="btn btn-primary" onClick={save}>Save theme</button><button className="btn" onClick={exportTheme}>⤓ Export</button><button className="btn" onClick={() => fileRef.current?.click()}>⤒ Import file</button></div>
            <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={async (e) => { const f = e.target.files?.[0]; if (f) importText(await f.text()); e.target.value = ""; }} />
            <textarea className="input mt-3 h-24" placeholder="…or paste theme JSON here" value={paste} onChange={(e) => setPaste(e.target.value)} />
            <button className="btn mt-2" disabled={!paste.trim()} onClick={() => importText(paste)}>Import pasted JSON</button>
          </Card>
          <Card className="p-5">
            <div className="text-[15px] font-semibold">Preview</div>
            <div className="mt-3 space-y-3">
              <div className="flex gap-2"><button className="btn btn-primary">Primary</button><button className="btn">Secondary</button><span className="badge badge-info">Badge</span></div>
              <div className="flex items-center gap-3"><button className="toggle" data-on="true" aria-label="demo" /><button className="toggle" data-on="false" aria-label="demo off" /></div>
              <input type="range" defaultValue={60} aria-label="demo slider" />
              <div className="progress"><i style={{ width: "64%" }} /></div>
              <div className="muted text-[12px]">Secondary text sample · <span style={{ color: "var(--c-highlight)" }}>highlight</span> · <span className="gradient-text">gradient accent</span></div>
              <svg viewBox="0 0 200 50" className="h-14 w-full" preserveAspectRatio="none">{["var(--c-g1)", "var(--c-g2)", "var(--c-g3)"].map((c, i) => <polyline key={i} fill="none" stroke={c} strokeWidth="2" points={Array.from({ length: 20 }, (_, k) => `${k * 10.5},${25 + Math.sin(k * (0.5 + i * 0.25) + i) * (14 - i * 3)}`).join(" ")} />)}</svg>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
