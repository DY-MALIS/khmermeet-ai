import { ExternalMediaUploadPanel } from "@/components/external-media-upload-panel";
import { requireUser } from "@/lib/session";
import { getServerUiText } from "@/lib/server-ui-text";

export const dynamic = "force-dynamic";

export default async function UploadPage() {
  await requireUser();
  const { language } = await getServerUiText();
  const km = language === "km";

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="kh-page-hero">
        <p className="text-sm font-semibold text-leaf">{km ? "ឯកសារខាងក្រៅ" : "External recording"}</p>
        <h1 className="mt-2 text-3xl font-bold text-ink">{km ? "ផ្ទុកឡើងឯកសារសំឡេង ឬវីដេអូ" : "Upload audio or video"}</h1>
        <p className="mt-2 max-w-2xl text-slate-600">
          {km
            ? "ផ្ទុកឡើងឯកសារសំឡេង ឬវីដេអូចាស់ដែលបានថតរួចហើយ ដើម្បីបំលែងជាអត្ថបទ។"
            : "Upload an existing audio or video file to transcribe it."}
        </p>
      </div>
      <ExternalMediaUploadPanel />
    </div>
  );
}
