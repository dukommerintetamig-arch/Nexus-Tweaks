/**
 * NEXUS OPTIMIZER - Optimization library.
 *
 * Every entry is DATA, executed by the generated PowerShell agent (see scripts.ts).
 * Rules enforced by safety.ts + tests/safety.test.ts:
 *  - no Defender / Security Center / Firewall / VBS / Memory Integrity / Windows Update security keys
 *  - registry changes only touch single values (never delete keys); the original value (or its absence)
 *    is recorded before each change and restored on undo
 *  - only services on an explicit allow-list may be touched, and only their start type
 */

export const CATEGORIES = [
  "Gaming",
  "CPU",
  "GPU",
  "RAM",
  "Windows",
  "Input Latency",
  "Network",
  "Storage",
  "Startup",
  "Background Processes",
  "Graphics",
  "Power Management",
] as const;
export type Category = (typeof CATEGORIES)[number];
export type Risk = "Low" | "Medium" | "High";
export type Evidence = "documented" | "situational" | "unproven";

export type RegType = "DWord" | "String" | "Binary";
export type Op =
  | { t: "reg"; hive: "HKCU" | "HKLM"; path: string; name: string; type: RegType; value: number | string }
  | { t: "regEach"; hive: "HKLM"; base: string; name: string; type: RegType; value: number | string }
  | { t: "power"; sub: string; setting: string; value: number }
  | { t: "svc"; name: string; start: "Disabled" | "Manual" }
  | { t: "ps"; read: string; apply: string; restore: string; expect?: string; check?: string };

export type Tweak = {
  id: string;
  cat: Category;
  name: string;
  desc: string;
  benefit: string;
  risk: Risk;
  admin: boolean;
  recommended: boolean;
  experimental: boolean;
  reboot: boolean;
  evidence: Evidence;
  ops: Op[];
};

type Opts = { risk?: Risk; rec?: boolean; x?: boolean; reboot?: boolean; ev?: Evidence };

const bs = (p: string) => p.replace(/\//g, "\\");
const cu = (path: string, name: string, value: number | string, type: RegType = "DWord"): Op => ({ t: "reg", hive: "HKCU", path: bs(path), name, type, value });
const lm = (path: string, name: string, value: number | string, type: RegType = "DWord"): Op => ({ t: "reg", hive: "HKLM", path: bs(path), name, type, value });
const pw = (sub: string, setting: string, value: number): Op => ({ t: "power", sub, setting, value });
const sv = (name: string, start: "Disabled" | "Manual"): Op => ({ t: "svc", name, start });
const ps = (read: string, apply: string, restore: string, expect?: string, check?: string): Op => ({ t: "ps", read, apply, restore, expect, check });

const list: Tweak[] = [];
function t(cat: Category, id: string, name: string, desc: string, benefit: string, o: Opts, ...ops: Op[]) {
  const admin = ops.some((x) => (x.t === "reg" || x.t === "regEach") ? x.hive === "HKLM" : true);
  const risk: Risk = o.risk ?? "Low";
  const ev: Evidence = o.ev ?? "situational";
  const x = !!o.x;
  list.push({
    id, cat, name, desc, benefit, risk, admin,
    recommended: !!o.rec && risk === "Low" && ev === "documented" && !x,
    experimental: x, reboot: !!o.reboot, evidence: ev, ops,
  });
}

const PROC = "54533251-82be-4824-96c1-47b60b740d00";
const MM = "SOFTWARE/Microsoft/Windows NT/CurrentVersion/Multimedia/SystemProfile";
const GCS = "System/GameConfigStore";
const PERS = "Software/Microsoft/Windows/CurrentVersion/Themes/Personalize";
const EXPADV = "Software/Microsoft/Windows/CurrentVersion/Explorer/Advanced";
const CDM = "Software/Microsoft/Windows/CurrentVersion/ContentDeliveryManager";
const GFX = "SYSTEM/CurrentControlSet/Control/GraphicsDrivers";
const SA = "Software/Microsoft/Windows/CurrentVersion/Explorer/StartupApproved/Run";
const DISABLED_BIN = "030000000000000000000000";

// ───────────── GAMING ─────────────
t("Gaming", "gaming-game-mode", "Enable Windows Game Mode", "Turns on Windows' built-in Game Mode so the scheduler prioritises the foreground game and suppresses driver installs/Update restarts while playing.", "Lower background interference while a game is in the foreground.", { rec: true, ev: "documented" }, cu("Software/Microsoft/GameBar", "AutoGameModeEnabled", 1), cu("Software/Microsoft/GameBar", "AllowAutoGameMode", 1));
t("Gaming", "gaming-gamedvr-capture-off", "Disable Xbox Game DVR capture", "Stops the Game DVR capture hooks from being injected into games. Game Bar clip recording will not work while this is applied.", "Removes capture-hook overhead in games you do not record.", { rec: true, ev: "documented" }, cu(GCS, "GameDVR_Enabled", 0), cu("Software/Microsoft/Windows/CurrentVersion/GameDVR", "AppCaptureEnabled", 0));
t("Gaming", "gaming-bg-recording-off", "Disable background recording", "Disables 'record what happened' buffering that continuously encodes gameplay in the background.", "Frees GPU encoder and disk bandwidth used by the rolling clip buffer.", { rec: true, ev: "documented" }, cu("Software/Microsoft/Windows/CurrentVersion/GameDVR", "HistoricalCaptureEnabled", 0));
t("Gaming", "gaming-gamebar-startup-panel", "Hide Game Bar startup tips", "Stops the Game Bar startup panel / tips from popping up when a game starts.", "Avoids pop-ups that can pull focus out of a game.", { rec: true, ev: "documented" }, cu("Software/Microsoft/GameBar", "ShowStartupPanel", 0));
t("Gaming", "gaming-gamebar-controller", "Controller button no longer opens Game Bar", "Disables opening Game Bar with the Xbox/Nexus controller button.", "Prevents accidental overlays during controller play.", { rec: true, ev: "documented" }, cu("Software/Microsoft/GameBar", "UseNexusForGameBarEnabled", 0));
t("Gaming", "gaming-gamedvr-policy", "Disable Game DVR via policy", "Machine-wide policy that disables Game DVR for all users. Shows 'managed by your organisation' in Settings.", "Same as capture-off, enforced for all users.", { ev: "documented" }, lm("SOFTWARE/Policies/Microsoft/Windows/GameDVR", "AllowGameDVR", 0));
t("Gaming", "gaming-fse-behavior", "Prefer exclusive-fullscreen behaviour", "Sets the per-user Game Config Store flags that disable DWM-composed 'fullscreen optimizations' behaviour for fullscreen games.", "May reduce latency on titles where the flip-model path is worse. Measure with your own FPS/latency tools.", { ev: "situational" }, cu(GCS, "GameDVR_FSEBehaviorMode", 2), cu(GCS, "GameDVR_HonorUserFSEBehaviorMode", 1), cu(GCS, "GameDVR_FSEBehavior", 2), cu(GCS, "GameDVR_DXGIHonorFSEWindowsCompatible", 1));
t("Gaming", "gaming-mmcss-games-gpu", "MMCSS 'Games' task - GPU priority 8", "Raises the GPU priority value of the multimedia scheduler's Games task (documented MMCSS parameter; default 8 on current Windows, older installs vary).", "Ensures the documented maximum is used. No gain if already 8.", { ev: "situational" }, lm(`${MM}/Tasks/Games`, "GPU Priority", 8));
t("Gaming", "gaming-mmcss-games-prio", "MMCSS 'Games' task - CPU priority 6", "Sets the MMCSS Games task priority to 6 and scheduling category to High.", "Slightly favours game threads registered with MMCSS over other multimedia tasks.", { ev: "situational" }, lm(`${MM}/Tasks/Games`, "Priority", 6), lm(`${MM}/Tasks/Games`, "Scheduling Category", "High", "String"), lm(`${MM}/Tasks/Games`, "SFIO Priority", "High", "String"));
t("Gaming", "gaming-toasts-off", "Mute toast notifications", "Turns off all app toast banners. Re-enable any time by undoing.", "Prevents notification pop-ups and sounds interrupting a match.", { ev: "documented" }, cu("Software/Microsoft/Windows/CurrentVersion/PushNotifications", "ToastEnabled", 0));
t("Gaming", "gaming-stickykeys-flags", "Disable Sticky Keys shortcut prompt", "Disables the 5x-Shift popup that can minimise a fullscreen game.", "Avoids losing focus on rapid Shift presses.", { rec: true, ev: "documented" }, cu("Control Panel/Accessibility/StickyKeys", "Flags", "506", "String"));

// ───────────── INPUT LATENCY ─────────────
t("Input Latency", "input-mouse-accel-off", "Disable pointer acceleration", "Turns off 'Enhance pointer precision' so cursor movement is linear (1:1 with hand movement). Takes effect after sign-out.", "Consistent aim muscle-memory. Not an FPS change.", { rec: true, ev: "documented" }, cu("Control Panel/Mouse", "MouseSpeed", "0", "String"), cu("Control Panel/Mouse", "MouseThreshold1", "0", "String"), cu("Control Panel/Mouse", "MouseThreshold2", "0", "String"));
t("Input Latency", "input-pointer-speed-6", "Pointer speed 6/11 (1:1 scaling)", "Sets the Windows pointer-speed slider to the default notch that does not scale raw mouse counts.", "Avoids pointer scaling in desktop and games using Windows cursor.", { rec: true, ev: "documented" }, cu("Control Panel/Mouse", "MouseSensitivity", "10", "String"));
t("Input Latency", "input-keyboard-repeat", "Fastest keyboard repeat rate", "Minimum repeat delay and maximum repeat speed in Windows.", "Faster repeat in menus and text. Games with raw input are unaffected.", { ev: "situational" }, cu("Control Panel/Keyboard", "KeyboardDelay", "0", "String"), cu("Control Panel/Keyboard", "KeyboardSpeed", "31", "String"));
t("Input Latency", "input-filterkeys-prompt", "Disable Filter Keys shortcut prompt", "Disables the hold-Right-Shift-8-seconds Filter Keys prompt.", "Avoids a focus-stealing dialog.", { ev: "documented" }, cu("Control Panel/Accessibility/Keyboard Response", "Flags", "122", "String"));
t("Input Latency", "input-togglekeys-prompt", "Disable Toggle Keys shortcut prompt", "Disables the hold-Num-Lock-5-seconds Toggle Keys prompt.", "Avoids a focus-stealing dialog.", { ev: "documented" }, cu("Control Panel/Accessibility/ToggleKeys", "Flags", "58", "String"));
t("Input Latency", "input-usb-selective-suspend", "Disable USB selective suspend (AC power)", "Stops Windows from suspending idle USB ports/hubs while on AC power.", "Prevents wake-up hiccups on mice, keyboards and headsets.", { rec: true, ev: "documented" }, pw("2a737441-1930-4402-8d77-b2bebba308a3", "48e6b7a6-50f5-4dfd-9a8e-5ea30d6c0bbc", 0));
t("Input Latency", "input-timer-resolution", "Honor global timer-resolution requests", "Restores pre-Windows-10-2004 behaviour where one app's high-resolution timer request applies system-wide.", "Can change frame pacing in some engines. Raises idle power. Experimental - measure first.", { x: true, ev: "unproven", reboot: true }, lm("SYSTEM/CurrentControlSet/Control/Session Manager/kernel", "GlobalTimerResolutionRequests", 1));
t("Input Latency", "input-touch-feedback-off", "Disable touch visual feedback", "Turns off touch contact/gesture visualisations.", "Minor GPU/DWM work saved on touch devices.", { ev: "situational" }, cu("Control Panel/Cursors", "ContactVisualization", 0), cu("Control Panel/Cursors", "GestureVisualization", 0));
t("Input Latency", "input-mouse-hover-time", "Faster mouse hover time", "Reduces tooltip / hover delay from 400 ms to 100 ms.", "Snappier UI feedback in Windows apps.", { ev: "situational" }, cu("Control Panel/Mouse", "MouseHoverTime", "100", "String"));

// ───────────── CPU ─────────────
t("CPU", "cpu-system-responsiveness", "MMCSS SystemResponsiveness 10%", "Lowers the share of CPU reserved for low-priority multimedia tasks (default 20).", "Marginally more CPU headroom for foreground apps. Gains are small and workload dependent.", { ev: "situational" }, lm(MM, "SystemResponsiveness", 10));
t("CPU", "cpu-win32-priority-sep", "Foreground quantum boost (0x26)", "Sets Win32PrioritySeparation to short, fixed, 3:1 foreground boost.", "Favours the foreground window's threads. Community-reported, effect varies by CPU.", { ev: "situational" }, lm("SYSTEM/CurrentControlSet/Control/PriorityControl", "Win32PrioritySeparation", 38));
t("CPU", "cpu-power-throttling-off", "Disable Power Throttling", "Disables Windows' EcoQoS/Power Throttling that slows background threads to save power.", "Prevents throttling of tools running in the background. Higher power use on laptops.", { ev: "documented" }, lm("SYSTEM/CurrentControlSet/Control/Power/PowerThrottling", "PowerThrottlingOff", 1));
t("CPU", "cpu-core-parking-min", "Core parking: minimum 100% cores (AC)", "Keeps all logical cores unparked while on AC power.", "Removes core wake-up latency. Mostly relevant on CPUs/plans that park aggressively.", { ev: "situational" }, pw(PROC, "0cc5b647-c1df-4637-891a-dec35c318583", 100));
t("CPU", "cpu-core-parking-max", "Core parking: maximum 100% cores (AC)", "Allows 100% of cores to be active on AC.", "Makes sure the plan never caps active cores.", { ev: "situational" }, pw(PROC, "ea062031-0e34-4ff1-9b6d-eb1059334028", 100));
t("CPU", "cpu-min-state-100", "Minimum processor state 100% (AC)", "Prevents the CPU from down-clocking at idle on AC power.", "Removes ramp-up latency, at the cost of heat and idle power.", { risk: "Medium", ev: "situational" }, pw(PROC, "893dee8e-2bef-41e0-89c6-b55d0929964c", 100));
t("CPU", "cpu-boost-aggressive", "Processor boost mode: Aggressive (AC)", "Selects the most aggressive turbo/boost policy.", "Faster boost ramp. Thermals permitting.", { ev: "situational" }, pw(PROC, "be337238-0d82-4146-a960-4f3749d470c7", 2));
t("CPU", "cpu-epp-performance", "Energy performance preference: 0 (AC)", "Tells HWP-capable CPUs to favour performance over efficiency.", "Faster frequency response on Intel HWP / AMD CPPC systems.", { ev: "situational" }, pw(PROC, "36687f9e-e3a5-4dbf-b1dc-15eb381c6863", 0));

// ───────────── GPU ─────────────
t("GPU", "gpu-hags-on", "Enable Hardware-accelerated GPU scheduling", "Lets the GPU manage its own VRAM scheduling (requires WDDM 2.7+ driver, GTX 10-series / RX 5000 or newer).", "Benefit is driver/game specific; some titles are slower. Benchmark before keeping.", { risk: "Medium", ev: "situational", reboot: true }, lm(GFX, "HwSchMode", 2));
t("GPU", "gpu-hags-off", "Disable Hardware-accelerated GPU scheduling", "Forces HAGS off. Useful for troubleshooting stutter or frame-generation incompatibilities.", "Fixes issues on some driver/game combinations.", { ev: "situational", reboot: true }, lm(GFX, "HwSchMode", 1));
t("GPU", "gpu-tdr-delay", "Increase GPU timeout (TDR delay 10s)", "Extends the driver watchdog timeout from 2s to 10s.", "Avoids driver resets during heavy shader compilation. Stability, not FPS.", { ev: "documented", reboot: true }, lm(GFX, "TdrDelay", 10));
t("GPU", "gpu-mpo-off", "Disable Multiplane Overlay (MPO)", "Disables MPO in DWM. Known workaround for flicker, black-screen or stutter on some NVIDIA/AMD drivers.", "Troubleshooting only. May increase GPU/power use on some systems.", { x: true, ev: "situational", reboot: true }, lm("SOFTWARE/Microsoft/Windows/Dwm", "OverlayTestMode", 5));
t("GPU", "gpu-nv-telemetry-optout", "Opt out of NVIDIA telemetry", "Sets the NVIDIA Control Panel opt-in preference to 'off'.", "Less background telemetry from NVIDIA components.", { ev: "documented" }, lm("SOFTWARE/NVIDIA Corporation/NvControlPanel2/Client", "OptInOrOutPreference", 0));
t("GPU", "gpu-windowed-optimizations", "Optimizations for windowed games", "Enables flip-model upgrades (DXGI swap effect) and VRR for windowed/borderless DX10/11 games.", "Lower latency in borderless windowed games on supported GPUs.", { rec: true, ev: "documented" }, cu("Software/Microsoft/DirectX/UserGpuPreferences", "DirectXUserGlobalSettings", "SwapEffectUpgradeEnable=1;VRROptimizeEnable=1;", "String"));
t("GPU", "gpu-high-perf-graphics-plan", "Max performance for switchable graphics (AC)", "Power plan setting for hybrid GPU systems: always favour the high-performance GPU.", "Applies to laptops with Intel/AMD + discrete GPU.", { ev: "documented" }, pw("e276e160-7cb0-43c6-b20b-73f5dce39954", "a1662ab2-9d34-4e53-ba8b-2639b9e20857", 3));

// ───────────── RAM ─────────────
t("RAM", "ram-disable-paging-executive", "Keep kernel and drivers in RAM", "Sets DisablePagingExecutive so core kernel code is never paged to disk. Only sensible with 16 GB+ RAM.", "Avoids rare page-in stalls of kernel code.", { risk: "Medium", ev: "situational", reboot: true }, lm("SYSTEM/CurrentControlSet/Control/Session Manager/Memory Management", "DisablePagingExecutive", 1));
t("RAM", "ram-memory-compression-off", "Disable memory compression", "Disables Windows' RAM compression. Reduces CPU work, increases memory pressure on low-RAM systems.", "Beneficial on 32 GB+ systems; harmful on 8 GB.", { risk: "Medium", ev: "situational", reboot: true }, ps("[string](Get-MMAgent).MemoryCompression", "Disable-MMAgent -MemoryCompression", "if ($orig -eq 'True') { Enable-MMAgent -MemoryCompression } else { Disable-MMAgent -MemoryCompression }", "False"));
t("RAM", "ram-page-combining-off", "Disable page combining", "Stops Windows scanning RAM for duplicate pages to merge.", "Saves a little CPU; uses a little more RAM.", { ev: "situational", reboot: true }, ps("[string](Get-MMAgent).PageCombining", "Disable-MMAgent -PageCombining", "if ($orig -eq 'True') { Enable-MMAgent -PageCombining } else { Disable-MMAgent -PageCombining }", "False"));
t("RAM", "ram-edge-startup-boost", "Disable Edge startup boost", "Prevents Microsoft Edge from pre-loading itself at sign-in.", "Frees ~100-300 MB RAM if you do not use Edge.", { rec: true, ev: "documented" }, lm("SOFTWARE/Policies/Microsoft/Edge", "StartupBoostEnabled", 0));
t("RAM", "ram-edge-background-mode", "Disable Edge background mode", "Stops Edge from running when its last window is closed.", "Removes idle Edge processes.", { rec: true, ev: "documented" }, lm("SOFTWARE/Policies/Microsoft/Edge", "BackgroundModeEnabled", 0));
t("RAM", "ram-widgets-policy", "Disable Widgets board", "Turns off the Windows 11 Widgets service/board via policy.", "Frees RAM used by WebView2 widget processes.", { rec: true, ev: "documented" }, lm("SOFTWARE/Policies/Microsoft/Dsh", "AllowNewsAndInterests", 0));
t("RAM", "ram-copilot-off", "Disable Windows Copilot", "Turns off the Copilot sidebar via user policy.", "Removes a WebView2 host process.", { ev: "documented" }, cu("Software/Policies/Microsoft/Windows/WindowsCopilot", "TurnOffWindowsCopilot", 1));
t("RAM", "ram-sysmain-off", "Disable SysMain (Superfetch)", "Disables the SysMain service. Only useful on SSD-only systems; leave enabled on HDDs.", "Less background disk/RAM prefetching on SSDs. Windows already reduces SysMain activity on SSDs.", { risk: "Medium", ev: "unproven" }, sv("SysMain", "Disabled"));

// ───────────── WINDOWS ─────────────
t("Windows", "win-suggestions-off", "Disable tips, suggestions and promoted apps", "Turns off Start/lock-screen/notification suggestions and silently-installed promoted apps.", "Removes ad-style content and background downloads.", { rec: true, ev: "documented" }, cu(CDM, "SubscribedContent-338389Enabled", 0), cu(CDM, "SubscribedContent-310093Enabled", 0), cu(CDM, "SubscribedContent-338388Enabled", 0), cu(CDM, "SystemPaneSuggestionsEnabled", 0), cu(CDM, "SilentInstalledAppsEnabled", 0), cu(CDM, "SoftLandingEnabled", 0));
t("Windows", "win-start-recommendations", "Hide Start menu recommendations", "Hides recommended files/apps in the Windows 11 Start menu.", "Cleaner Start; less indexing of recents.", { ev: "documented" }, cu(EXPADV, "Start_IrisRecommendations", 0), cu(EXPADV, "Start_TrackDocs", 0));
t("Windows", "win-advertising-id", "Disable advertising ID", "Stops apps using your advertising ID for personalised ads.", "Privacy. No performance effect claimed.", { rec: true, ev: "documented" }, cu("Software/Microsoft/Windows/CurrentVersion/AdvertisingInfo", "Enabled", 0));
t("Windows", "win-tailored-experiences", "Disable tailored experiences", "Stops Windows using diagnostic data for personalised tips.", "Privacy; less background content fetching.", { ev: "documented" }, cu("Software/Microsoft/Windows/CurrentVersion/Privacy", "TailoredExperiencesWithDiagnosticDataEnabled", 0));
t("Windows", "win-search-highlights", "Disable search highlights", "Removes the daily doodle/highlights from the search box.", "Less background web content.", { ev: "documented" }, cu("Software/Microsoft/Windows/CurrentVersion/SearchSettings", "IsDynamicSearchBoxEnabled", 0));
t("Windows", "win-bing-search-off", "Disable web results in Start search", "Local search only; stops sending Start-menu queries to Bing.", "Faster, local-only search results.", { ev: "documented" }, cu("Software/Policies/Microsoft/Windows/Explorer", "DisableSearchBoxSuggestions", 1));
t("Windows", "win-restart-apps-off", "Do not reopen apps after sign-in", "Stops Windows reopening apps that were running at shutdown.", "Cleaner, faster logon.", { ev: "documented" }, cu("Software/Microsoft/Windows NT/CurrentVersion/Winlogon", "RestartApps", 0));
t("Windows", "win-activity-history-off", "Disable activity history", "Stops Timeline-style activity collection and syncing.", "Privacy; less background syncing.", { ev: "documented" }, lm("SOFTWARE/Policies/Microsoft/Windows/System", "PublishUserActivities", 0), lm("SOFTWARE/Policies/Microsoft/Windows/System", "UploadUserActivities", 0), lm("SOFTWARE/Policies/Microsoft/Windows/System", "EnableActivityFeed", 0));
t("Windows", "win-clipboard-history-off", "Disable clipboard history sync", "Turns off clipboard history (Win+V).", "Removes a small background component.", { ev: "situational" }, cu("Software/Microsoft/Clipboard", "EnableClipboardHistory", 0));
t("Windows", "win-feedback-prompts-off", "Disable feedback prompts", "Stops Windows asking for feedback.", "Fewer pop-ups.", { ev: "documented" }, cu("Software/Microsoft/Siuf/Rules", "NumberOfSIUFInPeriod", 0), cu("Software/Microsoft/Siuf/Rules", "PeriodInNanoSeconds", 0));
t("Windows", "win-menu-show-delay", "Faster menu open delay (0 ms)", "Sets the menu show delay to 0.", "Snappier menus.", { ev: "situational" }, cu("Control Panel/Desktop", "MenuShowDelay", "0", "String"));

// ───────────── NETWORK ─────────────
t("Network", "net-throttling-index", "Disable MMCSS network throttling", "Sets NetworkThrottlingIndex to 0xFFFFFFFF so multimedia scheduling does not throttle network packets.", "Possible ping smoothing on very fast links. Effect is often within noise - measure.", { ev: "situational" }, lm(MM, "NetworkThrottlingIndex", 4294967295));
t("Network", "net-nagle-off", "Disable Nagle's algorithm (TCP)", "Sets TcpAckFrequency=1 and TCPNoDelay=1 on every network interface.", "Lower latency for TCP game traffic (e.g. launchers, some MMOs). UDP games (CS2, Rust, Fortnite) are unaffected.", { ev: "situational", reboot: true }, { t: "regEach", hive: "HKLM", base: bs("SYSTEM/CurrentControlSet/Services/Tcpip/Parameters/Interfaces"), name: "TcpAckFrequency", type: "DWord", value: 1 }, { t: "regEach", hive: "HKLM", base: bs("SYSTEM/CurrentControlSet/Services/Tcpip/Parameters/Interfaces"), name: "TCPNoDelay", type: "DWord", value: 1 });
t("Network", "net-delivery-opt-http", "Delivery Optimization: no peer uploads", "Sets Delivery Optimization to HTTP-only (no P2P uploads to other PCs). Windows Update still works normally.", "Stops background upload bandwidth during play.", { rec: true, ev: "documented" }, lm("SOFTWARE/Policies/Microsoft/Windows/DeliveryOptimization", "DODownloadMode", 0));
t("Network", "net-rsc-off", "Disable Receive Segment Coalescing", "Turns off RSC so packets are delivered immediately rather than coalesced.", "May shave latency on some NICs; slightly higher CPU on bulk transfers. English-language Windows only for verification.", { ev: "situational" }, ps("(netsh int tcp show global | Select-String 'Receive Segment Coalescing State').ToString().Split(':')[1].Trim()", "netsh int tcp set global rsc=disabled | Out-Null", "netsh int tcp set global rsc=$orig | Out-Null", "disabled"));
t("Network", "net-teredo-off", "Disable Teredo tunnelling", "Disables the IPv6-over-IPv4 Teredo adapter. May affect Xbox Live party chat on some NAT setups.", "Removes a rarely-needed tunnel adapter.", { risk: "Medium", ev: "situational" }, ps("[string](Get-NetTeredoConfiguration).Type", "Set-NetTeredoConfiguration -Type Disabled", "Set-NetTeredoConfiguration -Type $orig", "Disabled"));
t("Network", "net-llmnr-off", "Disable LLMNR", "Disables multicast name resolution (LLMNR). Also a common hardening step.", "Less local broadcast chatter.", { ev: "documented" }, lm("SOFTWARE/Policies/Microsoft/Windows NT/DNSClient", "EnableMulticast", 0));
t("Network", "net-smart-name-resolution-off", "Disable smart multi-homed name resolution", "Stops Windows sending DNS queries to every adapter in parallel.", "Slightly less DNS chatter, avoids leaking queries across VPN/LAN adapters.", { ev: "documented" }, lm("SOFTWARE/Policies/Microsoft/Windows NT/DNSClient", "DisableSmartNameResolution", 1));
t("Network", "net-wifi-max-performance", "Wi-Fi adapter: maximum performance (AC)", "Disables Wi-Fi power saving while on AC power.", "Reduces latency spikes from adapter sleep. Wi-Fi only.", { rec: true, ev: "documented" }, pw("19cbb8fa-5279-450e-9fac-8a3d5fedd0c1", "12bbebe6-58d6-4636-95bb-3217ef867c1a", 0));

// ───────────── STORAGE ─────────────
t("Storage", "sto-lastaccess-off", "Disable NTFS last-access timestamps", "Stops NTFS writing a timestamp on every file read.", "Fewer small writes. Benefit is minor on SSDs.", { ev: "situational" }, lm("SYSTEM/CurrentControlSet/Control/FileSystem", "NtfsDisableLastAccessUpdate", 2147483649));
t("Storage", "sto-8dot3-off", "Disable 8.3 short file names", "Stops creating legacy 8.3 names on new files. Very old installers may break.", "Slightly faster directory operations on huge folders.", { risk: "Medium", ev: "situational" }, lm("SYSTEM/CurrentControlSet/Control/FileSystem", "NtfsDisable8dot3NameCreation", 1));
t("Storage", "sto-hibernate-off", "Disable hibernation file", "Turns off hibernation and deletes hiberfil.sys (frees several GB). Also disables Fast Startup.", "Frees disk space equal to ~40% of RAM.", { risk: "Medium", ev: "documented" }, ps("[string](Get-ItemProperty 'HKLM:\\SYSTEM\\CurrentControlSet\\Control\\Power').HibernateEnabled", "powercfg /hibernate off", "if ($orig -eq '1') { powercfg /hibernate on }", "0"));
t("Storage", "sto-trim-enabled", "Ensure TRIM is enabled", "Verifies and enables NTFS TRIM so SSDs get delete notifications.", "Sustains SSD write performance. No-op when already enabled.", { rec: true, ev: "documented" }, ps("((fsutil behavior query DisableDeleteNotify) -join ' ') -replace '.*NTFS DisableDeleteNotify\\s*=\\s*(\\d).*','$1'", "fsutil behavior set DisableDeleteNotify NTFS 0 | Out-Null", "fsutil behavior set DisableDeleteNotify NTFS $orig | Out-Null", "0"));
t("Storage", "sto-small-crashdump", "Small memory dumps", "Sets crash dumps to 'small' (256 KB) instead of automatic/complete.", "Saves disk space and shutdown time after a crash.", { ev: "documented" }, lm("SYSTEM/CurrentControlSet/Control/CrashControl", "CrashDumpEnabled", 3));
t("Storage", "sto-wsearch-manual", "Windows Search service: Manual", "Sets the indexer to Manual. Start-menu file search will be slow until it is started.", "Less indexing disk/CPU activity during play.", { risk: "Medium", ev: "unproven" }, sv("WSearch", "Manual"));
t("Storage", "sto-storage-sense-off", "Disable Storage Sense auto-run", "Stops Storage Sense deleting temporary files automatically.", "Avoids a background cleanup job; you must clean manually.", { ev: "situational" }, cu("Software/Microsoft/Windows/CurrentVersion/StorageSense/Parameters/StoragePolicy", "01", 0));
t("Storage", "sto-prefetch-off", "Disable Prefetcher (SSD-only systems)", "Disables boot/app prefetching. Do NOT use on HDDs.", "Negligible on modern SSDs. Provided for completeness.", { risk: "Medium", ev: "unproven", reboot: true }, lm("SYSTEM/CurrentControlSet/Control/Session Manager/Memory Management/PrefetchParameters", "EnablePrefetcher", 0));

// ───────────── STARTUP ─────────────
t("Startup", "start-delay-zero", "Remove startup-app delay", "Removes the artificial ~10s delay before desktop startup apps launch.", "Startup apps launch sooner (not a performance gain by itself).", { ev: "documented" }, cu("Software/Microsoft/Windows/CurrentVersion/Explorer/Serialize", "StartupDelayInMSec", 0));
t("Startup", "start-fast-startup-off", "Disable Fast Startup", "Forces a full shutdown so drivers and kernel state are re-initialised every boot.", "Fixes stale-driver issues. Boot may be a few seconds slower.", { ev: "documented", reboot: true }, lm("SYSTEM/CurrentControlSet/Control/Session Manager/Power", "HiberbootEnabled", 0));
t("Startup", "start-onedrive-off", "Don't start OneDrive at sign-in", "Marks the OneDrive Run entry as disabled in Task Manager's StartupApproved list. No effect if the entry is absent. Reversible.", "Less startup load.", { ev: "documented" }, cu(SA, "OneDrive", DISABLED_BIN, "Binary"));
t("Startup", "start-teams-off", "Don't start Teams (classic) at sign-in", "Disables the classic Teams auto-start entry. No effect if absent.", "Less startup load.", { ev: "documented" }, cu(SA, "com.squirrel.Teams.Teams", DISABLED_BIN, "Binary"));
t("Startup", "start-skype-off", "Don't start Skype at sign-in", "Disables the Skype auto-start entry. No effect if absent.", "Less startup load.", { ev: "documented" }, cu(SA, "Skype", DISABLED_BIN, "Binary"));
t("Startup", "start-gdrive-off", "Don't start Google Drive at sign-in", "Disables the Google Drive auto-start entry. No effect if absent.", "Less startup load.", { ev: "documented" }, cu(SA, "GoogleDriveFS", DISABLED_BIN, "Binary"));
t("Startup", "start-startup-sound-off", "Disable startup sound", "Turns off the Windows startup chime.", "Cosmetic; negligible boot-time change.", { ev: "situational" }, lm("SOFTWARE/Microsoft/Windows/CurrentVersion/Authentication/LogonUI/BootAnimation", "DisableStartupSound", 1));

// ───────────── BACKGROUND PROCESSES ─────────────
t("Background Processes", "bg-background-apps-off", "Disable Store apps running in background", "Prevents Store/UWP apps running in the background for the current user.", "Fewer idle UWP processes.", { ev: "documented" }, cu("Software/Microsoft/Windows/CurrentVersion/BackgroundAccessApplications", "GlobalUserDisabled", 1));
t("Background Processes", "bg-letappsrun-policy", "Force background apps off (policy)", "Machine policy: Store apps may not run in the background.", "Stronger variant of the per-user setting.", { risk: "Medium", ev: "documented" }, lm("SOFTWARE/Policies/Microsoft/Windows/AppPrivacy", "LetAppsRunInBackground", 2));
t("Background Processes", "bg-wer-off", "Disable Windows Error Reporting", "Stops WER uploading crash reports. Local crash dumps remain.", "Fewer background upload tasks after crashes.", { ev: "documented" }, lm("SOFTWARE/Microsoft/Windows/Windows Error Reporting", "Disabled", 1));
t("Background Processes", "bg-diagtrack-off", "Connected User Experiences & Telemetry: Disabled", "Disables the DiagTrack telemetry service. It is not a security service; Defender and Update are unaffected.", "Less background telemetry upload.", { risk: "Medium", ev: "situational" }, sv("DiagTrack", "Disabled"));
t("Background Processes", "bg-maps-off", "Downloaded Maps Manager: Disabled", "Disables background map-data updates service.", "Removes an idle service.", { ev: "documented" }, sv("MapsBroker", "Disabled"));
t("Background Processes", "bg-wmp-sharing-off", "Media Player Network Sharing: Disabled", "Disables the legacy media sharing service.", "Removes an idle service.", { ev: "documented" }, sv("WMPNetworkSvc", "Disabled"));
t("Background Processes", "bg-geolocation-manual", "Geolocation service: Manual", "Starts location only on request.", "Removes an idle service.", { ev: "documented" }, sv("lfsvc", "Manual"));
t("Background Processes", "bg-edge-update-quiet", "Edge: disable startup & sidebar", "Disables Edge sidebar and shopping assistant background features.", "Less Edge background work.", { ev: "documented" }, lm("SOFTWARE/Policies/Microsoft/Edge", "HubsSidebarEnabled", 0), lm("SOFTWARE/Policies/Microsoft/Edge", "EdgeShoppingAssistantEnabled", 0));
t("Background Processes", "bg-taskbar-chat-off", "Remove Chat/Teams taskbar button", "Hides the Chat taskbar icon so Teams consumer isn't launched.", "Cleaner taskbar.", { ev: "situational" }, cu(EXPADV, "TaskbarMn", 0));
t("Background Processes", "bg-taskbar-widgets-off", "Remove Widgets taskbar button", "Hides the Widgets button. (Windows may protect this key on some builds - verification will tell.)", "Cleaner taskbar.", { ev: "situational" }, cu(EXPADV, "TaskbarDa", 0));

// ───────────── GRAPHICS ─────────────
t("Graphics", "gfx-transparency-off", "Disable transparency effects", "Turns off acrylic/mica transparency in Windows UI.", "Less DWM GPU work.", { ev: "documented" }, cu(PERS, "EnableTransparency", 0));
t("Graphics", "gfx-window-animations-off", "Disable minimise/maximise animation", "Disables window min/max animations.", "Snappier window switching.", { ev: "documented" }, cu("Control Panel/Desktop/WindowMetrics", "MinAnimate", "0", "String"));
t("Graphics", "gfx-visualfx-performance", "Visual effects: best performance", "Sets Windows 'Adjust for best performance' preset.", "Less DWM work. Fonts may look less smooth.", { ev: "documented" }, cu("Software/Microsoft/Windows/CurrentVersion/Explorer/VisualEffects", "VisualFXSetting", 2));
t("Graphics", "gfx-aero-peek-off", "Disable Aero Peek", "Turns off desktop peek preview.", "Less DWM work.", { ev: "documented" }, cu("Software/Microsoft/Windows/DWM", "EnableAeroPeek", 0));
t("Graphics", "gfx-drag-full-windows-off", "Don't show window contents while dragging", "Draws an outline instead.", "Lower GPU load when dragging windows.", { ev: "situational" }, cu("Control Panel/Desktop", "DragFullWindows", "0", "String"));
t("Graphics", "gfx-taskbar-animations-off", "Disable taskbar animations", "Turns off taskbar animation.", "Snappier taskbar.", { ev: "documented" }, cu(EXPADV, "TaskbarAnimations", 0));
t("Graphics", "gfx-listview-effects-off", "Disable list-view selection alpha/shadows", "Turns off translucent selection rectangle and icon label shadows.", "Minor.", { ev: "situational" }, cu(EXPADV, "ListviewAlphaSelect", 0), cu(EXPADV, "ListviewShadow", 0));
t("Graphics", "gfx-thumbnail-hibernate", "Release DWM thumbnails when hidden", "Allows DWM to release taskbar thumbnails memory when idle.", "Small VRAM saving.", { ev: "situational" }, cu("Software/Microsoft/Windows/DWM", "AlwaysHibernateThumbnails", 1));

// ───────────── POWER MANAGEMENT ─────────────
t("Power Management", "pwr-high-performance-plan", "Activate High performance plan", "Switches the active power plan to the built-in High performance plan (must exist on the PC). Original plan is restored on undo.", "Keeps CPU/PCIe/USB in performance states. More heat/power at idle.", { ev: "documented" }, ps("((powercfg /getactivescheme) -replace '.*: ([0-9a-fA-F-]{36}).*','$1').Trim()", "powercfg /setactive 8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c", "powercfg /setactive $orig", undefined, "(powercfg /getactivescheme) -match '8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c'"));
t("Power Management", "pwr-ultimate-plan", "Activate Ultimate Performance plan", "Creates (or reuses) the Ultimate Performance plan and activates it. Undo re-activates your previous plan; the extra plan stays available and can be removed in Power Options.", "Eliminates micro-latencies of power state transitions. Higher power draw.", { risk: "Medium", ev: "situational" }, ps("((powercfg /getactivescheme) -replace '.*: ([0-9a-fA-F-]{36}).*','$1').Trim()", "$o = (powercfg -duplicatescheme e9a42b02-d5df-448d-aa00-03f14749eb61) -join ' '; if ($o -match '([0-9a-fA-F-]{36})') { powercfg /setactive $Matches[1] } else { throw 'Ultimate Performance plan is not available on this edition.' }", "powercfg /setactive $orig", undefined, "(powercfg /getactivescheme) -match 'Ultimate'"));
t("Power Management", "pwr-pcie-aspm-off", "PCIe Link State Power Management: Off (AC)", "Keeps PCIe links (GPU/NVMe) at full power on AC.", "Avoids link wake-up latency.", { ev: "documented" }, pw("501a4d13-42af-4429-9fd1-a8218c268e20", "ee12f906-d277-404b-b6da-e5fa1a576df5", 0));
t("Power Management", "pwr-disk-never-sleep", "Never spin down disks (AC)", "Sets hard-disk idle timeout to never on AC.", "Avoids spin-up pauses for HDDs.", { ev: "documented" }, pw("0012ee47-9041-4b5d-9b77-535fba8b1442", "6738e2c4-e8a5-4a42-b16a-e040e769756e", 0));
t("Power Management", "pwr-cooling-active", "System cooling policy: Active (AC)", "Prefers fan cooling to CPU throttling.", "Less thermal throttling if fans can keep up.", { ev: "documented" }, pw(PROC, "94d3a615-a899-4ac5-ae2b-e4d8f634367f", 1));
t("Power Management", "pwr-slideshow-paused", "Pause desktop wallpaper slideshow (AC)", "Pauses wallpaper slideshow timer.", "Removes a periodic wake-up.", { ev: "situational" }, pw("0d7dbae2-4294-402a-ba8e-26777e8488cd", "309dce9b-bef4-4119-9921-a851fb12f0f4", 1));
t("Power Management", "pwr-hibernate-after-never", "Never hibernate (AC)", "Sets hibernate-after timeout to never on AC (sub-sleep 9d7815a6...).", "Prevents unexpected hibernation during long installs/downloads.", { ev: "documented" }, pw("238c9fa8-0aad-41ed-83f4-97be242c8f20", "9d7815a6-7ee4-497e-8888-515a05f02364", 0));

export const TWEAKS: Tweak[] = list;
export const TWEAK_MAP: Record<string, Tweak> = Object.fromEntries(list.map((x) => [x.id, x]));

/** Human-readable summary of what an entry changes (used by docs and the UI "details" panel). */
export function describeOps(tw: Tweak): string[] {
  return tw.ops.map((o) => {
    switch (o.t) {
      case "reg": return `${o.hive}\\${o.path}  ${o.name} = ${o.value} (${o.type})`;
      case "regEach": return `${o.hive}\\${o.base}\\<each interface>  ${o.name} = ${o.value} (${o.type})`;
      case "power": return `powercfg AC value  sub=${o.sub}  setting=${o.setting}  =  ${o.value}`;
      case "svc": return `Service ${o.name}: start type -> ${o.start}`;
      case "ps": return `Command: ${o.apply}`;
    }
  });
}
