export default function AppLoading() {
  return (
    <div role="status" aria-live="polite" aria-busy="true" className="space-y-6">
      <div className="rounded-[1.75rem] bg-[#073f39] p-6 text-white sm:p-8">
        <p className="text-sm font-semibold text-emerald-100">កំពុងបើកទំព័រ… / Opening page…</p>
        <div className="mt-4 h-8 w-2/3 max-w-sm rounded-lg bg-white/15 motion-safe:animate-pulse" aria-hidden="true" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-hidden="true">
        {Array.from({ length: 4 }, (_, index) => (
          <div key={index} className="h-32 rounded-2xl border border-[#dbe9df] bg-white motion-safe:animate-pulse" />
        ))}
      </div>
      <div className="h-48 rounded-2xl border border-[#dbe9df] bg-white motion-safe:animate-pulse" aria-hidden="true" />
    </div>
  );
}
