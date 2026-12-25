import { redirect } from "next/navigation";

// The meeting workspace (transcript, summary, Ask Meeting, export) now lives
// under /transcripts, not History - old links and bookmarks to this URL still
// need to land somewhere, so this just forwards them.
export default async function MeetingDetailRedirect({
  params,
  searchParams
}: {
  params: Promise<{ id: string }>;
  searchParams?: Promise<{ transcribe?: string }>;
}) {
  const { id } = await params;
  const query = searchParams ? await searchParams : {};
  const suffix = query.transcribe ? `?transcribe=${encodeURIComponent(query.transcribe)}` : "";
  redirect(`/transcripts/${id}${suffix}`);
}
