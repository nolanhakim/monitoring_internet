"use client";

import { useEffect, useState } from "react";
import AppShell from "@/app/components/app-shell";
import { useFeedback } from "@/app/components/feedback";
import { api, formatTime } from "@/lib/api";

type User = { id: number; username: string; created_at: string; is_admin?: boolean };

const inputClass =
  "mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 outline-none transition focus:border-blue-600 focus:bg-white focus:ring-4 focus:ring-blue-600/10";

export default function UsersPage() {
  const { success, error: showError, confirm } = useFeedback();
  const [users, setUsers] = useState<User[]>([]);
  const [meId, setMeId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    Promise.all([api<User[]>("/api/users"), api<{ id: number }>("/api/auth/me")])
      .then(([data, me]) => {
        if (cancelled) return;
        setUsers(data);
        setMeId(me.id);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Gagal memuat user");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!showForm) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setShowForm(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [showForm]);

  function openAdd() {
    setEditingId(null);
    setUsername("");
    setPassword("");
    setFormError(null);
    setShowForm(true);
  }

  function openEdit(u: User) {
    setEditingId(u.id);
    setUsername(u.username);
    setPassword("");
    setFormError(null);
    setShowForm(true);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      if (editingId !== null) {
        const saved = await api<User>(`/api/users/${editingId}`, {
          method: "PUT",
          body: JSON.stringify({ username, password }),
        });
        setUsers((prev) => prev.map((u) => (u.id === saved.id ? saved : u)));
        success(`User "${saved.username}" diperbarui.`);
      } else {
        const saved = await api<User>("/api/users", {
          method: "POST",
          body: JSON.stringify({ username, password }),
        });
        setUsers((prev) => [...prev, saved]);
        success(`User "${saved.username}" ditambahkan.`);
      }
      setShowForm(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Gagal menyimpan");
    } finally {
      setSaving(false);
    }
  }

  async function removeUser(u: User) {
    const ok = await confirm({
      title: "Hapus User",
      message: `Hapus user "${u.username}"?`,
      confirmLabel: "Hapus",
      danger: true,
    });
    if (!ok) return;
    try {
      await api(`/api/users/${u.id}`, { method: "DELETE" });
      setUsers((prev) => prev.filter((x) => x.id !== u.id));
      success(`User "${u.username}" dihapus.`);
    } catch (err) {
      showError(err instanceof Error ? err.message : "Gagal menghapus user");
    }
  }

  return (
    <>
      <AppShell>
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2.5">
                <h1 className="text-2xl font-bold tracking-tight text-slate-900">User</h1>
                {!loading && (
                  <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-blue-700">
                    {users.length} user
                  </span>
                )}
              </div>
              <p className="text-sm text-slate-500">Kelola akun yang bisa login dan mengakses dashboard.</p>
            </div>
            <button
              onClick={openAdd}
              className="rounded-full bg-[#1e63f0] px-5 py-2.5 text-sm font-semibold text-white shadow-md shadow-blue-600/20 transition hover:bg-blue-700 active:scale-[0.98]"
            >
              + Tambah User
            </button>
          </div>

          {error && <p className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-700">{error}</p>}

          <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
            {loading ? (
              <div className="flex items-center justify-center gap-3 p-12 text-sm text-slate-500">
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-blue-600/30 border-t-blue-600" />
                Memuat user...
              </div>
            ) : users.length === 0 ? (
              <div className="flex flex-col items-center gap-2 p-12 text-center">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 text-blue-600">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-6 w-6" aria-hidden="true">
                    <circle cx="12" cy="8" r="4" />
                    <path d="M4 20c0-3.3 3.6-6 8-6s8 2.7 8 6" strokeLinecap="round" />
                  </svg>
                </div>
                <p className="text-sm font-semibold text-slate-700">Belum ada user</p>
                <p className="max-w-xs text-xs text-slate-500">Tambahkan akun agar bisa login ke dashboard.</p>
                <button
                  onClick={openAdd}
                  className="mt-2 rounded-full bg-[#1e63f0] px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-blue-700"
                >
                  + Tambah User
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[520px] text-left text-sm">
                  <thead className="text-xs uppercase tracking-wide text-slate-500">
                    <tr className="border-b border-slate-100">
                      <th className="px-3 py-2.5">Username</th>
                      <th className="px-3 py-2.5">Dibuat</th>
                      <th className="px-3 py-2.5 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {users.map((u) => (
                      <tr key={u.id} className="hover:bg-slate-50/60">
                        <td className="px-3 py-3">
                          <div className="flex items-center gap-3">
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-100 text-xs font-bold uppercase text-blue-700">
                              {u.username.slice(0, 2)}
                            </div>
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-semibold text-slate-900">{u.username}</span>
                                {u.id === meId && (
                                  <span className="rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-700">
                                    Anda
                                  </span>
                                )}
                                {u.is_admin && (
                                  <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700">
                                    Admin
                                  </span>
                                )}
                              </div>
                              {u.id === meId && (
                                <p className="mt-0.5 text-[11px] text-slate-400">Akun Anda — tidak dapat dihapus</p>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-3 text-xs text-slate-600">{formatTime(u.created_at)}</td>
                        <td className="px-3 py-3">
                          <div className="flex justify-end gap-1.5">
                            <button
                              onClick={() => openEdit(u)}
                              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-100"
                            >
                              Ubah
                            </button>
                            <button
                              onClick={() => removeUser(u)}
                              disabled={u.id === meId}
                              title={u.id === meId ? "Tidak bisa menghapus akun sendiri" : undefined}
                              className="rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-600 transition hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-40"
                            >
                              Hapus
                            </button>
                          </div>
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

      {showForm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setShowForm(false);
          }}
        >
          <form onSubmit={save} className="w-full max-w-md space-y-4 rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">{editingId !== null ? "Ubah User" : "Tambah User"}</h2>
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="rounded-lg px-2 py-1 text-sm text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
              >
                ✕
              </button>
            </div>

            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500">
              Username
              <input
                className={inputClass}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                minLength={3}
                maxLength={50}
                pattern="[A-Za-z0-9_.\-]+"
                title="Minimal 3 karakter: huruf, angka, titik, garis bawah, atau strip"
                required
              />
            </label>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500">
              Password
              <input
                type="password"
                className={inputClass}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="new-password"
                minLength={editingId !== null ? undefined : 6}
                placeholder={editingId !== null ? "Password baru (opsional)" : "Minimal 6 karakter"}
                required={editingId === null}
              />
              {editingId !== null && (
                <span className="mt-1 block text-[11px] font-normal normal-case tracking-normal text-slate-400">
                  Kosongkan jika tidak ingin mengganti password.
                </span>
              )}
            </label>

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
