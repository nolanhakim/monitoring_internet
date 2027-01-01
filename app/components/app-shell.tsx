"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { useFeedback } from "@/app/components/feedback";
import { api } from "@/lib/api";

const menu = [
  { href: "/", label: "Dashboard", dot: "bg-[#1e63f0]" },
  { href: "/devices", label: "Perangkat", dot: "bg-blue-300" },
  { href: "/incidents", label: "Insiden & Alert", dot: "bg-rose-300" },
  { href: "/notifications", label: "Notifikasi", dot: "bg-cyan-300" },
  { href: "/users", label: "User", dot: "bg-emerald-300" },
];

export default function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { confirm, success } = useFeedback();

  async function logout() {
    const ok = await confirm({
      title: "Keluar",
      message: "Yakin ingin keluar dari akun ini?",
      confirmLabel: "Keluar",
      danger: true,
    });
    if (!ok) return;
    await api("/api/auth/logout", { method: "POST" }).catch(() => undefined);
    success("Anda telah keluar.");
    router.push("/login");
  }

  function isActive(href: string) {
    if (href === "/") return pathname === "/";
    return pathname === href || pathname.startsWith(href + "/");
  }

  return (
    <div className="min-h-screen">
      <div className="flex min-h-screen flex-col overflow-hidden bg-[#1e63f0] shadow-2xl shadow-blue-950/15 md:flex-row">
        <aside className="flex w-full shrink-0 flex-col justify-between py-6 text-white md:w-60">
          <div>
            <div className="flex items-center justify-between px-6 pb-8">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/20 backdrop-blur-sm">
                  <span className="h-2.5 w-2.5 rounded-full bg-white" />
                </div>
                <span className="text-xl font-bold tracking-tight">NetMon</span>
              </div>
              <button
                onClick={logout}
                className="rounded-lg bg-white/15 px-3 py-1.5 text-xs font-medium text-white md:hidden"
              >
                Keluar
              </button>
            </div>

            <nav className="space-y-1.5 pl-4">
              {menu.map((item) => {
                const active = isActive(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={
                      active
                        ? "flex items-center gap-3 rounded-l-full bg-[#f8fafc] px-5 py-3 text-sm font-semibold text-[#1e63f0] shadow-sm"
                        : "flex items-center gap-3 rounded-l-full px-5 py-3 text-sm font-medium text-blue-100 transition hover:bg-white/10 hover:text-white"
                    }
                  >
                    <span className={`h-2 w-2 rounded-full ${active ? "bg-[#1e63f0]" : item.dot}`} />
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="hidden px-4 pt-6 md:block">
            <button
              onClick={logout}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-white/10 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-white/20"
            >
              Keluar
            </button>
          </div>
        </aside>

        <main className="flex-1 bg-[#f8fafc] p-5 md:p-8">{children}</main>
      </div>
    </div>
  );
}
