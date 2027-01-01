"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useFeedback } from "@/app/components/feedback";
import { api } from "@/lib/api";

const nodes = [
  { x: 200, y: 160, r: 18, label: "Core Gateway", latency: "1.2 ms" },
  { x: 70, y: 65, r: 10, label: "ISP Fiber", latency: "4.8 ms" },
  { x: 330, y: 55, r: 10, label: "Switch Lt. 2", latency: "0.9 ms" },
  { x: 355, y: 215, r: 10, label: "AP Lobby", latency: "3.1 ms" },
  { x: 250, y: 285, r: 10, label: "Server Rack", latency: "0.6 ms" },
  { x: 55, y: 240, r: 10, label: "AP Gudang", latency: "5.4 ms" },
];

const inputClass =
  "w-full rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3 text-sm text-slate-900 placeholder:text-slate-400 outline-none transition-all duration-200 focus:border-blue-600 focus:bg-white focus:ring-4 focus:ring-blue-600/10";

function InteractiveTopology() {
  const [activeIdx, setActiveIdx] = useState<number | null>(null);
  const hub = nodes[0];

  return (
    <div className="relative flex w-full max-w-lg flex-col items-center">
      <svg viewBox="0 0 400 330" className="w-full drop-shadow-[0_12px_30px_rgba(15,23,42,0.18)]" aria-hidden="true">
        <defs>
          <radialGradient id="hubGlow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.35" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
          </radialGradient>
        </defs>
        <circle cx={hub.x} cy={hub.y} r="75" fill="url(#hubGlow)" />

        {nodes.slice(1).map((n, i) => {
          const idx = i + 1;
          const isActive = activeIdx === idx || activeIdx === 0;
          const path = `M${hub.x} ${hub.y} L${n.x} ${n.y}`;
          return (
            <g key={i}>
              <path
                d={path}
                className={`transition-all duration-300 ${isActive ? "stroke-white" : "stroke-white/35"}`}
                strokeWidth={isActive ? "2.5" : "1.5"}
                strokeDasharray={isActive ? "none" : "4 4"}
              />
              <circle r="3.5" className="fill-white motion-reduce:hidden">
                <animateMotion path={path} dur={`${2 + i * 0.45}s`} repeatCount="indefinite" />
              </circle>
            </g>
          );
        })}

        {nodes.map((n, i) => {
          const isHovered = activeIdx === i;
          return (
            <g
              key={i}
              className="cursor-pointer"
              onMouseEnter={() => setActiveIdx(i)}
              onMouseLeave={() => setActiveIdx(null)}
            >
              <circle
                cx={n.x}
                cy={n.y}
                r={n.r + (isHovered ? 12 : 8)}
                className={`transition-all duration-300 ${isHovered ? "fill-white/30" : "fill-white/15"}`}
              />
              <circle
                cx={n.x}
                cy={n.y}
                r={n.r}
                className={`transition-all duration-200 ${
                  isHovered ? "fill-white stroke-blue-200" : "fill-blue-700 stroke-white"
                }`}
                strokeWidth="2"
              />
              <circle cx={n.x} cy={n.y} r="3.5" className={isHovered ? "fill-blue-600" : "fill-white"} />
            </g>
          );
        })}
      </svg>

      <div className="mt-2 flex h-9 items-center gap-2 rounded-full border border-white/25 bg-white/15 px-4 text-xs text-white backdrop-blur-md">
        <span className="h-2 w-2 rounded-full bg-emerald-300 animate-pulse" />
        {activeIdx !== null ? (
          <span>
            <strong className="font-semibold">{nodes[activeIdx].label}</strong> &middot; Latency{" "}
            <span className="font-mono text-blue-100">{nodes[activeIdx].latency}</span>
          </span>
        ) : (
          <span className="text-blue-100">Arahkan kursor ke node untuk inspeksi simulasi</span>
        )}
      </div>
    </div>
  );
}

export default function LoginPage() {
  const router = useRouter();
  const { success, error: showError } = useFeedback();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await api<{ username: string }>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ username, password }),
      });
      success(`Berhasil masuk sebagai ${res.username}.`);
      router.push("/");
    } catch (err) {
      showError(err instanceof Error ? err.message : "Login gagal");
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

        <div className="hidden justify-center lg:flex">
          <InteractiveTopology />
        </div>

        <div className="hidden lg:block">
          <h2 className="max-w-md text-3xl font-semibold leading-tight tracking-tight">
            Pantau seluruh jaringan dari satu layar.
          </h2>
          <p className="mt-3 max-w-md text-sm leading-relaxed text-blue-100">
            Deteksi gangguan lebih cepat dengan pemantauan latensi real-time, riwayat insiden, dan status perangkat otomatis.
          </p>
        </div>
      </section>

      <section className="flex items-center justify-center p-6 lg:p-12">
        <div className="w-full max-w-md rounded-3xl border border-slate-200/80 bg-white p-8 shadow-xl shadow-blue-950/5">
          <form onSubmit={submit} className="space-y-5">
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">Selamat datang</h1>
              <p className="mt-1.5 text-sm text-slate-500">Masuk untuk membuka dashboard monitoring.</p>
            </div>

            <div>
              <label htmlFor="username" className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-500">
                Username
              </label>
              <input
                id="username"
                className={inputClass}
                placeholder="Masukkan username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                autoComplete="username"
                autoFocus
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
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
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

            <button
              type="submit"
              disabled={loading}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-blue-600/25 transition-all duration-200 hover:bg-blue-700 active:scale-[0.99] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:cursor-wait disabled:opacity-60"
            >
              {loading && (
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden="true" />
              )}
              {loading ? "Memproses..." : "Masuk ke Dashboard"}
            </button>

            <p className="pt-2 text-center text-sm text-slate-500">
              Belum punya akun?{" "}
              <Link href="/register" className="font-semibold text-blue-600 underline-offset-4 transition hover:text-blue-700 hover:underline">
                Daftar sekarang
              </Link>
            </p>
          </form>
        </div>
      </section>
    </main>
  );
}
