export default function ClientsLoading() {
  return (
    <div className="animate-pulse space-y-6">
      <div className="space-y-2">
        <div className="h-4 w-24 rounded bg-sand" />
        <div className="h-10 w-56 rounded-lg bg-sand" />
        <div className="h-4 w-80 max-w-full rounded bg-sand" />
      </div>
      <div className="space-y-2">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="panel h-16 bg-white/70" />
        ))}
      </div>
    </div>
  );
}
