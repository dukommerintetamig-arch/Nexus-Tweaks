export type ThemeColors = {
  primary: string; secondary: string; bg: string; sidebar: string; card: string; button: string;
  text: string; textMuted: string; border: string; highlight: string; toggle: string; slider: string;
  graph1: string; graph2: string; graph3: string;
  opacity: number; blur: number; brightness: number; bgImage: string; bgImageOpacity: number;
};

export const COLOR_FIELDS: { key: keyof ThemeColors; label: string }[] = [
  { key: "primary", label: "Primary accent" }, { key: "secondary", label: "Secondary accent" },
  { key: "bg", label: "Background" }, { key: "sidebar", label: "Sidebar" }, { key: "card", label: "Card" },
  { key: "button", label: "Button" }, { key: "text", label: "Text" }, { key: "textMuted", label: "Secondary text" },
  { key: "border", label: "Border" }, { key: "highlight", label: "Highlight" }, { key: "toggle", label: "Toggle" },
  { key: "slider", label: "Slider" }, { key: "graph1", label: "Graph line 1" }, { key: "graph2", label: "Graph line 2" }, { key: "graph3", label: "Graph line 3" },
];

const base = { opacity: 0.72, blur: 18, brightness: 100, bgImage: "/bg/blackhole.jpg", bgImageOpacity: 0.55 };

export const BUILTIN_THEMES: Record<string, ThemeColors> = {
  Midnight: { ...base, primary: "#7c8cff", secondary: "#38d0f0", bg: "#070912", sidebar: "#0b0e1a", card: "#12162a", button: "#3b4bd8", text: "#eef1ff", textMuted: "#8a93b8", border: "#222a4a", highlight: "#a5b0ff", toggle: "#7c8cff", slider: "#38d0f0", graph1: "#7c8cff", graph2: "#38d0f0", graph3: "#c084fc" },
  Obsidian: { ...base, primary: "#f59e0b", secondary: "#fb7185", bg: "#09090b", sidebar: "#0d0d10", card: "#16161a", button: "#d97706", text: "#fafafa", textMuted: "#8b8b95", border: "#27272d", highlight: "#fcd34d", toggle: "#f59e0b", slider: "#fb7185", graph1: "#f59e0b", graph2: "#fb7185", graph3: "#a3e635" },
  Arctic: { ...base, opacity: 0.85, bgImageOpacity: 0.12, primary: "#0284c7", secondary: "#0d9488", bg: "#e8f0f7", sidebar: "#f6f9fc", card: "#ffffff", button: "#0284c7", text: "#0f172a", textMuted: "#5b6b82", border: "#d3dee9", highlight: "#38bdf8", toggle: "#0284c7", slider: "#0d9488", graph1: "#0284c7", graph2: "#0d9488", graph3: "#7c3aed" },
  "Purple Haze": { ...base, primary: "#a855f7", secondary: "#ec4899", bg: "#0e0716", sidebar: "#120a1e", card: "#1b1030", button: "#7e22ce", text: "#f5ecff", textMuted: "#a58bc4", border: "#33204f", highlight: "#d8b4fe", toggle: "#a855f7", slider: "#ec4899", graph1: "#a855f7", graph2: "#ec4899", graph3: "#38bdf8" },
  Crimson: { ...base, primary: "#ef4444", secondary: "#f97316", bg: "#0d0507", sidebar: "#120709", card: "#1d0c10", button: "#b91c1c", text: "#fff1f1", textMuted: "#b28a8e", border: "#3a1519", highlight: "#fca5a5", toggle: "#ef4444", slider: "#f97316", graph1: "#ef4444", graph2: "#f97316", graph3: "#facc15" },
  "Cyber Blue": { ...base, primary: "#00e5ff", secondary: "#2979ff", bg: "#02060d", sidebar: "#040c18", card: "#0a1628", button: "#0091ea", text: "#e6faff", textMuted: "#6f98ad", border: "#12304a", highlight: "#7df3ff", toggle: "#00e5ff", slider: "#2979ff", graph1: "#00e5ff", graph2: "#2979ff", graph3: "#00e676" },
  "Pure Black": { ...base, opacity: 0.9, bgImageOpacity: 0, primary: "#ffffff", secondary: "#a1a1aa", bg: "#000000", sidebar: "#000000", card: "#0b0b0b", button: "#262626", text: "#ffffff", textMuted: "#8a8a8a", border: "#1f1f1f", highlight: "#e5e5e5", toggle: "#ffffff", slider: "#a1a1aa", graph1: "#ffffff", graph2: "#a1a1aa", graph3: "#525252" },
};

export const DEFAULT_THEME = "Midnight";

export function hexToRgb(hex: string): [number, number, number] | null {
  let h = hex.trim().replace("#", "");
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  if (!/^[0-9a-fA-F]{6}$/.test(h)) return null;
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
export const rgbToHex = (r: number, g: number, b: number) =>
  "#" + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");

export function themeVars(t: ThemeColors): Record<string, string> {
  const rgb = (h: string) => (hexToRgb(h) ?? [0, 0, 0]).join(" ");
  return {
    "--c-primary": t.primary, "--c-secondary": t.secondary, "--c-bg": t.bg, "--c-sidebar": t.sidebar, "--c-card": t.card,
    "--c-button": t.button, "--c-text": t.text, "--c-muted": t.textMuted, "--c-border": t.border, "--c-highlight": t.highlight,
    "--c-toggle": t.toggle, "--c-slider": t.slider, "--c-g1": t.graph1, "--c-g2": t.graph2, "--c-g3": t.graph3,
    "--rgb-primary": rgb(t.primary), "--rgb-secondary": rgb(t.secondary), "--rgb-bg": rgb(t.bg), "--rgb-sidebar": rgb(t.sidebar),
    "--rgb-card": rgb(t.card), "--rgb-text": rgb(t.text), "--rgb-border": rgb(t.border),
    "--opacity": String(t.opacity), "--blur": `${t.blur}px`, "--brightness": `${t.brightness}%`,
    "--bg-image": t.bgImage ? `url(${t.bgImage})` : "none", "--bg-image-opacity": String(t.bgImageOpacity),
  };
}

export function validTheme(x: unknown): x is ThemeColors {
  if (!x || typeof x !== "object") return false;
  const o = x as Record<string, unknown>;
  for (const f of COLOR_FIELDS) if (typeof o[f.key] !== "string" || !hexToRgb(o[f.key] as string)) return false;
  return ["opacity", "blur", "brightness"].every((k) => typeof o[k] === "number");
}
