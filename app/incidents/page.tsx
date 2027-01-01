"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import AppShell from "@/app/components/app-shell";
import { api, formatTime, parseUtc, wsUrl } from "@/lib/api";

type IncidentRow = {
  id: number;
  device_id: number;
  device_name: string;
  device_host: string;
  started_at: string;
  resolved_at: string | null;
  duration_sec: number | null;
};

function formatDuration(sec: number | null): string {
  if (sec == null) return "-";
  if (sec < 60) return `${sec} dtk`;
  if (sec < 3600) return `${Math.floor(sec / 60)} mnt ${sec % 60} dtk`;
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  return `${h} jam ${m} mnt`;
}

function relativeTime(iso: string, now: number): string {
  const diff = Math.max(0, Math.floor((now - parseUtc(iso).getTime()) / 1000));
  if (diff < 5) return "baru saja";
  if (diff < 60) return `${diff} dtk lalu`;
  if (diff < 3600) return `${Math.floor(diff / 60)} mnt lalu`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} jam lalu`;
  return `${Math.floor(diff / 86400)} hari lalu`;
}

function durationOf(inc: IncidentRow, now: number): number | null {
  if (inc.duration_sec != null) return inc.duration_sec;
  if (inc.resolved_at) {
    return Math.max(
      0,
      Math.round((parseUtc(inc.resolved_at).getTime() - parseUtc(inc.started_at).getTime()) / 1000),
    );
  }
  if (!now) return null;
  return Math.max(0, Math.round((now - parseUtc(inc.started_at).getTime()) / 1000));
}

function StatusBadge({ resolved }: { resolved: boolean }) {
  if (resolved) {
    return (
      <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
        Selesai
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-red-200 bg-red-50 px-2.5 py-0.5 text-xs font-semibold text-red-700">
      <span className="relative flex h-1.5 w-1.5">
        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-400 opacity-75" />
        <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-red-500" />
      </span>
      Berjalan
    </span>
  );
}

const tabs = [
  ["ALL", "Semua"],
  ["OPEN", "Berjalan"],
  ["RESOLVED", "Selesai"],
] as const;

export default function IncidentsPage() {
  const [rows, setRows] = useState<IncidentRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<"ALL" | "OPEN" | "RESOLVED">("ALL");
  const [search, setSearch] = useState("");
  const [now, setNow] = useState(0);

  useEffect(() => {
    const init = setTimeout(() => setNow(Date.now()), 0);
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      clearTimeout(init);
      clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    let stopped = false;
    const load = () =>
      api<IncidentRow[]>("/api/incidents")
        .then(setRows)
        .catch((err) => setError(err.message))
        .finally(() => setLoading(false));
    load();

    let ws: WebSocket | null = null;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let refresh: ReturnType<typeof setTimeout> | undefined;

    function connect() {
      if (stopped) return;
      ws = new WebSocket(wsUrl());
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data);
          if (msg.type === "update") {
            if (refresh) clearTimeout(refresh);
            refresh = setTimeout(load, 300);
          }
        } catch {
          // abaikan
        }
      };
      ws.onclose = () => {
        if (!stopped) retry = setTimeout(connect, 3000);
      };
      ws.onerror = () => ws?.close();
    }
    connect();

    return () => {
      stopped = true;
      if (retry) clearTimeout(retry);
      if (refresh) clearTimeout(refresh);
      ws?.close();
    };
  }, []);

  const counts = useMemo(
    () => ({
      ALL: rows.length,
      OPEN: rows.filter((r) => r.resolved_at === null).length,
      RESOLVED: rows.filter((r) => r.resolved_at !== null).length,
    }),
    [rows],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (filter === "OPEN" && r.resolved_at !== null) return false;
      if (filter === "RESOLVED" && r.resolved_at === null) return false;
      if (!q) return true;
      return r.device_name.toLowerCase().includes(q) || r.device_host.toLowerCase().includes(q);
    });
  }, [rows, filter, search]);

  return (
    <AppShell>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Insiden &amp; Alert</h1>
          <p className="text-sm text-slate-500">
            Riwayat gangguan perangkat.{" "}
            {counts.OPEN > 0 && (
              <span className="font-semibold text-red-600">{counts.OPEN} insiden sedang berjalan.</span>
            )}
          </p>
        </div>

        {error && <p className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-700">{error}</p>}

        <div className="grid gap-3 sm:grid-cols-3">
          {(
            [
              ["Total Insiden", counts.ALL, "text-slate-900"],
              ["Sedang Berjalan", counts.OPEN, "text-red-600"],
              ["Selesai", counts.RESOLVED, "text-emerald-600"],
            ] as const
          ).map(([label, value, color]) => (
            <div key={label} className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p>
              <p className={`mt-1 text-2xl font-bold ${color}`}>{value}</p>
            </div>
          ))}
        </div>

        <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-bold text-slate-900">Daftar Insiden</h2>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari perangkat atau host..."
                className="w-48 rounded-full border border-slate-200 bg-white px-3.5 py-1.5 text-xs text-slate-700 placeholder:text-slate-400 outline-none transition focus:border-blue-600 focus:ring-4 focus:ring-blue-600/10 sm:w-56"
              />
              <div className="flex gap-1.5">
                {tabs.map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setFilter(key)}
                    className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                      filter === key
                        ? "bg-[#1e63f0] text-white shadow-sm"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    }`}
                  >
                    {label}
                    <span className="ml-1 opacity-70">{counts[key]}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {loading ? (
            <div className="flex items-center justify-center gap-3 p-12 text-sm text-slate-500">
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-blue-600/30 border-t-blue-600" />
              Memuat insiden...
            </div>
          ) : filtered.length === 0 ? (
            <div className="flex flex-col items-center gap-2 p-12 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-500">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-6 w-6" aria-hidden="true">
                  <path d="M12 9v4M12 17h.01" strokeLinecap="round" />
                  <path d="M10.3 3.9 2.6 17.2A2 2 0 0 0 4.3 20h15.4a2 2 0 0 0 1.7-2.8L13.7 3.9a2 2 0 0 0-3.4 0Z" strokeLinejoin="round" />
                </svg>
              </div>
              <p className="text-sm font-semibold text-slate-700">
                {rows.length === 0 ? "Belum ada insiden tercatat" : "Tidak ada insiden untuk filter ini"}
              </p>
              <p className="max-w-xs text-xs text-slate-500">
                {rows.length === 0
                  ? "Gangguan perangkat akan muncul di sini saat status berubah DOWN."
                  : "Coba ubah kata kunci pencarian atau pilih filter lain."}
              </p>
              {rows.length > 0 && filter !== "ALL" && (
                <button
                  type="button"
                  onClick={() => setFilter("ALL")}
                  className="mt-2 rounded-full border border-slate-300 bg-white px-4 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                >
                  Tampilkan semua
                </button>
              )}
            </div>
          ) : (
            <>
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full min-w-[640px] text-left text-sm">
                  <thead className="text-xs uppercase tracking-wide text-slate-500">
                    <tr className="border-b border-slate-100">
                      <th className="px-3 py-2.5">Perangkat</th>
                      <th className="px-3 py-2.5">Mulai</th>
                      <th className="px-3 py-2.5">Pulih</th>
                      <th className="px-3 py-2.5">Durasi</th>
                      <th className="px-3 py-2.5">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filtered.map((inc) => (
                      <tr key={inc.id} className="hover:bg-slate-50/60">
                        <td className="px-3 py-3">
                          <Link
                            href={`/devices/${inc.device_id}`}
                            className="font-semibold text-slate-900 hover:text-blue-600"
                          >
                            {inc.device_name}
                          </Link>
                          <div className="font-mono text-xs text-slate-500">{inc.device_host}</div>
                        </td>
                        <td className="px-3 py-3 text-xs text-slate-600">
                          {formatTime(inc.started_at)}
                          <div className="text-[11px] text-slate-400">{relativeTime(inc.started_at, now)}</div>
                        </td>
                        <td className="px-3 py-3 text-xs text-slate-600">
                          {inc.resolved_at ? formatTime(inc.resolved_at) : <span className="text-slate-400">Belum pulih</span>}
                        </td>
                        <td className="px-3 py-3 text-xs">
                          <span className={inc.resolved_at ? "text-slate-600" : "font-medium text-red-600"}>
                            {formatDuration(durationOf(inc, now))}
                          </span>
                        </td>
                        <td className="px-3 py-3">
                          <StatusBadge resolved={inc.resolved_at !== null} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="space-y-2.5 md:hidden">
                {filtered.map((inc) => (
                  <div key={inc.id} className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <Link
                          href={`/devices/${inc.device_id}`}
                          className="font-semibold text-slate-900 hover:text-blue-600"
                        >
                          {inc.device_name}
                        </Link>
                        <div className="font-mono text-xs text-slate-500">{inc.device_host}</div>
                      </div>
                      <StatusBadge resolved={inc.resolved_at !== null} />
                    </div>
                    <dl className="mt-3 grid grid-cols-3 gap-2 text-xs">
                      <div>
                        <dt className="text-slate-400">Mulai</dt>
                        <dd className="text-slate-700">{formatTime(inc.started_at)}</dd>
                        <dd className="text-[11px] text-slate-400">{relativeTime(inc.started_at, now)}</dd>
                      </div>
                      <div>
                        <dt className="text-slate-400">Pulih</dt>
                        <dd className="text-slate-700">
                          {inc.resolved_at ? formatTime(inc.resolved_at) : "Belum pulih"}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-slate-400">Durasi</dt>
                        <dd className={inc.resolved_at ? "text-slate-700" : "font-medium text-red-600"}>
                          {formatDuration(durationOf(inc, now))}
                        </dd>
                      </div>
                    </dl>
                  </div>
                ))}
              </div>

              <p className="mt-4 text-[11px] text-slate-400">
                Menampilkan {filtered.length} dari {rows.length} insiden · maksimal 100 insiden terbaru.
              </p>
            </>
          )}
        </section>
      </div>
    </AppShell>
  );
}
