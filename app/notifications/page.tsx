"use client";

import { useEffect, useState } from "react";
import AppShell from "@/app/components/app-shell";
import { useFeedback } from "@/app/components/feedback";
import { api } from "@/lib/api";

type Settings = {
  telegram_token_set: boolean;
  telegram_chat_id: string;
  telegram_configured: boolean;
};

export default function NotificationsPage() {
  const { success, error: showError } = useFeedback();
  const [settings, setSettings] = useState<Settings | null>(null);
  const [loading, setLoading] = useState(true);
  const [token, setToken] = useState("");
  const [chatId, setChatId] = useState("");
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api<Settings>("/api/notifications/settings")
      .then((data) => {
        if (cancelled) return;
        setSettings(data);
        setChatId(data.telegram_chat_id);
      })
      .catch((err) => {
        if (!cancelled) showError(err instanceof Error ? err.message : "Gagal memuat pengaturan");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [showError]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const data = await api<Settings>("/api/notifications/settings", {
        method: "PUT",
        body: JSON.stringify({ telegram_token: token, telegram_chat_id: chatId }),
      });
      setSettings(data);
      setToken("");
      success(token.trim() ? "Token dan Chat ID disimpan." : "Pengaturan Telegram disimpan.");
    } catch (err) {
      showError(err instanceof Error ? err.message : "Gagal menyimpan");
    } finally {
      setSaving(false);
    }
  }

  async function sendTest() {
    setTesting(true);
    try {
      await api("/api/notifications/test", { method: "POST" });
      success("Pesan tes berhasil dikirim ke Telegram.");
    } catch (err) {
      showError(err instanceof Error ? err.message : "Gagal mengirim tes");
    } finally {
      setTesting(false);
    }
  }

  const inputClass =
    "mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 outline-none transition focus:border-blue-600 focus:bg-white focus:ring-4 focus:ring-blue-600/10";

  return (
    <AppShell>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Notifikasi</h1>
          <p className="text-sm text-slate-500">Pengaturan pengiriman alert Telegram saat status perangkat berubah.</p>
        </div>

        <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">Telegram Bot</h2>
              <p className="mt-1 text-xs text-slate-500">
                Alert dikirim saat perangkat berubah <span className="font-semibold">UP → DOWN</span> dan{" "}
                <span className="font-semibold">DOWN → UP</span>.
              </p>
              {!loading && (
                <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] font-medium">
                  <span
                    className={`rounded-full px-2 py-0.5 ${
                      settings?.telegram_token_set ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"
                    }`}
                  >
                    Token: {settings?.telegram_token_set ? "tersimpan" : "belum diisi"}
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 ${
                      settings?.telegram_chat_id ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"
                    }`}
                  >
                    Chat ID: {settings?.telegram_chat_id ? "terisi" : "belum diisi"}
                  </span>
                </div>
              )}
            </div>
            {loading ? (
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-blue-600/30 border-t-blue-600" />
            ) : (
              <span
                className={`rounded-full border px-3 py-1 text-xs font-semibold ${
                  settings?.telegram_configured
                    ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                    : "border-slate-200 bg-slate-100 text-slate-600"
                }`}
              >
                {settings?.telegram_configured ? "Terkonfigurasi" : "Belum dikonfigurasi"}
              </span>
            )}
          </div>

          {!loading && !settings?.telegram_configured && (
            <div className="mt-4 rounded-xl border border-blue-100 bg-blue-50/60 p-4 text-xs text-slate-600">
              <p className="text-sm font-semibold text-slate-800">Cara mengaktifkan notifikasi Telegram</p>
              <ol className="mt-2 list-decimal space-y-1 pl-5">
                <li>Buat bot di Telegram lewat @BotFather, lalu salin token yang diberikan.</li>
                <li>Kirim pesan ke bot Anda (atau tambahkan bot ke grup), lalu ambil Chat ID dari @userinfobot.</li>
                <li>Tempel Token dan Chat ID di form di bawah, lalu klik Simpan Pengaturan.</li>
                <li>Klik Cek / Kirim Tes untuk memastikan pesan masuk.</li>
              </ol>
            </div>
          )}

          <form onSubmit={save} className="mt-5 grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="tg-token" className="block text-xs font-semibold uppercase tracking-wider text-slate-500">
                Bot Token
              </label>
              <input
                id="tg-token"
                type="password"
                className={inputClass}
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder={settings?.telegram_token_set ? "Sudah tersimpan — isi untuk mengganti" : "123456:ABC-DEF..."}
                autoComplete="off"
                aria-describedby="tg-token-hint"
              />
              <p id="tg-token-hint" className="mt-1 text-[11px] text-slate-400">
                Dapatkan dari @BotFather.{" "}
                {settings?.telegram_token_set
                  ? "Token sudah tersimpan — isi hanya jika ingin mengganti."
                  : "Isi token bot Anda."}
              </p>
            </div>
            <div>
              <label htmlFor="tg-chat" className="block text-xs font-semibold uppercase tracking-wider text-slate-500">
                Chat ID
              </label>
              <input
                id="tg-chat"
                className={inputClass}
                value={chatId}
                onChange={(e) => setChatId(e.target.value)}
                placeholder="123456789 atau -100..."
                aria-describedby="tg-chat-hint"
              />
              <p id="tg-chat-hint" className="mt-1 text-[11px] text-slate-400">
                ID chat/grup tujuan yang menerima alert.
              </p>
            </div>

            <div className="flex flex-wrap gap-2.5 sm:col-span-2">
              <button
                type="submit"
                disabled={saving || loading}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#1e63f0] px-5 py-2 text-sm font-semibold text-white shadow-md shadow-blue-600/20 transition hover:bg-blue-700 disabled:opacity-50"
              >
                {saving && (
                  <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/40 border-t-white" />
                )}
                {saving ? "Menyimpan..." : "Simpan Pengaturan"}
              </button>
              <span
                className="inline-flex"
                title={!settings?.telegram_configured ? "Simpan Token dan Chat ID terlebih dahulu" : undefined}
              >
                <button
                  type="button"
                  onClick={sendTest}
                  disabled={testing || !settings?.telegram_configured}
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {testing && (
                    <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-slate-300 border-t-slate-600" />
                  )}
                  {testing ? "Mengirim..." : "Cek / Kirim Tes"}
                </button>
              </span>
            </div>
          </form>
        </section>
      </div>
    </AppShell>
  );
}
