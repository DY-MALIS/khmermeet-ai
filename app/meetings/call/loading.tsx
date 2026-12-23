export default function MeetingCallLoading() {
  return (
    <div role="status" aria-live="polite" className="mx-auto w-full max-w-[88rem] space-y-5 px-3 py-4 sm:px-6 sm:py-6 lg:px-8">
      <p className="text-sm font-semibold text-[#087862]">កំពុងបើកការប្រជុំ / Opening meeting…</p>
      <div className="h-10 w-64 animate-pulse rounded-xl bg-slate-200" aria-hidden="true" />
      <div className="h-48 animate-pulse rounded-2xl bg-white" aria-hidden="true" />
    </div>
  );
}
