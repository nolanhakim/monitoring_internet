"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  CategoryScale,
  Chart,
  Filler,
  LineController,
  LineElement,
  LinearScale,
  PointElement,
  Tooltip,
} from "chart.js";
import AppShell from "@/app/components/app-shell";
import { api, Device, formatTime, Incident, LatencyPoint, parseUtc, wsUrl } from "@/lib/api";

Chart.register(LineController, LineElement, PointElement, LinearScale, CategoryScale, Tooltip, Filler);

type Range = "1h" | "24h" | "7d";
type StatusSegment = { status: "UP" | "DOWN"; start: string; end: string | null };

function EmptyState({ title, hint }: { title: string; hint: string }) {
  return (
    <div className="flex flex-col items-center gap-1.5 p-10 text-center">
      <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-5 w-5" aria-hidden="true">
          <circle cx="12" cy="12" r="9" />
          <path d="M12 8v4M12 16h.01" strokeLinecap="round" />
        </svg>
      </div>
      <p className="text-sm font-semibold text-slate-700">{title}</p>
      <p className="max-w-xs text-xs text-slate-500">{hint}</p>
    </div>
  );
}

function formatDuration(sec: number | null): string {
  if (sec == null) return "-";
  if (sec < 60) return `${sec} dtk`;
  if (sec < 3600) return `${Math.floor(sec / 60)} mnt ${sec % 60} dtk`;
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  return `${h} jam ${m} mnt`;
}

export default function DeviceDetail() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const [device, setDevice] = useState<Device | null>(null);
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [points, setPoints] = useState<LatencyPoint[]>([]);
  const [segments, setSegments] = useState<StatusSegment[]>([]);
  const [range, setRange] = useState<Range>("1h");
  const [error, setError] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const chartRef = useRef<Chart | null>(null);
  const statusRef = useRef<string>("");

  useEffect(() => {
    api<Device>(`/api/devices/${id}`)
      .then((d) => {
        setDevice(d);
        statusRef.current = d.status;
      })
      .catch((err) => setError(err.message));
    api<Incident[]>(`/api/devices/${id}/incidents`)
      .then(setIncidents)
      .catch((err) => setError(err.message));
  }, [id]);

  useEffect(() => {
    api<LatencyPoint[]>(`/api/devices/${id}/latency?range=${range}`)
      .then(setPoints)
      .catch((err) => setError(err.message));
    api<StatusSegment[]>(`/api/devices/${id}/status-history?range=${range}`)
      .then(setSegments)
      .catch((err) => setError(err.message));
  }, [id, range]);

  useEffect(() => {
    let ws: WebSocket | null = null;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;

    function connect() {
      if (stopped) return;
      ws = new WebSocket(wsUrl());
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data);
          if (msg.type !== "update" || !msg.device || String(msg.device.id) !== id) return;
          const updated: Device = msg.device;
          setDevice(updated);
          if (updated.status !== statusRef.current) {
            statusRef.current = updated.status;
            api<Incident[]>(`/api/devices/${id}/incidents`)
              .then(setIncidents)
              .catch((err) => setError(err.message));
            api<LatencyPoint[]>(`/api/devices/${id}/latency?range=${range}`)
              .then(setPoints)
              .catch((err) => setError(err.message));
            api<StatusSegment[]>(`/api/devices/${id}/status-history?range=${range}`)
              .then(setSegments)
              .catch((err) => setError(err.message));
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
      ws?.close();
    };
  }, [id, range]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    chartRef.current?.destroy();

    const ctx = canvas.getContext("2d");
    const gradient = ctx?.createLinearGradient(0, 0, 0, 260);
    gradient?.addColorStop(0, "rgba(37, 99, 235, 0.28)");
    gradient?.addColorStop(1, "rgba(37, 99, 235, 0.0)");

    chartRef.current = new Chart(canvas, {
      type: "line",
      data: {
        labels: points.map((p) => new Date(p.t * 1000).toLocaleString()),
        datasets: [
          {
            label: "Latency (ms)",
            data: points.map((p) => p.latency),
            borderColor: "#2563eb",
            backgroundColor: gradient || "rgba(37, 99, 235, 0.12)",
            fill: true,
            tension: 0.3,
            pointRadius: 0,
            pointHoverRadius: 5,
            pointHoverBackgroundColor: "#2563eb",
            borderWidth: 2.5,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { intersect: false, mode: "index" },
        plugins: {
          tooltip: {
            backgroundColor: "#0f172a",
            titleColor: "#f8fafc",
            bodyColor: "#93c5fd",
            padding: 10,
          },
        },
        scales: {
          x: {
            grid: { color: "rgba(148, 163, 184, 0.15)" },
            ticks: { color: "#64748b", maxTicksLimit: 8, autoSkip: true },
          },
          y: {
            beginAtZero: true,
            grid: { color: "rgba(148, 163, 184, 0.15)" },
            ticks: { color: "#64748b" },
            title: { display: true, text: "ms", color: "#64748b" },
          },
        },
      },
    });
    return () => chartRef.current?.destroy();
  }, [points]);

  return (
    <AppShell>
      <div className="space-y-6">
        <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-sm text-slate-500">
          <Link href="/devices" className="font-medium text-slate-600 transition hover:text-blue-600">
            &larr; Perangkat
          </Link>
          <span>/</span>
          <span className="font-semibold text-slate-900">{device?.name ?? "Detail Perangkat"}</span>
        </nav>

        {error && (
          <p className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-700">{error}</p>
        )}

        {device && (
          <section className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="flex items-center gap-3">
                  <h1 className="text-2xl font-bold tracking-tight text-slate-900">{device.name}</h1>
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-0.5 text-xs font-semibold ${device.status === "UP"
                      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                      : device.status === "DOWN"
                        ? "border-red-200 bg-red-50 text-red-700"
                        : "border-slate-200 bg-slate-100 text-slate-600"
                      }`}
                  >
                    <span
                      className={`h-2 w-2 rounded-full ${device.status === "UP"
                        ? "bg-emerald-500"
                        : device.status === "DOWN"
                          ? "bg-red-500"
                          : "bg-slate-400"
                        }`}
                    />
                    {device.status}
                  </span>
                </div>
                <p className="mt-1 font-mono text-sm text-blue-600">{device.host}</p>
                <p className="mt-2 text-xs text-slate-500">
                  Grup: <span className="font-medium text-slate-700">{device.group_name || "-"}</span> &middot; Interval{" "}
                  <span className="font-medium text-slate-700">{device.poll_interval} dtk</span> &middot; Threshold{" "}
                  <span className="font-medium text-slate-700">{device.fail_threshold}x</span> &middot; Terakhir dicek{" "}
                  <span className="font-medium text-slate-700">{formatTime(device.last_checked)}</span>
                </p>
              </div>
              <div className="rounded-2xl bg-gradient-to-br from-[#2563eb] to-[#1d4ed8] px-5 py-3.5 text-right text-white shadow-md shadow-blue-600/20">
                <p className="text-[11px] font-medium uppercase tracking-wider text-blue-100">Latency Saat Ini</p>
                <p className="mt-0.5 font-mono text-2xl font-bold">
                  {device.latency_ms != null ? `${device.latency_ms.toFixed(1)} ms` : "-"}
                </p>
              </div>
            </div>
          </section>
        )}

        <section className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-sm">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-bold text-slate-900">Grafik Latency</h2>
            <div className="inline-flex rounded-full bg-slate-100 p-1">
              {(["1h", "24h", "7d"] as Range[]).map((r) => (
                <button
                  key={r}
                  onClick={() => setRange(r)}
                  className={`rounded-full px-3.5 py-1 text-xs font-semibold transition ${range === r ? "bg-[#1e63f0] text-white shadow-sm" : "text-slate-600 hover:text-slate-900"
                    }`}
                >
                  {r}
                </button>
              ))}
            </div>
          </div>
          <div className="h-72">
            <canvas ref={canvasRef} />
          </div>
        </section>

        <section className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm">
          <div className="border-b border-slate-100 px-6 py-4">
            <h2 className="text-base font-bold text-slate-900">Riwayat Online / Offline</h2>
          </div>
          {segments.length === 0 ? (
            <EmptyState title="Belum ada riwayat status" hint={`Tidak ada data online/offline pada rentang ${range}.`} />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-left text-sm">
                <thead className="border-b border-slate-100 bg-slate-50 text-xs uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-6 py-3 font-semibold">Status</th>
                    <th className="px-6 py-3 font-semibold">Online / Offline Mulai</th>
                    <th className="px-6 py-3 font-semibold">Selesai</th>
                    <th className="px-6 py-3 font-semibold">Durasi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {segments.map((seg, i) => {
                    const durSec = seg.end
                      ? Math.max(0, Math.round((parseUtc(seg.end).getTime() - parseUtc(seg.start).getTime()) / 1000))
                      : null;
                    return (
                      <tr key={`${seg.start}-${i}`} className="hover:bg-blue-50/30">
                        <td className="px-6 py-3.5">
                          <span
                            className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                              seg.status === "UP"
                                ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                                : "border-red-200 bg-red-50 text-red-700"
                            }`}
                          >
                            {seg.status === "UP" ? "ONLINE" : "OFFLINE"}
                          </span>
                        </td>
                        <td className="px-6 py-3.5 text-slate-800">{formatTime(seg.start)}</td>
                        <td className="px-6 py-3.5 text-slate-500">
                          {seg.end ? formatTime(seg.end) : <span className="font-medium text-slate-600">Sekarang</span>}
                        </td>
                        <td className="px-6 py-3.5 font-mono text-xs text-slate-700">
                          {durSec != null ? formatDuration(durSec) : "-"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm">
          <div className="border-b border-slate-100 px-6 py-4">
            <h2 className="text-base font-bold text-slate-900">Riwayat Insiden</h2>
          </div>
          {incidents.length === 0 ? (
            <EmptyState title="Belum ada insiden" hint="Gangguan perangkat yang terdeteksi akan tercatat di sini." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-100 bg-slate-50 text-xs uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-6 py-3 font-semibold">Mulai</th>
                    <th className="px-6 py-3 font-semibold">Selesai</th>
                    <th className="px-6 py-3 font-semibold">Durasi</th>
                    <th className="px-6 py-3 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {incidents.map((inc) => (
                    <tr key={inc.id} className="hover:bg-blue-50/30">
                      <td className="px-6 py-3.5 text-slate-800">{formatTime(inc.started_at)}</td>
                      <td className="px-6 py-3.5 text-slate-500">
                        {inc.resolved_at ? formatTime(inc.resolved_at) : "-"}
                      </td>
                      <td className="px-6 py-3.5 font-mono text-xs text-slate-700">
                        {formatDuration(inc.duration_sec)}
                      </td>
                      <td className="px-6 py-3.5">
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${inc.resolved_at
                            ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                            : "border-red-200 bg-red-50 text-red-700"
                            }`}
                        >
                          {inc.resolved_at ? "Selesai" : "Berlangsung"}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}
