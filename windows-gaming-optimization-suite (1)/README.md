# NEXUS OPTIMIZER

Windows 11 gaming-optimization suite: a **web console** (Next.js + PostgreSQL) plus a **PowerShell agent** that performs the
real system changes on your PC with backup → apply → read-back verification → verified undo.

## Scope: what this is and is not
* Built and tested in a Linux Next.js sandbox. **A native C#/.NET 10 EXE and an installer were not produced** (no Windows SDK
  here). The agent scripts cover the same system actions (registry, power plans, service start types, process pause/resume,
  scheduled-task autostart, tray icon, gamma ramp). A WPF/WinUI shell can later call the same scripts.
* The PowerShell scripts could **not be executed** in this sandbox; they are covered by unit tests on their generated content
  and code review. Try them on a non-critical PC first.
* A web page cannot read your CPU/GPU load or temperatures. The Dashboard shows live data of the viewing device (frame rate,
  heap, cores, network) and real PC data from a read-only snapshot script. In-game FPS needs RTSS/PresentMon; NVAPI digital
  vibrance needs a native process - Display Tuner stores/preview them and says so.

## Architecture
| Module | Location |
|---|---|
| Optimization library (102 entries, data-driven) | `src/lib/tweaks.ts` |
| Safety rules, protected processes, whitelist, classification | `src/lib/safety.ts` |
| Gamemode actions, game profiles, display presets | `src/lib/games.ts` |
| PowerShell agent generators (tweaks, Gamemode+tray, startup, display, inventory) | `src/lib/scripts.ts` |
| Theme engine | `src/lib/themes.ts`, `src/components/providers.tsx` |
| Backup/snapshot manager | `src/lib/snapshot.ts`, `/api/snapshots` |
| API routes / DB schema | `src/app/api/*`, `src/db/schema.ts` |
| Tests | `tests/safety.test.ts` (`npm test`) |

## Flow
1. Queue optimizations in the console → 2. download the generated `.ps1` → 3. run it (Administrator only if it contains
HKLM/power/service changes) → 4. it saves originals to `%ProgramData%\NexusOptimizer\originals.json`, applies, verifies, and
POSTs a report back (or copies it to the clipboard) → 5. the console marks entries *Applied/Reverted* **only** when verified.

## Safety guarantees (enforced by `validateTweak` + tests)
No Defender / Security Center / Firewall / VBS / Memory Integrity / Core Isolation / UAC / Windows Update entries; services limited to an
allow-list and only their start type; registry changes are single values, never key deletion (a value that did not exist is
removed on undo - only that value); experimental entries are never recommended or queued by profiles; Gamemode never kills
processes (pause/resume only), refuses protected processes and always honours the whitelist.

## Run
```
npm install
npm run dev        # console
npm test           # safety + reversibility tests
```
