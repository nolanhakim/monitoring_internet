"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";

type ToastKind = "success" | "error";
type ToastItem = { id: number; kind: ToastKind; message: string };

export type ConfirmOptions = {
  title?: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
};

type ConfirmState = ConfirmOptions & { resolve: (ok: boolean) => void };

type FeedbackApi = {
  success: (message: string) => void;
  error: (message: string) => void;
  confirm: (options: ConfirmOptions) => Promise<boolean>;
};

const FeedbackContext = createContext<FeedbackApi | null>(null);

export function useFeedback(): FeedbackApi {
  const ctx = useContext(FeedbackContext);
  if (!ctx) throw new Error("useFeedback harus dipakai di dalam FeedbackProvider");
  return ctx;
}

const toastStyle: Record<ToastKind, string> = {
  success: "border-emerald-200 bg-emerald-50 text-emerald-800",
  error: "border-red-200 bg-red-50 text-red-800",
};

function Toast({ item, onDismiss }: { item: ToastItem; onDismiss: (id: number) => void }) {
  useEffect(() => {
    const timer = setTimeout(() => onDismiss(item.id), item.kind === "error" ? 6000 : 3500);
    return () => clearTimeout(timer);
  }, [item, onDismiss]);

  return (
    <div
      role={item.kind === "error" ? "alert" : "status"}
      className={`pointer-events-auto flex max-w-sm items-start gap-2 rounded-xl border px-4 py-2.5 text-sm shadow-lg ${toastStyle[item.kind]}`}
    >
      <span className="font-bold">{item.kind === "success" ? "✓" : "⚠"}</span>
      <span className="flex-1">{item.message}</span>
      <button
        type="button"
        onClick={() => onDismiss(item.id)}
        aria-label="Tutup notifikasi"
        className="-mr-1 rounded px-1 text-sm opacity-60 transition hover:opacity-100"
      >
        ✕
      </button>
    </div>
  );
}

function ConfirmDialog({
  state,
  onChoose,
}: {
  state: ConfirmState;
  onChoose: (ok: boolean) => void;
}) {
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onChoose(false);
      if (e.key === "Enter") onChoose(true);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onChoose]);

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm"
      role="alertdialog"
      aria-modal="true"
      aria-label={state.title ?? "Konfirmasi"}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onChoose(false);
      }}
    >
      <div className="w-full max-w-sm rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl">
        <h2 className="text-lg font-bold text-slate-900">{state.title ?? "Konfirmasi"}</h2>
        <p className="mt-2 text-sm text-slate-600">{state.message}</p>
        <div className="mt-5 flex justify-end gap-2.5">
          <button
            type="button"
            onClick={() => onChoose(false)}
            className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-600 transition hover:bg-slate-50"
          >
            {state.cancelLabel ?? "Batal"}
          </button>
          <button
            type="button"
            autoFocus
            onClick={() => onChoose(true)}
            className={`rounded-xl px-5 py-2 text-sm font-semibold text-white shadow-md transition ${
              state.danger
                ? "bg-red-600 shadow-red-600/20 hover:bg-red-700"
                : "bg-[#1e63f0] shadow-blue-600/20 hover:bg-blue-700"
            }`}
          >
            {state.confirmLabel ?? "Ya, Lanjutkan"}
          </button>
        </div>
      </div>
    </div>
  );
}

export function FeedbackProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [confirmState, setConfirmState] = useState<ConfirmState | null>(null);
  const confirmRef = useRef<ConfirmState | null>(null);
  const idRef = useRef(0);

  const dismiss = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback((kind: ToastKind, message: string) => {
    idRef.current += 1;
    const id = idRef.current;
    setToasts((prev) => [...prev.slice(-3), { id, kind, message }]);
  }, []);

  const confirm = useCallback((options: ConfirmOptions) => {
    return new Promise<boolean>((resolve) => {
      const next: ConfirmState = { ...options, resolve };
      confirmRef.current = next;
      setConfirmState(next);
    });
  }, []);

  const choose = useCallback((ok: boolean) => {
    const current = confirmRef.current;
    confirmRef.current = null;
    setConfirmState(null);
    current?.resolve(ok);
  }, []);

  const api = useMemo<FeedbackApi>(
    () => ({
      success: (message) => notify("success", message),
      error: (message) => notify("error", message),
      confirm,
    }),
    [notify, confirm],
  );

  return (
    <FeedbackContext.Provider value={api}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 top-4 z-[60] flex flex-col items-center gap-2 px-4 sm:items-end sm:pr-4">
        {toasts.map((item) => (
          <Toast key={item.id} item={item} onDismiss={dismiss} />
        ))}
      </div>
      {confirmState && <ConfirmDialog state={confirmState} onChoose={choose} />}
    </FeedbackContext.Provider>
  );
}
