export default function ReachBadge({ reachable }: { reachable?: boolean }) {
  const known = reachable === true;
  return (
    <span
      title={
        known
          ? "Bisa dijangkau dari PC ini (pernah merespons ping)"
          : "Belum pernah merespons ping dari PC ini; kemungkinan di luar jangkauan"
      }
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${
        known
          ? "border-sky-200 bg-sky-50 text-sky-700"
          : "border-slate-200 bg-slate-50 text-slate-500"
      }`}
    >
      {known ? "Terjangkau" : "Tak terjangkau"}
    </span>
  );
}
