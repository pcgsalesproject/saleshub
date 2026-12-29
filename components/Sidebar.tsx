"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { logout } from "@/app/login/actions";
import type { MenuKey } from "@/lib/menu-config";
import SalesHubLogo from "@/components/SalesHubLogo";

const COLLAPSE_KEY = "sh-sidebar-collapsed";

interface NavItem {
  menuKey: MenuKey;
  label: string;
  overviewHref: string;
  icon: React.ReactNode;
  children: { label: string; href: string; menuKey?: MenuKey; adminOnly?: boolean }[];
}

const navItems: NavItem[] = [
  {
    menuKey: "employees",
    label: "Employee",
    overviewHref: "/employees",
    icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" d="M17 20h5v-2a4 4 0 00-5-3.87M9 20H4v-2a4 4 0 015-3.87m6-4a4 4 0 11-8 0 4 4 0 018 0zm6 4a2 2 0 100-4 2 2 0 000 4zm-12 0a2 2 0 100-4 2 2 0 000 4z" />
      </svg>
    ),
    children: [
      { label: "Employee Information", href: "/employees/information" },
      { label: "Bulk Employee Update", href: "/employees/bulk-update", adminOnly: true },
      { label: "Export Employee", href: "/employees/export", adminOnly: true },
    ],
  },
  {
    menuKey: "assets",
    label: "Assets",
    overviewHref: "/assets",
    icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
      </svg>
    ),
    children: [
      { label: "Asset List", href: "/assets", menuKey: "assets" },
      { label: "Asset Assignments", href: "/assignments", menuKey: "assignments" },
      { label: "Asset Records", href: "/asset-history", menuKey: "asset_history" },
      { label: "Asset Inspection", href: "/inspection/new", menuKey: "inspection" },
      { label: "Inspection Summary", href: "/inspection/summary", menuKey: "inspection" },
    ],
  },
  {
    menuKey: "expense_monitor",
    label: "Expense Monitor",
    overviewHref: "/expense-monitor/dashboard",
    icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v12m-3-2.818l.879.659c1.171.879 3.07.879 4.242 0 1.172-.879 1.172-2.303 0-3.182C13.536 12.219 12.768 12 12 12c-.725 0-1.45-.22-2.003-.659-1.106-.879-1.106-2.303 0-3.182s2.9-.879 4.006 0l.415.33M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
      </svg>
    ),
    children: [
      { label: "Dashboard", href: "/expense-monitor/dashboard" },
      { label: "Invoice Management", href: "/expense-monitor/invoices", adminOnly: true },
      { label: "Expense Records", href: "/expense-monitor/records" },
      { label: "Collection Tracking", href: "/expense-monitor/collections" },
      { label: "Reports", href: "/expense-monitor/reports" },
      { label: "Customer Accounts", href: "/expense-monitor/accounts", adminOnly: true },
      { label: "Allowance Setting", href: "/expense-monitor/settings", adminOnly: true },
    ],
  },
];

export default function Sidebar({ allowedMenus, isAdmin }: { allowedMenus: MenuKey[]; isAdmin: boolean }) {
  const pathname = usePathname();
  const visibleItems = navItems.filter((item) =>
    allowedMenus.includes(item.menuKey) || item.children.some((child) => allowedMenus.includes(child.menuKey ?? item.menuKey))
  );
  const isChildActive = (href: string) => pathname === href || pathname.startsWith(href + "/");
  const [openGroup, setOpenGroup] = useState<string | null>(
    () => visibleItems.find((item) => item.children.some((c) => isChildActive(c.href)))?.label ?? null
  );
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    // Read the persisted preference after mount only: localStorage isn't
    // available during SSR, so syncing here (once) avoids a hydration
    // mismatch that an SSR-unsafe lazy initializer would cause.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (localStorage.getItem(COLLAPSE_KEY) === "1") setCollapsed(true);
  }, []);

  function toggleGroup(label: string) {
    setOpenGroup((prev) => (prev === label ? null : label));
  }

  function toggleCollapsed() {
    setCollapsed((prev) => {
      const next = !prev;
      localStorage.setItem(COLLAPSE_KEY, next ? "1" : "0");
      return next;
    });
  }

  return (
    <aside
      className={`relative flex flex-col bg-[#102E5A] text-white transition-[width] duration-200 md:min-h-screen ${
        collapsed ? "w-full md:w-20" : "w-full md:w-64"
      }`}
    >
      <button
        type="button"
        onClick={toggleCollapsed}
        aria-label={collapsed ? "ขยายเมนู" : "ย่อเมนู"}
        className="absolute right-4 top-8 flex h-6 w-6 items-center justify-center rounded-full bg-white text-[#102E5A] shadow-md hover:bg-gray-100 transition-colors z-10 md:-right-3"
      >
        <svg
          className={`w-3.5 h-3.5 transition-transform ${collapsed ? "rotate-180" : ""}`}
          fill="none"
          stroke="currentColor"
          strokeWidth={2.5}
          viewBox="0 0 24 24"
        >
          <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
        </svg>
      </button>

      <div className="flex flex-col items-center px-4 py-5 border-b border-white/10 overflow-hidden">
        <Link href="/dashboard" aria-label="Dashboard">
          <SalesHubLogo
            iconOnly={collapsed}
            className={`transition-all duration-200 ${collapsed ? "w-8" : "w-44"}`}
          />
        </Link>
      </div>

      <nav className="flex-1 px-3 py-4 space-y-1">
        {visibleItems.map((item) => {
          const open = openGroup === item.label;
          const overviewHref = allowedMenus.includes(item.menuKey)
            ? item.overviewHref
            : item.children.find((child) => allowedMenus.includes(child.menuKey ?? item.menuKey))?.href ?? item.overviewHref;
          return (
            <div key={item.label}>
              <div
                title={collapsed ? item.label : undefined}
                className={`flex items-center gap-1 rounded-lg text-sm font-medium transition-colors ${
                  open ? "text-white" : "text-white/70"
                } hover:bg-white/10 hover:text-white`}
              >
                <Link
                  href={overviewHref}
                  onClick={() => setOpenGroup(item.label)}
                  className={`flex items-center gap-3 flex-1 px-3 py-2.5 ${collapsed ? "justify-center" : ""}`}
                >
                  {item.icon}
                  {!collapsed && <span>{item.label}</span>}
                </Link>
                {!collapsed && (
                  <button
                    type="button"
                    onClick={() => toggleGroup(item.label)}
                    aria-label={open ? "Collapse" : "Expand"}
                    className="px-3 py-2.5"
                  >
                    <svg
                      className={`w-4 h-4 transition-transform ${open ? "rotate-90" : ""}`}
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={1.8}
                      viewBox="0 0 24 24"
                    >
                      <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                    </svg>
                  </button>
                )}
              </div>
              {open && !collapsed && (
                <div className="mt-1 ml-5 space-y-1 border-l border-white/10 pl-3">
                  {item.children.filter((child) => allowedMenus.includes(child.menuKey ?? item.menuKey) && (!child.adminOnly || isAdmin)).map((child) => {
                    const active = isChildActive(child.href);
                    return (
                      <Link
                        key={child.href}
                        href={child.href}
                        className={`block px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                          active
                            ? "bg-white/15 text-white"
                            : "text-white/70 hover:bg-white/10 hover:text-white"
                        }`}
                      >
                        {child.label}
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
        {isAdmin && (
          <Link
            href="/settings"
            title={collapsed ? "Setting" : undefined}
            className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
              isChildActive("/settings") ? "bg-white/15 text-white" : "text-white/70 hover:bg-white/10 hover:text-white"
            } ${collapsed ? "justify-center" : ""}`}
          >
            <svg className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M10.5 6h9.75M10.5 6a2.25 2.25 0 11-4.5 0 2.25 2.25 0 014.5 0zM3.75 6h2.25m4.5 12H3.75m6.75 0a2.25 2.25 0 104.5 0m-4.5 0H6m8.25-6h5.25m-5.25 0a2.25 2.25 0 11-4.5 0m4.5 0h-9" />
            </svg>
            {!collapsed && <span>Setting</span>}
          </Link>
        )}
      </nav>

      <div className="px-4 py-4 border-t border-white/10 space-y-3">
        <form
          action={logout}
          onSubmit={() => {
            if (typeof caches !== "undefined") {
              caches.keys().then((keys) => keys.forEach((key) => caches.delete(key)));
            }
          }}
        >
          <button
            type="submit"
            title={collapsed ? "ออกจากระบบ" : undefined}
            className={`flex items-center gap-2.5 w-full px-3 py-2 rounded-lg text-sm text-white/60 hover:bg-white/10 hover:text-white transition-colors ${
              collapsed ? "justify-center" : ""
            }`}
          >
            <svg className="w-5 h-5 flex-shrink-0" fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 9V5.25A2.25 2.25 0 0013.5 3h-6a2.25 2.25 0 00-2.25 2.25v13.5A2.25 2.25 0 007.5 21h6a2.25 2.25 0 002.25-2.25V15m3 0l3-3m0 0l-3-3m3 3H9" />
            </svg>
            {!collapsed && "ออกจากระบบ"}
          </button>
        </form>
        {!collapsed && <p className="text-xs text-white/40 text-center">© 2026 PCG Sales Hub</p>}
      </div>
    </aside>
  );
}
