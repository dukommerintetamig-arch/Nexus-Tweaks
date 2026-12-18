"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { api } from "./providers";
import { APP_VERSION } from "@/lib/version";
import { timeAgo } from "./ui";

const I = (d: string) => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>
);
const NAV: { href: string; label: string; icon: string; group?: string }[] = [
  { href: "/", label: "Dashboard", icon: "M3 13h8V3H3zM13 21h8V11h-8zM13 3v6h8V3zM3 21h8v-6H3z", group: "Overview" },
  { href: "/gamemode", label: "Gamemode", icon: "M13 2 3 14h9l-1 8 10-12h-9z", group: "Performance" },
  { href: "/optimizations", label: "Optimizations", icon: "M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6", group: "Performance" },
  { href: "/profiles", label: "Game Profiles", icon: "M6 11h4M8 9v4M15 12h.01M18 10h.01M17.3 5H6.7a4 4 0 0 0-3.9 3.1l-1.5 6A3 3 0 0 0 4.2 18c.9 0 1.7-.5 2.1-1.2l.6-1.1a2 2 0 0 1 1.7-1h6.8a2 2 0 0 1 1.7 1l.6 1.1c.4.7 1.2 1.2 2.1 1.2a3 3 0 0 0 2.9-3.9l-1.5-6A4 4 0 0 0 17.3 5z", group: "Performance" },
  { href: "/display", label: "Display Tuner", icon: "M2 4h20v13H2zM8 21h8M12 17v4", group: "Performance" },
  { href: "/processes", label: "Processes", icon: "M3 3v18h18M7 14l3-3 3 3 5-6", group: "Manage" },
  { href: "/startup", label: "Startup", icon: "M12 2v10M18.4 6.6a9 9 0 1 1-12.8 0", group: "Manage" },
  { href: "/backups", label: "Backup & Restore", icon: "M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l3 2", group: "Manage" },
  { href: "/themes", label: "Themes", icon: "M12 22a10 10 0 1 1 10-10c0 2.5-2 3-4 3h-2a2 2 0 0 0-1.4 3.4c.5.5.4 1.2 0 1.7-.8 1.2-1.7 1.9-2.6 1.9zM7.5 11.5h.01M10 7.5h.01M15 7.5h.01", group: "Customize" },
  { href: "/activity", label: "History & Alerts", icon: "M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0", group: "Customize" },
  { href: "/system", label: "System & Updates", icon: "M4 4h16v12H4zM8 20h8M12 16v4", group: "Customize" },
  { href: "/docs", label: "Docs & Setup", icon: "M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5zM4 19.5V22h16", group: "Customize" },
];

export function Shell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const [unread, setUnread] = useState(0);
  const [bell, setBell] = useState(false);
  const [items, setItems] = useState<{ id: number; title: string; body: string; level: string; at: string; read: boolean }[]>([]);
  const [open, setOpen] = useState(false);

  const load = useCallback(async () => {
    if (document.hidden) return;
    try { const r = await api<{ unread: number; notifications: typeof items }>("/api/history"); setUnread(r.unread); setItems(r.notifications.slice(0, 8)); } catch {}
  }, []);
  useEffect(() => {
    load();
    const t = setInterval(load, 30000); // light: one small request every 30 s, paused when hidden
    document.addEventListener("visibilitychange", load);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", load); };
  }, [load, path]);

  let lastGroup = "";
  return (
    <div className="flex min-h-screen">
      <aside className={`sidebar fixed inset-y-0 left-0 z-40 flex w-[248px] flex-col px-3 py-4 transition-transform lg:translate-x-0 ${open ? "translate-x-0" : "-translate-x-full"}`}>
        <div className="mb-5 flex items-center gap-3 px-2">
          <div className="grid h-10 w-10 place-items-center rounded-xl" style={{ background: "linear-gradient(135deg, var(--c-primary), var(--c-secondary))", boxShadow: "0 8px 24px -8px var(--c-primary)" }}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round"><circle cx="12" cy="12" r="3.2" /><path d="M12 2.5a9.5 9.5 0 1 0 9.5 9.5" opacity=".7" /></svg>
          </div>
          <div>
            <div className="text-[15px] font-bold tracking-[0.14em]">NEXUS</div>
            <div className="muted -mt-0.5 text-[10px] font-semibold tracking-[0.28em]">OPTIMIZER</div>
          </div>
        </div>
        <nav className="flex-1 space-y-0.5 overflow-y-auto pr-1">
          {NAV.map((n) => {
            const head = n.group !== lastGroup; lastGroup = n.group ?? "";
            const active = n.href === "/" ? path === "/" : path.startsWith(n.href);
            return (
              <div key={n.href}>
                {head && <div className="muted px-3 pb-1 pt-4 text-[10px] font-semibold uppercase tracking-[0.18em] opacity-70">{n.group}</div>}
                <Link href={n.href} className="nav-item" data-active={active} onClick={() => setOpen(false)}>{I(n.icon)}{n.label}</Link>
              </div>
            );
          })}
        </nav>
        <div className="muted mt-3 px-2 text-[11px]">v{APP_VERSION} · Windows 11 x64</div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col lg:pl-[248px]">
        <header className="sticky top-0 z-30 flex items-center justify-between gap-3 px-5 py-3 lg:px-8" style={{ background: "linear-gradient(180deg, rgb(var(--rgb-bg) / .8), transparent)" }}>
          <button className="btn btn-sm lg:hidden" onClick={() => setOpen(!open)} aria-label="Menu">☰</button>
          <div className="muted hidden text-[12px] lg:block">Web console · changes reach your PC only through verified, reversible scripts</div>
          <div className="relative ml-auto">
            <button className="btn btn-sm relative" onClick={() => setBell(!bell)} aria-label="Notifications">
              🔔{unread > 0 && <span className="absolute -right-1.5 -top-1.5 grid h-4 min-w-4 place-items-center rounded-full px-1 text-[10px] font-bold" style={{ background: "var(--c-primary)", color: "#000" }}>{unread}</span>}
            </button>
            {bell && (
              <div className="card pop absolute right-0 mt-2 w-[340px] p-2" style={{ background: "rgb(var(--rgb-sidebar) / .97)" }}>
                <div className="flex items-center justify-between px-2 py-1.5 text-[12px] font-semibold">Notifications
                  <button className="muted text-[11px] hover:underline" onClick={async () => { await api("/api/history", { json: { action: "read-all" } }); load(); }}>Mark all read</button>
                </div>
                {items.length === 0 && <div className="muted px-2 py-6 text-center text-[12px]">Nothing yet.</div>}
                {items.map((n) => (
                  <div key={n.id} className="rounded-lg px-2 py-2 text-[12px] hover:bg-white/5">
                    <div className="flex justify-between gap-2"><b className={n.read ? "font-medium" : ""}>{n.title}</b><span className="muted shrink-0">{timeAgo(n.at)}</span></div>
                    {n.body && <div className="muted mt-0.5 leading-snug">{n.body}</div>}
                  </div>
                ))}
                <Link href="/activity" className="btn btn-sm mt-1 w-full" onClick={() => setBell(false)}>Open notification center</Link>
              </div>
            )}
          </div>
        </header>
        <main className="page mx-auto w-full max-w-[1240px] flex-1 px-5 pb-16 pt-2 lg:px-8" key={path}>{children}</main>
      </div>
    </div>
  );
}
