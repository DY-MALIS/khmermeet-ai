import { MeetingWorkspace } from "@/components/meeting-workspace";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function TranscriptDetailPage({
  params,
  searchParams
}: {
  params: Promise<{ id: string }>;
  searchParams?: Promise<{ transcribe?: string }>;
}) {
  const { id } = await params;
  const query = searchParams ? await searchParams : {};
  return <MeetingWorkspace id={id} query={query} />;
}
