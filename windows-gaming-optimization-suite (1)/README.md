# NEXUS OPTIMIZER

Windows gaming-optimization console built with Next.js, Drizzle ORM and an embedded PGlite database.

## Local database

NEXUS no longer requires a separately installed PostgreSQL server or a `DATABASE_URL`.
It runs an embedded PostgreSQL-compatible database inside the Node.js process and persists
its data locally:

- Windows: `%LOCALAPPDATA%\NexusOptimizer\database`
- Other systems: the user's home directory under `NexusOptimizer/database`

Set `NEXUS_DATA_DIR` to override the data directory. Back up this directory before manually
moving or replacing database files. Do not delete it to troubleshoot unless you intend to
remove local NEXUS settings and records.

## Architecture

| Module | Location |
|---|---|
| Optimization library (102 entries, data-driven) | `src/lib/tweaks.ts` |
| Safety rules and protected processes | `src/lib/safety.ts` |
| Gamemode actions and game profiles | `src/lib/games.ts` |
| PowerShell agent generators | `src/lib/scripts.ts` |
| Theme engine | `src/lib/themes.ts`, `src/components/providers.tsx` |
| Local embedded database | `src/db/index.ts`, `src/db/schema.ts` |
| API routes | `src/app/api/*` |
| Tests | `tests/safety.test.ts` |

## Run

```bash
npm install
npm run dev
npm test
npm run typecheck
npm run build
```

## Important status

This repository currently builds the web console. A native Windows desktop shell and signed
installer are separate packaging work and are **not yet produced**. The PowerShell agent
scripts also need testing on a Windows machine before they should be treated as production-ready.

## Safety scope

The optimization safety rules explicitly exclude Microsoft Defender, Windows Security,
Firewall, VBS, Memory Integrity, Core Isolation, UAC, and Windows Update protections.
Gamemode is designed around the configured allow/deny lists and does not terminate protected
processes. Review each proposed optimization and its generated script before applying it.
