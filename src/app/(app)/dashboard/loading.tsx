export default function DashboardLoading() {
  return (
    <div className="animate-pulse space-y-9">
      <div className="space-y-3">
        <div className="h-4 w-40 rounded bg-sand" />
        <div className="h-12 w-72 max-w-full rounded-lg bg-sand" />
        <div className="h-4 w-96 max-w-full rounded bg-sand" />
      </div>
      <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="panel h-28 bg-white/70" />
        ))}
      </div>
      <div className="panel h-80 bg-white/70" />
    </div>
  );
}
