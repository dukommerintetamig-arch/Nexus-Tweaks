import { test } from "node:test";
import assert from "node:assert/strict";
import { TWEAKS, CATEGORIES } from "../src/lib/tweaks";
import { validateTweak, classifyProcess, CRITICAL_PROCESSES, DEFAULT_WHITELIST, defaultWhitelistNames, forbiddenHit, ALLOWED_SERVICES } from "../src/lib/safety";
import { tweaksScript, agentScript } from "../src/lib/scripts";
import { DEFAULT_PROFILES, GM_MODES } from "../src/lib/games";
import { TWEAK_MAP } from "../src/lib/tweaks";

test("library has at least 100 uniquely identified entries across all 12 categories", () => {
  assert.ok(TWEAKS.length >= 100, `only ${TWEAKS.length}`);
  assert.equal(new Set(TWEAKS.map((t) => t.id)).size, TWEAKS.length);
  for (const c of CATEGORIES) assert.ok(TWEAKS.some((t) => t.cat === c), `category ${c} empty`);
});

test("every entry passes safety validation", () => {
  for (const t of TWEAKS) assert.deepEqual(validateTweak(t), [], t.id);
});

test("every entry is documented (name, description, benefit)", () => {
  for (const t of TWEAKS) assert.ok(t.name && t.desc.length > 15 && t.benefit.length > 5, t.id);
});

test("recommended entries are low risk, documented and never experimental", () => {
  for (const t of TWEAKS.filter((x) => x.recommended)) {
    assert.equal(t.risk, "Low"); assert.equal(t.evidence, "documented"); assert.equal(t.experimental, false);
  }
  assert.ok(TWEAKS.filter((x) => x.recommended).length > 5);
});

test("no tweak touches Defender, Security, Firewall, VBS/HVCI or Windows Update", () => {
  for (const s of ["Windows Defender", "SecurityHealthService", "advfirewall", "HypervisorEnforcedCodeIntegrity", "DeviceGuard", "wuauserv", "WindowsUpdate", "Set-MpPreference", "MpsSvc", "bcdedit"]) {
    assert.ok(forbiddenHit(s), `${s} must be forbidden`);
  }
  assert.equal(TWEAKS.filter((t) => JSON.stringify(t.ops).match(/defender|firewall|deviceguard|hypervisor|wuauserv/i)).length, 0);
});

test("validator rejects a malicious tweak", () => {
  const bad = { ...TWEAKS[0], ops: [{ t: "reg", hive: "HKLM", path: "SOFTWARE\\Policies\\Microsoft\\Windows Defender", name: "DisableAntiSpyware", type: "DWord", value: 1 }] } as never;
  assert.ok(validateTweak(bad).length > 0);
  const badSvc = { ...TWEAKS[0], ops: [{ t: "svc", name: "WinDefend", start: "Disabled" }] } as never;
  assert.ok(validateTweak(badSvc).length > 0);
  const badSvc2 = { ...TWEAKS[0], ops: [{ t: "svc", name: "RpcSs", start: "Disabled" }] } as never;
  assert.ok(validateTweak(badSvc2).some((e) => e.includes("allow-list")));
});

test("only allow-listed services are used, and only their start type is changed", () => {
  for (const t of TWEAKS) for (const o of t.ops) if (o.t === "svc") assert.ok(ALLOWED_SERVICES.includes(o.name), `${t.id}: ${o.name}`);
});

test("reversibility: every reg op is single-value and scripts never delete keys", () => {
  const { text } = tweaksScript(TWEAKS.map((t) => t.id), "Apply", "http://x");
  assert.ok(!/Remove-Item\s+-(Literal)?Path/i.test(text.replace(/Remove-ItemProperty/g, "")), "no key deletion");
  assert.ok(text.includes("Restore-RegVal") && text.includes("originals.json"));
  assert.ok(text.includes("Test-Op"), "verification present");
  assert.ok(ALLOWED_SERVICES.length > 0);
});

test("critical processes are protected and whitelist always wins", () => {
  const white = defaultWhitelistNames();
  for (const n of ["lsass.exe", "csrss.exe", "msmpeng.exe", "securityhealthservice.exe", "dwm.exe", "explorer.exe", "svchost.exe"]) {
    assert.equal(classifyProcess(n, white, [n]).cls, "critical");
  }
  for (const w of ["Discord", "Spotify", "Brave Browser", "Crosshair X", "Steam", "NVIDIA App", "Logitech G HUB", "MSI Afterburner", "RTSS (RivaTuner)"]) {
    assert.ok(DEFAULT_WHITELIST.some((x) => x.label === w), `${w} must be whitelisted by default`);
  }
  assert.equal(classifyProcess("discord.exe", white, ["discord.exe"]).cls, "whitelisted");
  assert.equal(classifyProcess("randomthing.exe", white, []).cls, "unknown");
  assert.equal(classifyProcess("onedrive.exe", white, []).cls, "recommend-pause");
});

test("gamemode script embeds whitelist and critical list and verifies restore", () => {
  const s = agentScript({ mode: "competitive", actions: [...GM_MODES.competitive.actions], whitelist: defaultWhitelistNames(), blacklist: [], games: [{ exe: "cs2.exe", name: "CS2" }] }, "http://x");
  for (const n of ["discord.exe", "spotify.exe", "brave.exe", "steam.exe", "msiafterburner.exe", "rtss.exe", "lghub.exe", "crosshairx.exe"]) assert.ok(s.includes(n), n);
  assert.ok(s.includes("Test-Protected") && s.includes("lsass.exe") && s.includes("msmpeng.exe"));
  assert.ok(s.includes("failed") && s.includes("Match-Orig"));
  assert.ok(!/Defender|advfirewall|Set-MpPreference/i.test(s.replace(/msmpeng|mpdefendercoreservice/gi, "")));
  assert.ok(!/Stop-Process|\.Kill\(\)/.test(s), "gamemode must never kill processes");
});

test("profiles reference only existing optimizations and cover the four games", () => {
  assert.deepEqual(DEFAULT_PROFILES.map((p) => p.game).sort(), ["Counter-Strike 2", "Fortnite", "RobRun", "Rust"]);
  for (const p of DEFAULT_PROFILES) for (const id of [...p.data.tweaks, ...p.data.network.tweaks]) assert.ok(TWEAK_MAP[id], `${p.slug}: ${id}`);
});

test("critical process list contains Windows security components", () => {
  for (const n of ["msmpeng.exe", "securityhealthservice.exe", "smartscreen.exe", "lsass.exe"]) assert.ok(CRITICAL_PROCESSES.includes(n));
});
