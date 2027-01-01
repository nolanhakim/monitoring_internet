"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useFeedback } from "@/app/components/feedback";
import { api } from "@/lib/api";

const inputClass =
  "w-full rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3 text-sm text-slate-900 placeholder:text-slate-400 outline-none transition-all duration-200 focus:border-blue-600 focus:bg-white focus:ring-4 focus:ring-blue-600/10";

export default function RegisterPage() {
  const router = useRouter();
  const { success, error: showError } = useFeedback();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (password !== confirm) {
      setError("Konfirmasi password tidak sama");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await api<{ username: string }>("/api/auth/register", {
        method: "POST",
        body: JSON.stringify({ username, password }),
      });
      success(`Akun "${res.username}" berhasil dibuat.`);
      router.push("/");
    } catch (err) {
      showError(err instanceof Error ? err.message : "Registrasi gagal");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="grid min-h-screen grid-rows-[auto_1fr] bg-[#f4f7fb] lg:grid-cols-[1.15fr_1fr] lg:grid-rows-1">
      <section className="relative isolate flex flex-col justify-between gap-8 overflow-hidden bg-gradient-to-br from-[#2563eb] via-[#1e56e0] to-[#1d4ed8] p-6 text-white lg:p-12">
        <div className="pointer-events-none absolute -left-24 -top-24 h-72 w-72 rounded-full bg-white/10 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 right-0 h-72 w-72 rounded-full bg-sky-300/20 blur-3xl" />

        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/20 backdrop-blur-sm">
            <span className="h-2.5 w-2.5 rounded-full bg-white" />
          </div>
          <span className="text-xl font-bold tracking-tight">NetMon Web</span>
        </div>

        <div className="hidden space-y-5 lg:block">
          <div className="inline-flex items-center gap-2 rounded-full border border-white/25 bg-white/15 px-3.5 py-1 text-xs font-medium text-white backdrop-blur-sm">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-300" />
            Real-time Network Telemetry
          </div>
          <h2 className="max-w-md text-3xl font-semibold leading-tight tracking-tight">
            Buat akun untuk mulai memantau jaringan.
          </h2>
          <p className="max-w-md text-sm leading-relaxed text-blue-100">
            Daftar sekali, lalu langsung masuk ke dashboard monitoring untuk mengelola perangkat, melihat grafik latensi, dan melacak insiden.
          </p>
        </div>

        <div className="hidden text-xs text-blue-200 lg:block">
          NetMon Web &middot; Modern Network Monitoring
        </div>
      </section>

      <section className="flex items-center justify-center p-6 lg:p-12">
        <div className="w-full max-w-md rounded-3xl border border-slate-200/80 bg-white p-8 shadow-xl shadow-blue-950/5">
          <form onSubmit={submit} className="space-y-5">
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">Daftar Akun</h1>
              <p className="mt-1.5 text-sm text-slate-500">Buat akun admin baru untuk NetMon Web.</p>
            </div>

            <div>
              <label htmlFor="username" className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-500">
                Username
              </label>
              <input
                id="username"
                className={inputClass}
                placeholder="Minimal 3 karakter"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                autoComplete="username"
                autoFocus
                minLength={3}
                maxLength={50}
                pattern="[A-Za-z0-9_.\-]+"
                title="Minimal 3 karakter: huruf, angka, titik, garis bawah, atau strip"
                required
              />
            </div>

            <div>
              <label htmlFor="password" className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-500">
                Password
              </label>
              <div className="relative">
                <input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  className={`${inputClass} pr-24`}
                  placeholder="Minimal 6 karakter"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="new-password"
                  minLength={6}
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-pressed={showPassword}
                  className="absolute inset-y-1.5 right-1.5 rounded-lg px-3 text-xs font-semibold text-blue-600 transition hover:bg-blue-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
                >
                  {showPassword ? "Sembunyi" : "Lihat"}
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="confirm" className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-500">
                Konfirmasi Password
              </label>
              <input
                id="confirm"
                type={showPassword ? "text" : "password"}
                className={inputClass}
                placeholder="Ulangi password"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                autoComplete="new-password"
                minLength={6}
                required
              />
            </div>

            {error && (
              <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={loading}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-blue-600/25 transition-all duration-200 hover:bg-blue-700 active:scale-[0.99] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:cursor-wait disabled:opacity-60"
            >
              {loading && (
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden="true" />
              )}
              {loading ? "Memproses..." : "Daftar"}
            </button>

            <p className="pt-2 text-center text-sm text-slate-500">
              Sudah punya akun?{" "}
              <Link href="/login" className="font-semibold text-blue-600 underline-offset-4 transition hover:text-blue-700 hover:underline">
                Masuk
              </Link>
            </p>
          </form>
        </div>
      </section>
    </main>
  );
}
