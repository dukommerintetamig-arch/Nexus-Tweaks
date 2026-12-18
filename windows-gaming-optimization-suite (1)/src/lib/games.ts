export type GmAction = { id: string; label: string; desc: string; tier: "safe" | "competitive"; admin: boolean };

export const GM_ACTIONS: GmAction[] = [
  { id: "pause-bloat", label: "Pause known optional background apps", desc: "Suspends apps from Nexus' catalog (OneDrive sync, Teams, updaters, launchers...) that are running and not whitelisted. They are resumed on restore. Nothing is closed.", tier: "safe", admin: false },
  { id: "game-priority", label: "Raise game process priority to High", desc: "Sets the detected game process to High (never Realtime). Original priority is restored when the game exits.", tier: "safe", admin: false },
  { id: "power-plan", label: "Switch to High performance power plan", desc: "Activates the High performance plan while gaming; your previous plan is re-activated on restore.", tier: "safe", admin: false },
  { id: "mute-toasts", label: "Mute toast notifications", desc: "Temporarily disables toast banners. Your original setting is restored afterwards.", tier: "safe", admin: false },
  { id: "dvr-off", label: "Pause background game recording", desc: "Temporarily disables Game DVR background capture. Restored afterwards.", tier: "competitive", admin: false },
  { id: "pause-blacklist", label: "Pause apps on your blacklist", desc: "Suspends running processes you added to the blacklist (whitelist always wins; critical Windows processes are always refused).", tier: "competitive", admin: false },
  { id: "stop-services", label: "Temporarily stop non-essential services", desc: "Stops SysMain, Windows Search, DiagTrack and Maps Broker while gaming and starts them again afterwards. None are security or core OS services.", tier: "competitive", admin: true },
];

export const GM_MODES = {
  safe: { label: "Safe Mode", desc: "Only low-risk, instantly reversible actions.", actions: GM_ACTIONS.filter((a) => a.tier === "safe").map((a) => a.id) },
  competitive: { label: "Competitive Mode", desc: "Safe actions plus additional reversible gaming optimizations.", actions: GM_ACTIONS.map((a) => a.id) },
  custom: { label: "Custom Mode", desc: "You choose each action individually.", actions: [] as string[] },
} as const;
export type GmMode = keyof typeof GM_MODES;

export type ProfileData = {
  exe: string;
  tweaks: string[];
  gameConfig: string[];
  performance: string[];
  input: string[];
  background: { mode: GmMode; actions: string[]; note: string };
  graphics: string[];
  resolution: string;
  fpsCap: string;
  network: { enabled: boolean; tweaks: string[]; notes: string };
  colorPreset: string;
  configPath: string;
  verified: boolean; // does Nexus have verified knowledge of this title?
  disclaimer: string;
};

const common = ["gaming-game-mode", "gaming-gamedvr-capture-off", "gaming-bg-recording-off", "gaming-gamebar-startup-panel", "gaming-stickykeys-flags", "input-mouse-accel-off", "input-pointer-speed-6", "input-usb-selective-suspend", "gpu-windowed-optimizations"];
const DISC = "Nexus does not guarantee FPS gains. Benchmark before and after (in-game benchmark, CapFrameX or PresentMon) and undo anything that does not help on your PC.";

export const DEFAULT_PROFILES: { slug: string; game: string; name: string; data: ProfileData }[] = [
  {
    slug: "fortnite", game: "Fortnite", name: "Fortnite - Competitive",
    data: {
      exe: "FortniteClient-Win64-Shipping.exe", tweaks: [...common, "gaming-fse-behavior"],
      gameConfig: ["Rendering Mode: 'Performance' (lowest visual load) for max FPS, or DirectX 11 for stability. DirectX 12 can help on newer GPUs but increases shader stutter risk.", "Enable NVIDIA Reflex: 'On + Boost' in Settings > Video if your GPU supports it.", "3D Resolution 100% unless GPU-bound; lower Mesh/Textures only if you are VRAM limited.", "Config file: %LOCALAPPDATA%\\FortniteGame\\Saved\\Config\\WindowsClient\\GameUserSettings.ini - Nexus never edits it; back it up before manual changes."],
      performance: ["Close the Epic launcher overlay if unused.", "Use 'Windowed Fullscreen' if you alt-tab often; 'Fullscreen' for the lowest latency on single-monitor play.", "Verify Game Mode is on (applied by this profile)."],
      input: ["Pointer acceleration off (applied by this profile).", "Use raw-input friendly DPI (800-1600) and in-game sensitivity rather than Windows pointer speed.", "Enable Reflex Boost and cap FPS below the GPU-bound limit to keep render queue empty."],
      background: { mode: "competitive", actions: GM_MODES.competitive.actions, note: "Discord, Spotify, Brave, Steam and the other whitelist items are never touched." },
      graphics: ["View Distance: Medium-Epic (visibility of players), Shadows: Off or Low, Anti-aliasing: Off/TAA depending on preference, Effects: Low, Post-processing: Low.", "Motion blur and Ray Tracing: Off."],
      resolution: "Native resolution of your monitor. Stretched lower resolutions (e.g. 1728x1080) are a personal preference and increase FPS only when GPU-bound.",
      fpsCap: "Monitor refresh rate x1 to x2 (e.g. 240 Hz -> cap 240-360). With Reflex enabled, a cap ~3 FPS below refresh keeps VRR smooth.",
      network: { enabled: false, tweaks: ["net-delivery-opt-http", "net-wifi-max-performance"], notes: "Prefer wired Ethernet. Fortnite uses UDP so Nagle tweaks do not help." },
      colorPreset: "Competitive", configPath: "%LOCALAPPDATA%\\FortniteGame\\Saved\\Config\\WindowsClient\\GameUserSettings.ini", verified: true, disclaimer: DISC,
    },
  },
  {
    slug: "cs2", game: "Counter-Strike 2", name: "CS2 - Competitive",
    data: {
      exe: "cs2.exe", tweaks: [...common],
      gameConfig: ["Enable 'NVIDIA Reflex Low Latency' (Settings > Video > Advanced) on supported GPUs.", "Launch options (Steam > CS2 > Properties): -novid -nojoy. Avoid obscure launch options; most legacy CS:GO options do nothing in CS2.", "fps_max 0 for uncapped, or a value ~2x your refresh rate if you see inconsistent frame times.", "Config: <Steam>\\userdata\\<id>\\730\\local\\cfg\\cs2_user_convars_0_slot0.vcfg - copy it before manual edits."],
      performance: ["Close hardware-accelerated overlays you do not need (Steam, Discord overlays are allowed, just disable ones you do not use).", "Make sure the game is on the dedicated GPU in Windows Graphics settings."],
      input: ["Raw input: On in CS2 settings.", "Pointer acceleration off (applied).", "1000 Hz mouse polling is plenty; 4000+ Hz can reduce FPS on weaker CPUs - measure."],
      background: { mode: "competitive", actions: GM_MODES.competitive.actions, note: "Whitelist protects Steam, Discord, Spotify, Brave, Crosshair X, NVIDIA App, G HUB, Afterburner, RTSS." },
      graphics: ["Shadow quality: High (better visibility of players), Model/Texture detail: Medium-High, Boost Player Contrast: Enabled, Anti-aliasing: MSAA 4x (or CMAA2 for more FPS), Global Shadow Quality High, Ambient occlusion: Disabled."],
      resolution: "Both are valid: native 16:9 for clarity; 4:3 (1280x960 / 1440x1080) stretched is a preference that enlarges models and slightly raises FPS when GPU-bound.",
      fpsCap: "fps_max 0 (uncapped) when CPU-bound. If frame-time spikes appear, cap at ~2-3x refresh.",
      network: { enabled: true, tweaks: ["net-delivery-opt-http", "net-wifi-max-performance"], notes: "CS2 uses UDP; the Nagle tweak will not help. Use cl_updaterate defaults (server controlled). Wired Ethernet recommended." },
      colorPreset: "Competitive", configPath: "<Steam>\\userdata\\<id>\\730\\local\\cfg\\cs2_user_convars_0_slot0.vcfg", verified: true, disclaimer: DISC,
    },
  },
  {
    slug: "rust", game: "Rust", name: "Rust - Balanced Performance",
    data: {
      exe: "RustClient.exe", tweaks: [...common, "ram-edge-startup-boost", "ram-edge-background-mode"],
      gameConfig: ["Launch options: -window-mode exclusive (fullscreen) and -high (optional, sets CPU priority).", "F1 console: gc.buffer 4096 reserves more memory for the garbage collector (needs 16 GB+); lower it if you have 16 GB or less in total.", "graphics.lod / graphics.quality are the main CPU/GPU load sliders. Grass Displacement and Ambient Occlusion are expensive.", "Config: <Steam>\\steamapps\\common\\Rust\\cfg\\client.cfg - back it up before manual edits."],
      performance: ["Rust is memory hungry: close browsers with many tabs (your whitelisted Brave is never closed by Nexus).", "Install on an SSD to reduce hitching when streaming in the world."],
      input: ["Pointer acceleration off (applied).", "Consider raw input DPI 800 and in-game sensitivity."],
      background: { mode: "competitive", actions: GM_MODES.competitive.actions, note: "Competitive mode pauses optional background apps only." },
      graphics: ["Draw distance 1500-2000, Shadow quality 1-2, Grass displacement Off, Ambient occlusion Off, Reflections Low, Particle quality Low."],
      resolution: "Native resolution; use render scale / upscaling (DLSS/FSR in newer builds) before dropping the output resolution.",
      fpsCap: "fps.limit 0 when CPU-bound; otherwise cap near refresh rate to keep frame times consistent.",
      network: { enabled: false, tweaks: ["net-delivery-opt-http", "net-wifi-max-performance"], notes: "Rust uses UDP. Keep optional network tweaks off unless Delivery Optimization or Wi-Fi power saving is an issue." },
      colorPreset: "High Visibility", configPath: "<Steam>\\steamapps\\common\\Rust\\cfg\\client.cfg", verified: true, disclaimer: DISC,
    },
  },
  {
    slug: "robrun", game: "RobRun", name: "RobRun - Generic Competitive",
    data: {
      exe: "RobRun.exe", tweaks: [...common],
      gameConfig: ["Nexus has no verified, title-specific knowledge of RobRun. This profile applies safe generic Windows gaming settings only.", "Set the real executable name above (Customize) so auto-activation can detect the game.", "Check the game's own graphics menu for an FPS limit, V-Sync and a low-latency option."],
      performance: ["Run the game from an SSD.", "Update your GPU driver."],
      input: ["Pointer acceleration off (applied)."],
      background: { mode: "safe", actions: GM_MODES.safe.actions, note: "Starts in Safe mode because no game-specific data is available." },
      graphics: ["Start from the lowest preset and raise textures first if VRAM allows."],
      resolution: "Native resolution; reduce render scale first if the game has the option.",
      fpsCap: "Cap 3 FPS below your refresh rate with VRR, or at refresh rate without it.",
      network: { enabled: false, tweaks: ["net-delivery-opt-http"], notes: "Unknown netcode - leave optional network tweaks off." },
      colorPreset: "Balanced", configPath: "", verified: false, disclaimer: DISC,
    },
  },
];

export type DisplayVals = { vibrance: number; saturation: number; brightness: number; contrast: number; gamma: number; r: number; g: number; b: number; temp: number };
export const NEUTRAL: DisplayVals = { vibrance: 50, saturation: 100, brightness: 0, contrast: 100, gamma: 1, r: 100, g: 100, b: 100, temp: 6500 };
const d = (o: Partial<DisplayVals>): DisplayVals => ({ ...NEUTRAL, ...o });

export const DEFAULT_DISPLAY_PRESETS: { game: string; name: string; values: DisplayVals }[] = [
  { game: "Fortnite", name: "Competitive", values: d({ vibrance: 65, saturation: 110, contrast: 108, gamma: 1.05 }) },
  { game: "Fortnite", name: "High Vibrance", values: d({ vibrance: 80, saturation: 125, contrast: 105 }) },
  { game: "Fortnite", name: "Natural", values: d({}) },
  { game: "Fortnite", name: "Deep Contrast", values: d({ contrast: 125, gamma: 0.95, brightness: -4 }) },
  { game: "CS2", name: "Competitive", values: d({ vibrance: 70, saturation: 115, contrast: 110, gamma: 1.1 }) },
  { game: "CS2", name: "High Visibility", values: d({ vibrance: 75, brightness: 6, contrast: 112, gamma: 1.2 }) },
  { game: "CS2", name: "Balanced", values: d({ vibrance: 58, saturation: 105, contrast: 104 }) },
  { game: "CS2", name: "Dark Contrast", values: d({ contrast: 122, gamma: 0.95, brightness: -3, saturation: 105 }) },
  { game: "Rust", name: "Natural", values: d({}) },
  { game: "Rust", name: "High Visibility", values: d({ vibrance: 65, brightness: 5, contrast: 110, gamma: 1.15 }) },
  { game: "Rust", name: "Enhanced Colors", values: d({ vibrance: 72, saturation: 120, contrast: 106 }) },
  { game: "RobRun", name: "Competitive", values: d({ vibrance: 65, saturation: 110, contrast: 108 }) },
  { game: "RobRun", name: "High Vibrance", values: d({ vibrance: 80, saturation: 125 }) },
  { game: "RobRun", name: "Balanced", values: d({ vibrance: 56, saturation: 104, contrast: 103 }) },
];

export const DISPLAY_CAPS: { control: string; support: string; how: string; ok: boolean }[] = [
  { control: "Digital Vibrance", ok: false, support: "NVIDIA GPUs only, through NVAPI", how: "Needs a native process calling NVAPI. This web console cannot apply it; presets are stored and previewed here. AMD has its own saturation control in Adrenalin; Intel has no equivalent API." },
  { control: "Gamma / brightness / contrast / RGB / temperature", ok: true, support: "Windows GDI gamma ramp (SetDeviceGammaRamp)", how: "Can be applied by the Nexus PowerShell agent through the display gamma ramp. Some drivers and HDR mode clamp or ignore the ramp. Reset restores a linear ramp." },
  { control: "Saturation", ok: false, support: "GPU driver control panels (NVIDIA/AMD) only", how: "The Windows gamma ramp cannot change saturation. The preview shows the intended look; apply it in your GPU control panel." },
  { control: "Display colour profiles (ICC)", ok: true, support: "Windows Color Management (ICC) via colour profile association", how: "Associate an ICC profile in Windows Settings > Display > Color profile." },
];
