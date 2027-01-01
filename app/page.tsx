"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import AppShell from "@/app/components/app-shell";
import { useFeedback } from "@/app/components/feedback";
import ReachBadge from "@/app/components/reach-badge";
import { api, Device, DeviceInput, formatTime, wsUrl } from "@/lib/api";

const emptyForm: DeviceInput = {
  name: "",
  host: "",
  group_name: "",
  poll_interval: 10,
  fail_threshold: 3,
  is_active: true,
};

function StatusBadge({ status }: { status: Device["status"] }) {
  const isUp = status === "UP";
  const isDown = status === "DOWN";
  const cls = isUp
    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
    : isDown
      ? "bg-red-50 text-red-700 border-red-200"
      : "bg-slate-100 text-slate-600 border-slate-200";

  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${cls}`}>
      <span className="relative flex h-2 w-2">
        {isUp && <span className="animate-pulse-ring absolute inline-flex h-full w-full rounded-full bg-emerald-500" />}
        <span
          className={`relative inline-flex h-2 w-2 rounded-full ${
            isUp ? "bg-emerald-500" : isDown ? "bg-red-500" : "bg-slate-400"
          }`}
        />
      </span>
      {status}
    </span>
  );
}

export default function DashboardPage() {
  const { success, error: showError, confirm } = useFeedback();
  const [devices, setDevices] = useState<Device[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [connected, setConnected] = useState(false);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "UP" | "DOWN">("ALL");
  const [groupFilter, setGroupFilter] = useState<string>("ALL");

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState<DeviceInput>(emptyForm);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let stopped = false;
    api<Device[]>("/api/devices")
      .then((data) => setDevices(data))
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));

    let ws: WebSocket | null = null;
    let retry: ReturnType<typeof setTimeout> | undefined;

    function connect() {
      if (stopped) return;
      ws = new WebSocket(wsUrl());
      ws.onopen = () => setConnected(true);
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data);
          if (msg.type === "update" && msg.device) {
            const updated: Device = msg.device;
            setDevices((prev) => {
              if (!prev.some((d) => d.id === updated.id)) return prev;
              return prev.map((d) =>
                d.id === updated.id
                  ? { ...d, ...updated, reachable: d.reachable || updated.status === "UP" }
                  : d,
              );
            });
          }
        } catch {
          // abaikan pesan non-JSON
        }
      };
      ws.onclose = () => {
        setConnected(false);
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
  }, []);

  const stats = useMemo(() => {
    const up = devices.filter((d) => d.status === "UP").length;
    const down = devices.filter((d) => d.status === "DOWN").length;
    const latencies = devices.filter((d) => d.status === "UP" && d.latency_ms != null).map((d) => d.latency_ms as number);
    const avg = latencies.length ? (latencies.reduce((a, b) => a + b, 0) / latencies.length).toFixed(1) : "-";
    return { total: devices.length, up, down, avg };
  }, [devices]);

  const groups = useMemo(() => {
    const set = new Set<string>();
    devices.forEach((d) => {
      if (d.group_name?.trim()) set.add(d.group_name.trim());
    });
    return Array.from(set).sort();
  }, [devices]);

  const groupCounts = useMemo(() => {
    const map = new Map<string, number>();
    devices.forEach((d) => {
      const g = (d.group_name || "").trim();
      if (g) map.set(g, (map.get(g) ?? 0) + 1);
    });
    return map;
  }, [devices]);

  const noGroupCount = useMemo(
    () => devices.filter((d) => !(d.group_name || "").trim()).length,
    [devices],
  );

  const filteredDevices = useMemo(() => {
    const q = search.trim().toLowerCase();
    return devices.filter((d) => {
      if (statusFilter !== "ALL" && d.status !== statusFilter) return false;
      const group = (d.group_name || "").trim();
      if (groupFilter === "__NONE__") {
        if (group) return false;
      } else if (groupFilter !== "ALL" && group !== groupFilter) return false;
      if (!q) return true;
      return (
        d.name.toLowerCase().includes(q) ||
        d.host.toLowerCase().includes(q) ||
        (d.group_name || "").toLowerCase().includes(q)
      );
    });
  }, [devices, search, statusFilter, groupFilter]);

  function openAdd() {
    setEditingId(null);
    setForm(emptyForm);
    setFormError(null);
    setShowForm(true);
  }

  function openEdit(d: Device) {
    setEditingId(d.id);
    setForm({
      name: d.name,
      host: d.host,
      group_name: d.group_name,
      poll_interval: d.poll_interval,
      fail_threshold: d.fail_threshold,
      is_active: d.is_active,
    });
    setFormError(null);
    setShowForm(true);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      const payload: DeviceInput = {
        ...form,
        poll_interval: Number(form.poll_interval),
        fail_threshold: Number(form.fail_threshold),
      };
      if (editingId !== null) {
        const saved = await api<Device>(`/api/devices/${editingId}`, {
          method: "PUT",
          body: JSON.stringify(payload),
        });
        setDevices((prev) => prev.map((d) => (d.id === saved.id ? saved : d)));
        success(`Perangkat "${payload.name}" diperbarui.`);
      } else {
        const saved = await api<Device>("/api/devices", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        setDevices((prev) => [...prev, saved]);
        success(`Perangkat "${payload.name}" ditambahkan.`);
      }
      setShowForm(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Gagal menyimpan");
    } finally {
      setSaving(false);
    }
  }

  async function remove(d: Device) {
    const ok = await confirm({
      title: "Hapus Perangkat",
      message: `Hapus perangkat "${d.name}" beserta seluruh riwayatnya?`,
      confirmLabel: "Hapus",
      danger: true,
    });
    if (!ok) return;
    try {
      await api(`/api/devices/${d.id}`, { method: "DELETE" });
      setDevices((prev) => prev.filter((x) => x.id !== d.id));
      success(`Perangkat "${d.name}" dihapus.`);
    } catch (err) {
      showError(err instanceof Error ? err.message : "Gagal menghapus");
    }
  }

  async function toggleActive(d: Device) {
    try {
      const saved = await api<Device>(`/api/devices/${d.id}`, {
        method: "PUT",
        body: JSON.stringify({
          name: d.name,
          host: d.host,
          group_name: d.group_name,
          poll_interval: d.poll_interval,
          fail_threshold: d.fail_threshold,
          is_active: !d.is_active,
        }),
      });
      setDevices((prev) => prev.map((x) => (x.id === saved.id ? saved : x)));
      success(d.is_active ? `Pemantauan "${d.name}" dijeda.` : `Pemantauan "${d.name}" diaktifkan.`);
    } catch (err) {
      showError(err instanceof Error ? err.message : "Gagal memperbarui");
    }
  }

  const inputClass =
    "mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 outline-none transition focus:border-blue-600 focus:bg-white focus:ring-4 focus:ring-blue-600/10";

  return (
    <>
      <AppShell>
      <div className="space-y-6">
            {/* Top Search & Live Status Bar */}
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="relative w-full max-w-md">
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Cari nama perangkat, IP, atau grup..."
                  className="w-full rounded-xl border border-slate-200/80 bg-white px-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 shadow-sm outline-none transition focus:border-blue-600 focus:ring-4 focus:ring-blue-600/10"
                />
              </div>

              <div className="flex items-center gap-3">
                <div className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-medium shadow-sm">
                  <span className="relative flex h-2 w-2">
                    {connected && (
                      <span className="animate-pulse-ring absolute inline-flex h-full w-full rounded-full bg-emerald-500" />
                    )}
                    <span
                      className={`relative inline-flex h-2 w-2 rounded-full ${
                        connected ? "bg-emerald-500" : "bg-amber-500"
                      }`}
                    />
                  </span>
                  <span className={connected ? "text-emerald-700" : "text-amber-700"}>
                    {connected ? "Live Terhubung" : "Menyambung ulang..."}
                  </span>
                </div>
              </div>
            </div>

            {/* Page Title + Primary CTA */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-slate-900">Dashboard</h1>
                <p className="text-sm text-slate-500">Pantau status dan latensi perangkat jaringan Anda.</p>
              </div>
              <button
                onClick={openAdd}
                className="rounded-full bg-[#1e63f0] px-5 py-2.5 text-sm font-semibold text-white shadow-md shadow-blue-600/20 transition hover:bg-blue-700 active:scale-[0.98]"
              >
                + Tambah Perangkat
              </button>
            </div>

            {/* 4 KPI Cards (First card is vibrant Royal Blue like reference) */}
            <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
              {[
                {
                  key: "ALL" as const,
                  label: "Total Perangkat",
                  value: stats.total,
                  sub: "Terdaftar",
                  primary: true,
                },
                {
                  key: "UP" as const,
                  label: "Online (UP)",
                  value: stats.up,
                  sub: "Aktif merespons",
                  primary: false,
                  valueCls: "text-emerald-600",
                },
                {
                  key: "DOWN" as const,
                  label: "Offline (DOWN)",
                  value: stats.down,
                  sub: "Perlu perhatian",
                  primary: false,
                  valueCls: "text-red-600",
                },
                {
                  key: null,
                  label: "Rata-rata Latency",
                  value: stats.avg === "-" ? "-" : `${stats.avg} ms`,
                  sub: "Waktu respons",
                  primary: false,
                  valueCls: "text-blue-600 font-mono",
                },
              ].map((card) => {
                const clickable = card.key !== null;
                const isSelected = card.key !== null && statusFilter === card.key;
                return (
                  <button
                    key={card.label}
                    type="button"
                    disabled={!clickable}
                    onClick={() => card.key && setStatusFilter(card.key)}
                    className={`rounded-2xl p-5 text-left transition-all duration-200 ${
                      card.primary
                        ? "bg-gradient-to-br from-[#2563eb] to-[#1d4ed8] text-white shadow-lg shadow-blue-600/20"
                        : "border border-slate-200/80 bg-white text-slate-900 shadow-sm hover:border-blue-200"
                    } ${isSelected ? (card.primary ? "ring-2 ring-blue-600 ring-offset-2" : "ring-2 ring-blue-600") : ""} ${
                      clickable ? "cursor-pointer hover:-translate-y-0.5" : "cursor-default"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className={`text-xs font-semibold ${card.primary ? "text-blue-100" : "text-slate-500"}`}>
                        {card.label}
                      </p>
                      <span
                        className={`flex h-7 w-7 items-center justify-center rounded-lg text-xs font-bold ${
                          card.primary ? "bg-white/20 text-white" : "bg-blue-50 text-blue-600"
                        }`}
                      >
                        ●
                      </span>
                    </div>
                    <p className={`mt-2 text-3xl font-bold tracking-tight ${card.primary ? "text-white" : card.valueCls}`}>
                      {card.value}
                    </p>
                    <p className={`mt-1 text-xs ${card.primary ? "text-blue-100" : "text-slate-400"}`}>{card.sub}</p>
                  </button>
                );
              })}
            </section>

            {error && (
              <p className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-700">{error}</p>
            )}

            {/* Device List Card */}
            <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-slate-900">Daftar Perangkat</h2>
                  <p className="text-xs text-slate-500">Kelola dan pantau kondisi setiap node jaringan</p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setGroupFilter("ALL")}
                    className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                      groupFilter === "ALL"
                        ? "bg-[#1e63f0] text-white shadow-sm"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    }`}
                  >
                    Semua Grup
                    <span className="ml-1 opacity-70">{devices.length}</span>
                  </button>
                  {groups.map((g) => (
                    <button
                      key={g}
                      type="button"
                      onClick={() => setGroupFilter(g)}
                      className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                        groupFilter === g
                          ? "bg-[#1e63f0] text-white shadow-sm"
                          : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                      }`}
                    >
                      {g}
                      <span className="ml-1 opacity-70">{groupCounts.get(g) ?? 0}</span>
                    </button>
                  ))}
                  {noGroupCount > 0 && (
                    <button
                      type="button"
                      onClick={() => setGroupFilter("__NONE__")}
                      className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                        groupFilter === "__NONE__"
                          ? "bg-[#1e63f0] text-white shadow-sm"
                          : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                      }`}
                    >
                      Tanpa Grup
                      <span className="ml-1 opacity-70">{noGroupCount}</span>
                    </button>
                  )}
                </div>
              </div>

              {loading ? (
                <div className="flex items-center justify-center gap-3 p-12 text-sm text-slate-500">
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-blue-600/30 border-t-blue-600" />
                  Memuat data perangkat...
                </div>
              ) : filteredDevices.length === 0 ? (
                <div className="p-12 text-center">
                  <p className="text-sm text-slate-500">
                    {devices.length === 0
                      ? "Belum ada perangkat yang dipantau."
                      : "Tidak ada perangkat yang cocok dengan filter."}
                  </p>
                  {devices.length === 0 && (
                    <button
                      onClick={openAdd}
                      className="mt-4 rounded-full bg-blue-50 px-4 py-2 text-sm font-semibold text-blue-600 transition hover:bg-blue-100"
                    >
                      + Tambah Perangkat Pertama
                    </button>
                  )}
                </div>
              ) : (
                <div className="space-y-2.5">
                  {filteredDevices.map((d) => (
                    <div
                      key={d.id}
                      className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-100 bg-slate-50/60 px-4 py-3.5 transition hover:border-blue-200 hover:bg-blue-50/30"
                    >
                      <div className="flex min-w-[200px] items-center gap-3.5">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-100 text-sm font-bold text-blue-700">
                          {d.name.slice(0, 2).toUpperCase()}
                        </div>
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <Link
                              href={`/devices/${d.id}`}
                              className="font-semibold text-slate-900 transition hover:text-blue-600"
                            >
                              {d.name}
                            </Link>
                            {!d.is_active && (
                              <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                                Dijeda
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                            <span className="font-mono">{d.host}</span>
                            {d.group_name && (
                              <>
                                <span>&middot;</span>
                                <span>{d.group_name}</span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-3">
                        <span className="font-mono text-xs font-semibold text-slate-700">
                          {d.latency_ms != null ? `${d.latency_ms.toFixed(1)} ms` : "-"}
                        </span>
                        <span className="text-xs text-slate-400">
                          {d.poll_interval}s / {d.fail_threshold}x
                        </span>
                        <span className="text-xs text-slate-400">
                          {formatTime(d.last_checked)}
                        </span>
                        <StatusBadge status={d.status} />
                        <ReachBadge reachable={d.reachable} />

                        <div className="flex items-center gap-1.5">
                          <Link
                            href={`/devices/${d.id}`}
                            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-blue-300 hover:text-blue-600"
                          >
                            Detail
                          </Link>
                          <details className="relative">
                            <summary className="list-none cursor-pointer select-none rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-100 [&::-webkit-details-marker]:hidden">
                              Aksi
                            </summary>
                            <div className="absolute right-0 z-20 mt-1 w-36 space-y-1 rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg">
                              <button
                                type="button"
                                onClick={() => toggleActive(d)}
                                className="block w-full rounded-lg px-3 py-1.5 text-left text-xs font-medium text-slate-600 transition hover:bg-slate-100"
                              >
                                {d.is_active ? "Jeda" : "Aktifkan"}
                              </button>
                              <button
                                type="button"
                                onClick={() => openEdit(d)}
                                className="block w-full rounded-lg px-3 py-1.5 text-left text-xs font-medium text-slate-600 transition hover:bg-slate-100"
                              >
                                Ubah
                              </button>
                              <button
                                type="button"
                                onClick={() => remove(d)}
                                className="block w-full rounded-lg px-3 py-1.5 text-left text-xs font-medium text-red-600 transition hover:bg-red-50"
                              >
                                Hapus
                              </button>
                            </div>
                          </details>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
    </AppShell>

      {/* Modal Add / Edit Device */}
      {showForm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={save}
            className="w-full max-w-lg space-y-4 rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">
                {editingId !== null ? "Ubah Perangkat" : "Tambah Perangkat Baru"}
              </h2>
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="rounded-lg px-2 py-1 text-sm text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
              >
                ✕
              </button>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="dash-name" className="block text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Nama Perangkat
                </label>
                <input
                  id="dash-name"
                  className={inputClass}
                  placeholder="Router Utama"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  required
                />
              </div>
              <div>
                <label htmlFor="dash-host" className="block text-xs font-semibold uppercase tracking-wider text-slate-500">
                  IP / Hostname
                </label>
                <input
                  id="dash-host"
                  className={inputClass}
                  placeholder="192.168.1.1"
                  value={form.host}
                  onChange={(e) => setForm({ ...form, host: e.target.value })}
                  required
                />
              </div>
              <div>
                <label htmlFor="dash-group" className="block text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Grup <span className="font-normal normal-case tracking-normal text-slate-400">(opsional)</span>
                </label>
                <input
                  id="dash-group"
                  className={inputClass}
                  placeholder="Core / Lt. 1"
                  value={form.group_name}
                  onChange={(e) => setForm({ ...form, group_name: e.target.value })}
                />
                <p className="mt-1 text-[11px] text-slate-400">Dipakai untuk mengelompokkan perangkat.</p>
              </div>
              <div>
                <label htmlFor="dash-poll" className="block text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Interval Poll (detik)
                </label>
                <input
                  id="dash-poll"
                  type="number"
                  min={1}
                  className={inputClass}
                  value={form.poll_interval}
                  onChange={(e) => setForm({ ...form, poll_interval: Number(e.target.value) })}
                  required
                />
                <p className="mt-1 text-[11px] text-slate-400">Seberapa sering perangkat dicek.</p>
              </div>
              <div>
                <label htmlFor="dash-fail" className="block text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Fail Threshold
                </label>
                <input
                  id="dash-fail"
                  type="number"
                  min={1}
                  className={inputClass}
                  value={form.fail_threshold}
                  onChange={(e) => setForm({ ...form, fail_threshold: Number(e.target.value) })}
                  required
                />
                <p className="mt-1 text-[11px] text-slate-400">Jumlah gagal berturut-turut sebelum dianggap DOWN.</p>
              </div>
              <label className="flex cursor-pointer items-center gap-2.5 self-end pb-2.5 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={form.is_active}
                  onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
                  className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                />
                Aktifkan pemantauan
              </label>
            </div>

            {formError && (
              <p className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
                {formError}
              </p>
            )}

            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-600 transition hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#1e63f0] px-5 py-2 text-sm font-semibold text-white shadow-md shadow-blue-600/20 transition hover:bg-blue-700 disabled:opacity-60"
              >
                {saving && (
                  <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/40 border-t-white" />
                )}
                {saving ? "Menyimpan..." : "Simpan"}
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
