export default function AppLoading() {
  return (
    <div className="animate-pulse space-y-6">
      <div className="h-10 w-64 rounded-lg bg-sand" />
      <div className="h-4 w-96 max-w-full rounded bg-sand" />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <div className="panel h-28 bg-white/70" />
        <div className="panel h-28 bg-white/70" />
        <div className="panel h-28 bg-white/70" />
      </div>
      <div className="panel h-64 bg-white/70" />
    </div>
  );
}
