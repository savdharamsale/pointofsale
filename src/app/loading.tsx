export default function Loading() {
  return (
    <div className="space-y-3 animate-pulse">
      <div className="h-11 rounded-xl bg-slate-200" />
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <div className="h-24 rounded-xl bg-slate-200" />
        <div className="h-24 rounded-xl bg-slate-200" />
        <div className="h-24 rounded-xl bg-slate-200" />
        <div className="h-24 rounded-xl bg-slate-200" />
      </div>
      <div className="h-40 rounded-xl bg-slate-200" />
    </div>
  );
}
