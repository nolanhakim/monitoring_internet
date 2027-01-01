export const API_BASE = process.env.NEXT_PUBLIC_BACKEND_URL ?? "http://localhost:8000";

export type Status = "UP" | "DOWN" | "UNKNOWN";

export type Device = {
  id: number;
  name: string;
  host: string;
  group_name: string;
  poll_interval: number;
  fail_threshold: number;
  is_active: boolean;
  status: Status;
  latency_ms: number | null;
  last_checked: string | null;
  created_at: string;
  reachable?: boolean;
};

export type DeviceInput = {
  name: string;
  host: string;
  group_name: string;
  poll_interval: number;
  fail_threshold: number;
  is_active: boolean;
};

export type Incident = {
  id: number;
  device_id: number;
  started_at: string;
  resolved_at: string | null;
  duration_sec: number | null;
};

export type LatencyPoint = { t: number; latency: number };

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(API_BASE + path, {
    credentials: "include",
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
  });
  if (res.status === 401) {
    if (typeof window !== "undefined" && window.location.pathname !== "/login") {
      window.location.replace("/login");
    }
    throw new Error("Belum login");
  }
  if (!res.ok) {
    let detail = `HTTP ${res.status}`;
    try {
      const data = await res.json();
      const d = data.detail;
      if (typeof d === "string") detail = d;
      else if (Array.isArray(d)) detail = d.map((x) => x?.msg ?? JSON.stringify(x)).join("; ");
      else if (d != null) detail = JSON.stringify(d);
    } catch {
      // biarkan detail default
    }
    throw new Error(detail);
  }
  return res.json();
}

export function wsUrl(): string {
  return API_BASE.replace(/^http/, "ws") + "/ws";
}

export function parseUtc(iso: string): Date {
  return new Date(iso.endsWith("Z") ? iso : iso + "Z");
}

export function formatTime(iso: string | null): string {
  if (!iso) return "-";
  return parseUtc(iso).toLocaleString();
}
