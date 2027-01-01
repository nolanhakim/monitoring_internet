import Link from "next/link";

export default function NotFound() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#f8fafc] p-6">
      <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-xl shadow-blue-950/5">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-50 text-blue-600">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-7 w-7" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5M8.5 11h5" strokeLinecap="round" />
          </svg>
        </div>
        <p className="mt-4 text-xs font-semibold uppercase tracking-wider text-slate-400">Error 404</p>
        <h1 className="mt-1 text-xl font-bold tracking-tight text-slate-900">Halaman tidak ditemukan</h1>
        <p className="mt-1.5 text-sm text-slate-500">
          Alamat yang Anda buka tidak tersedia atau sudah dipindahkan.
        </p>
        <div className="mt-5 flex justify-center gap-2.5">
          <Link
            href="/"
            className="rounded-xl bg-[#1e63f0] px-5 py-2 text-sm font-semibold text-white shadow-md shadow-blue-600/20 transition hover:bg-blue-700"
          >
            Ke Dashboard
          </Link>
          <Link
            href="/devices"
            className="rounded-xl border border-slate-200 bg-white px-5 py-2 text-sm font-medium text-slate-600 transition hover:bg-slate-50"
          >
            Perangkat
          </Link>
        </div>
      </div>
    </main>
  );
}
