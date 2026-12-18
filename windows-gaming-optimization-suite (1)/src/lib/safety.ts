import type { Tweak } from "./tweaks";

/** Anything matching these (registry paths, value names, service names, commands) is NEVER allowed in a tweak. */
export const FORBIDDEN_PATTERNS: RegExp[] = [
  /defender/i, /windefend/i, /wdfilter/i, /wdboot/i, /wdnissvc/i, /set-mppreference/i, /add-mppreference/i, /mpssvc/i,
  /securityhealth/i, /security center/i, /windows security/i, /\\sense\b/i, /wscsvc/i,
  /advfirewall/i, /firewall/i, /sharedaccess/i, /\bbfe\b/i,
  /deviceguard/i, /credentialguard/i, /hypervisorenforcedcodeintegrity/i, /memoryintegrity/i, /\\control\\lsa/i, /runasppl/i, /hvci/i, /bcdedit/i,
  /wuauserv/i, /usosvc/i, /windowsupdate/i, /trustedinstaller/i, /waasmedic/i, /\\cryptsvc/i,
  /smartscreen/i, /enablelua/i, /uac/i, /remove-item/i, /remove-itemproperty/i,
];

/** Services the agent may change (start type only). Everything else is rejected. */
export const ALLOWED_SERVICES = ["SysMain", "WSearch", "DiagTrack", "MapsBroker", "WMPNetworkSvc", "lfsvc"];

export function forbiddenHit(text: string): string | null {
  for (const p of FORBIDDEN_PATTERNS) if (p.test(text)) return p.source;
  return null;
}

/** Returns a list of problems; empty list = tweak is allowed. */
export function validateTweak(tw: Tweak): string[] {
  const errs: string[] = [];
  if (!tw.ops.length) errs.push("no operations");
  if (tw.recommended && (tw.risk !== "Low" || tw.experimental || tw.evidence !== "documented")) errs.push("recommended flag violates policy");
  if (tw.experimental && tw.recommended) errs.push("experimental tweaks must never be recommended");
  for (const o of tw.ops) {
    const blob = JSON.stringify(o);
    const hit = forbiddenHit(blob);
    if (hit) errs.push(`forbidden target (${hit}) in ${blob.slice(0, 120)}`);
    if (o.t === "reg") {
      if (!/^[A-Za-z0-9 _.\-{}\\]+$/.test(o.path)) errs.push(`invalid registry path: ${o.path}`);
      if (o.path.startsWith("\\") || o.path.endsWith("\\")) errs.push(`registry path must not start/end with backslash: ${o.path}`);
      if (!o.name) errs.push("empty registry value name");
      if (o.type === "DWord" && typeof o.value === "number" && (o.value < 0 || o.value > 0xffffffff)) errs.push(`DWord out of range: ${o.value}`);
      if (o.type === "DWord" && typeof o.value !== "number") errs.push("DWord requires a number");
      if (o.type === "Binary" && !/^([0-9a-fA-F]{2})+$/.test(String(o.value))) errs.push("Binary requires hex string");
    }
    if (o.t === "svc" && !ALLOWED_SERVICES.includes(o.name)) errs.push(`service not on allow-list: ${o.name}`);
    if (o.t === "power") {
      if (!/^[0-9a-f-]{36}$/.test(o.sub) || !/^[0-9a-f-]{36}$/.test(o.setting)) errs.push("invalid power GUID");
    }
  }
  return errs;
}

/** Windows/system processes that are never suspended, closed or priority-changed. */
export const CRITICAL_PROCESSES = [
  "system", "system idle process", "registry", "memory compression", "smss.exe", "csrss.exe", "wininit.exe", "services.exe", "lsass.exe",
  "winlogon.exe", "svchost.exe", "dwm.exe", "explorer.exe", "fontdrvhost.exe", "sihost.exe", "taskhostw.exe", "ctfmon.exe", "audiodg.exe",
  "runtimebroker.exe", "shellexperiencehost.exe", "startmenuexperiencehost.exe", "searchhost.exe", "textinputhost.exe", "conhost.exe",
  "wmiprvse.exe", "dllhost.exe", "lockapp.exe", "spoolsv.exe", "wudfhost.exe", "dashost.exe", "securityhealthservice.exe",
  "securityhealthsystray.exe", "msmpeng.exe", "nissrv.exe", "mpdefendercoreservice.exe", "smartscreen.exe", "sgrmbroker.exe", "ntoskrnl.exe",
  "wlanext.exe", "lsaiso.exe", "userinit.exe", "backgroundtaskhost.exe", "applicationframehost.exe", "searchindexer.exe", "msedgewebview2.exe",
  "nvdisplay.container.exe", "nvcontainer.exe", "amddvr.exe", "radeonsoftware.exe", "igfxem.exe", "powershell.exe", "pwsh.exe", "cmd.exe",
  "taskmgr.exe", "nexus-agent",
];

export type ListEntry = { name: string; kind: "white" | "black"; label?: string; builtin?: boolean };

/** Applications that must NEVER be closed or suspended by default. */
export const DEFAULT_WHITELIST: { label: string; names: string[] }[] = [
  { label: "Discord", names: ["discord.exe", "update.exe"] },
  { label: "Spotify", names: ["spotify.exe", "spotifywebhelper.exe"] },
  { label: "Brave Browser", names: ["brave.exe"] },
  { label: "Crosshair X", names: ["crosshairx.exe", "crosshair x.exe"] },
  { label: "Steam", names: ["steam.exe", "steamwebhelper.exe", "steamservice.exe", "gameoverlayui.exe"] },
  { label: "NVIDIA App", names: ["nvidia app.exe", "nvidia overlay.exe", "nvcontainer.exe", "nvsphelper64.exe", "nvidia share.exe"] },
  { label: "Logitech G HUB", names: ["lghub.exe", "lghub_agent.exe", "lghub_updater.exe", "lghub_system_tray.exe"] },
  { label: "MSI Afterburner", names: ["msiafterburner.exe"] },
  { label: "RTSS (RivaTuner)", names: ["rtss.exe", "rtsshooksloader64.exe", "rtsshooksloader.exe", "encoderserver.exe"] },
];

/** Known, optional background apps that Gamemode may pause (suspend) when not whitelisted. */
export const PAUSE_CATALOG: { name: string; label: string; why: string }[] = [
  { name: "onedrive.exe", label: "OneDrive sync", why: "Cloud sync can hit the disk and network during a match." },
  { name: "ms-teams.exe", label: "Microsoft Teams", why: "Chat/meeting client, high idle RAM." },
  { name: "teams.exe", label: "Microsoft Teams (classic)", why: "Chat/meeting client, high idle RAM." },
  { name: "skype.exe", label: "Skype", why: "Rarely needed while gaming." },
  { name: "dropbox.exe", label: "Dropbox sync", why: "Background file sync." },
  { name: "googledrivefs.exe", label: "Google Drive sync", why: "Background file sync." },
  { name: "googleupdate.exe", label: "Google Updater", why: "Update checks are not needed mid-game." },
  { name: "adobeupdateservice.exe", label: "Adobe updater", why: "Update checks are not needed mid-game." },
  { name: "ccxprocess.exe", label: "Adobe CCX", why: "Creative Cloud helper." },
  { name: "creative cloud.exe", label: "Adobe Creative Cloud", why: "Creative Cloud helper." },
  { name: "adobe desktop service.exe", label: "Adobe Desktop Service", why: "Creative Cloud helper." },
  { name: "widgets.exe", label: "Windows Widgets", why: "Widget board WebView host." },
  { name: "phoneexperiencehost.exe", label: "Phone Link", why: "Phone sync host." },
  { name: "yourphone.exe", label: "Phone Link (legacy)", why: "Phone sync host." },
  { name: "slack.exe", label: "Slack", why: "Chat client." },
  { name: "zoom.exe", label: "Zoom", why: "Meeting client." },
  { name: "epicgameslauncher.exe", label: "Epic Games Launcher (if not playing Fortnite)", why: "Launcher is not needed once a game is running." },
  { name: "battle.net.exe", label: "Battle.net", why: "Launcher is not needed once a game is running." },
  { name: "origin.exe", label: "EA Origin", why: "Launcher is not needed once a game is running." },
  { name: "icloudservices.exe", label: "iCloud services", why: "Background sync." },
  { name: "itunes.exe", label: "iTunes", why: "Media player." },
  { name: "wallpaper32.exe", label: "Wallpaper Engine", why: "Animated wallpapers use GPU (pause is optional)." },
  { name: "wallpaper64.exe", label: "Wallpaper Engine", why: "Animated wallpapers use GPU." },
];

export type Classification = "critical" | "whitelisted" | "blacklisted" | "recommend-pause" | "game" | "unknown";

export const GAME_EXES = ["fortniteclient-win64-shipping.exe", "cs2.exe", "rustclient.exe", "robrun.exe"];

export function classifyProcess(name: string, white: string[], black: string[]): { cls: Classification; reason: string } {
  const n = name.toLowerCase();
  const nExe = n.endsWith(".exe") ? n : `${n}.exe`;
  if (CRITICAL_PROCESSES.includes(n) || CRITICAL_PROCESSES.includes(nExe)) return { cls: "critical", reason: "Protected Windows / driver / security process. Never touched." };
  if (white.includes(n) || white.includes(nExe)) return { cls: "whitelisted", reason: "On your whitelist. Never closed or suspended." };
  if (GAME_EXES.includes(nExe)) return { cls: "game", reason: "Supported game executable." };
  if (black.includes(n) || black.includes(nExe)) return { cls: "blacklisted", reason: "On your blacklist: eligible to be paused by Gamemode." };
  const c = PAUSE_CATALOG.find((p) => p.name === n || p.name === nExe);
  if (c) return { cls: "recommend-pause", reason: c.why };
  return { cls: "unknown", reason: "Unknown to Nexus. It will not be touched; review it manually." };
}

export function defaultWhitelistNames(): string[] {
  return DEFAULT_WHITELIST.flatMap((w) => w.names);
}
