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

const inputClass =
  "mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 outline-none transition focus:border-blue-600 focus:bg-white focus:ring-4 focus:ring-blue-600/10";

function StatusBadge({ status }: { status: Device["status"] }) {
  const isUp = status === "UP";
  const isDown = status === "DOWN";
  const cls = isUp
    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
    : isDown
      ? "bg-red-50 text-red-700 border-red-200"
      : "bg-slate-100 text-slate-600 border-slate-200";
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${cls}`}>
      <span className={`h-2 w-2 rounded-full ${isUp ? "bg-emerald-500" : isDown ? "bg-red-500" : "bg-slate-400"}`} />
      {status}
    </span>
  );
}

export default function DevicesPage() {
  const { success, error: showError, confirm } = useFeedback();
  const [devices, setDevices] = useState<Device[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "UP" | "DOWN">("ALL");
  const [groupFilter, setGroupFilter] = useState("ALL");
  const [tab, setTab] = useState<"devices" | "groups" | "topology">("devices");

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState<DeviceInput>(emptyForm);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let stopped = false;
    api<Device[]>("/api/devices")
      .then(setDevices)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));

    let ws: WebSocket | null = null;
    let retry: ReturnType<typeof setTimeout> | undefined;

    function connect() {
      if (stopped) return;
      ws = new WebSocket(wsUrl());
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data);
          if (msg.type === "update" && msg.device) {
            const updated: Device = msg.device;
            setDevices((prev) =>
              prev.map((d) =>
                d.id === updated.id
                  ? { ...d, ...updated, reachable: d.reachable || updated.status === "UP" }
                  : d,
              ),
            );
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
  }, []);

  const groups = useMemo(() => {
    const set = new Set<string>();
    devices.forEach((d) => {
      if (d.group_name?.trim()) set.add(d.group_name.trim());
    });
    return Array.from(set).sort();
  }, [devices]);

  const groupSummary = useMemo(() => {
    const map = new Map<string, { total: number; up: number; down: number }>();
    for (const d of devices) {
      const key = d.group_name?.trim() || "Tanpa Grup";
      const row = map.get(key) ?? { total: 0, up: 0, down: 0 };
      row.total += 1;
      if (d.status === "UP") row.up += 1;
      if (d.status === "DOWN") row.down += 1;
      map.set(key, row);
    }
    return Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b));
  }, [devices]);

  const filtered = useMemo(() => {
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

  const statusCounts = useMemo(
    () => ({
      ALL: devices.length,
      UP: devices.filter((d) => d.status === "UP").length,
      DOWN: devices.filter((d) => d.status === "DOWN").length,
    }),
    [devices],
  );

  const summary = useMemo(
    () => ({
      total: devices.length,
      active: devices.filter((d) => d.is_active).length,
      paused: devices.filter((d) => !d.is_active).length,
      down: devices.filter((d) => d.status === "DOWN").length,
    }),
    [devices],
  );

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

  return (
    <>
      <AppShell>
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">Perangkat</h1>
              <p className="text-sm text-slate-500">Kelola semua perangkat jaringan yang dipantau.</p>
            </div>
            <button
              onClick={openAdd}
              className="rounded-full bg-[#1e63f0] px-5 py-2.5 text-sm font-semibold text-white shadow-md shadow-blue-600/20 transition hover:bg-blue-700 active:scale-[0.98]"
            >
              + Tambah Perangkat
            </button>
          </div>

          {error && <p className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-700">{error}</p>}

          <div className="flex gap-1.5 rounded-full bg-slate-200/70 p-1.5 w-fit">
            {(
              [
                ["devices", "Perangkat"],
                ["groups", "Grup"],
                ["topology", "Topologi"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={`rounded-full px-4 py-1.5 text-sm font-semibold transition ${
                  tab === key ? "bg-white text-[#1e63f0] shadow-sm" : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {tab === "groups" && (
            <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
              <h2 className="text-base font-bold text-slate-900">Grup</h2>
              <p className="mb-4 text-xs text-slate-500">Ringkasan perangkat per grup. Klik grup untuk memfilter daftar perangkat.</p>
              {loading ? (
                <p className="p-8 text-center text-sm text-slate-500">Memuat...</p>
              ) : groupSummary.length === 0 ? (
                <p className="p-8 text-center text-sm text-slate-500">Belum ada perangkat.</p>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {groupSummary.map(([name, g]) => (
                    <button
                      key={name}
                      type="button"
                      onClick={() => {
                        setGroupFilter(name === "Tanpa Grup" ? "__NONE__" : name);
                        setTab("devices");
                      }}
                      className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 text-left transition hover:border-blue-300 hover:bg-blue-50/40"
                    >
                      <p className="font-semibold text-slate-900">{name}</p>
                      <p className="mt-1 text-xs text-slate-500">{g.total} perangkat</p>
                      <div className="mt-3 flex gap-3 text-xs font-semibold">
                        <span className="text-emerald-600">{g.up} UP</span>
                        <span className="text-red-600">{g.down} DOWN</span>
                        <span className="text-slate-500">{g.total - g.up - g.down} UNKNOWN</span>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </section>
          )}

          {tab === "topology" && (
            <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
              <h2 className="text-base font-bold text-slate-900">Topologi</h2>
              <p className="mb-4 text-xs text-slate-500">Diagram sederhana perangkat terhadap pusat jaringan.</p>
              {loading ? (
                <p className="p-8 text-center text-sm text-slate-500">Memuat...</p>
              ) : devices.length === 0 ? (
                <p className="p-8 text-center text-sm text-slate-500">Belum ada perangkat.</p>
              ) : (
                <TopologyView devices={devices} />
              )}
            </section>
          )}

          {tab === "devices" && (
          <>
          <div className="grid gap-3 sm:grid-cols-4">
            {(
              [
                ["Total Perangkat", summary.total, "text-slate-900"],
                ["Aktif Dipantau", summary.active, "text-emerald-600"],
                ["Dijeda", summary.paused, "text-slate-500"],
                ["Sedang DOWN", summary.down, "text-red-600"],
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
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari nama, IP, atau grup..."
                className="w-full max-w-md rounded-xl border border-slate-200/80 bg-white px-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 shadow-sm outline-none transition focus:border-blue-600 focus:ring-4 focus:ring-blue-600/10"
              />
              <div className="flex flex-wrap items-center gap-1.5">
                {(["ALL", "UP", "DOWN"] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setStatusFilter(s)}
                    className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                      statusFilter === s
                        ? "bg-[#1e63f0] text-white shadow-sm"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    }`}
                  >
                    {s === "ALL" ? "Semua" : s}
                    <span className="ml-1 opacity-70">{statusCounts[s]}</span>
                  </button>
                ))}
                <select
                  value={groupFilter}
                  onChange={(e) => setGroupFilter(e.target.value)}
                  className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 outline-none focus:border-blue-600"
                >
                  <option value="ALL">Semua Grup</option>
                  {groupSummary.some(([name]) => name === "Tanpa Grup") && (
                    <option value="__NONE__">Tanpa Grup</option>
                  )}
                  {groups.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {loading ? (
              <div className="flex items-center justify-center gap-3 p-12 text-sm text-slate-500">
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-blue-600/30 border-t-blue-600" />
                Memuat data perangkat...
              </div>
            ) : filtered.length === 0 ? (
              <div className="p-12 text-center text-sm text-slate-500">
                {devices.length === 0 ? "Belum ada perangkat yang dipantau." : "Tidak ada perangkat yang cocok dengan filter."}
              </div>
            ) : (
              <div className="space-y-2.5">
                {filtered.map((d) => (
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
                          <Link href={`/devices/${d.id}`} className="font-semibold text-slate-900 transition hover:text-blue-600">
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
                      <span className="text-xs text-slate-400">{formatTime(d.last_checked)}</span>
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
          </>
          )}
        </div>
      </AppShell>

      {showForm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <form onSubmit={save} className="w-full max-w-lg space-y-4 rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl">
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
                <label htmlFor="dev-name" className="block text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Nama Perangkat
                </label>
                <input
                  id="dev-name"
                  className={inputClass}
                  placeholder="Router Utama"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  required
                />
              </div>
              <div>
                <label htmlFor="dev-host" className="block text-xs font-semibold uppercase tracking-wider text-slate-500">
                  IP / Hostname
                </label>
                <input
                  id="dev-host"
                  className={inputClass}
                  placeholder="192.168.1.1"
                  value={form.host}
                  onChange={(e) => setForm({ ...form, host: e.target.value })}
                  required
                />
              </div>
              <div>
                <label htmlFor="dev-group" className="block text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Grup <span className="normal-case tracking-normal font-normal text-slate-400">(opsional)</span>
                </label>
                <input
                  id="dev-group"
                  className={inputClass}
                  placeholder="Core / Lt. 1"
                  value={form.group_name}
                  onChange={(e) => setForm({ ...form, group_name: e.target.value })}
                />
                <p className="mt-1 text-[11px] text-slate-400">Dipakai untuk mengelompokkan perangkat di tab Grup.</p>
              </div>
              <div>
                <label htmlFor="dev-poll" className="block text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Interval Poll (detik)
                </label>
                <input
                  id="dev-poll"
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
                <label htmlFor="dev-fail" className="block text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Fail Threshold
                </label>
                <input
                  id="dev-fail"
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
              <p className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">{formError}</p>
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

function TopologyView({ devices }: { devices: Device[] }) {
  const n = devices.length;
  const radius = Math.max(185, n * 26);
  const W = Math.max(800, 2 * radius + 220);
  const H = Math.max(520, 2 * radius + 120);
  const cx = W / 2;
  const cy = H / 2;

  return (
    <div className="overflow-x-auto">
      <svg
        width={W}
        height={H}
        viewBox={`0 0 ${W} ${H}`}
        className="mx-auto block"
        role="img"
        aria-label={`Topologi ${n} perangkat`}
      >
        {devices.map((d, i) => {
          const angle = (-90 + (360 / n) * i) * (Math.PI / 180);
          const x = cx + radius * Math.cos(angle);
          const y = cy + radius * Math.sin(angle);
          const color = d.status === "UP" ? "#10b981" : d.status === "DOWN" ? "#ef4444" : "#94a3b8";
          return (
            <g key={d.id}>
              <line x1={cx} y1={cy} x2={x} y2={y} stroke="#cbd5e1" strokeWidth="1.5" />
              <circle cx={x} cy={y} r="10" fill={color} stroke="white" strokeWidth="2.5" />
              <text x={x} y={y + 24} textAnchor="middle" fontSize="11" fill="#334155">
                {d.name.length > 18 ? `${d.name.slice(0, 17)}…` : d.name}
              </text>
              <text x={x} y={y + 37} textAnchor="middle" fontSize="10" fill={color}>
                {d.status}
              </text>
            </g>
          );
        })}
        <circle cx={cx} cy={cy} r="30" fill="#1e63f0" />
        <text x={cx} y={cy + 4} textAnchor="middle" fontSize="11" fill="white" fontWeight="600">
          Net
        </text>
      </svg>
      <div className="mt-3 flex flex-wrap justify-center gap-4 text-xs text-slate-500">
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" /> UP
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-red-500" /> DOWN
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-slate-400" /> UNKNOWN
        </span>
        <span className="text-slate-400">{n} perangkat</span>
      </div>
    </div>
  );
}
