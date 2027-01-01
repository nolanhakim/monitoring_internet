import { Suspense } from "react";
import DeviceDetail from "./device-detail";

export default function Page() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center gap-3 bg-[#f8fafc] p-8 text-sm text-slate-500">
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-blue-600/30 border-t-blue-600" />
          Memuat detail perangkat...
        </div>
      }
    >
      <DeviceDetail />
    </Suspense>
  );
}
