import { requireUser } from "@/lib/session";
import { getServerUiText } from "@/lib/server-ui-text";
import { TextToSpeechPanel } from "@/components/text-to-speech-panel";

export const dynamic = "force-dynamic";

export default async function TextToSpeechPage() {
  await requireUser();
  const { language } = await getServerUiText();
  const km = language === "km";

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="kh-page-hero">
        <p className="text-sm font-semibold text-leaf">{km ? "ឧបករណ៍សំឡេង" : "Voice tool"}</p>
        <h1 className="mt-2 text-3xl font-bold text-ink">{km ? "បម្លែងអត្ថបទជាសំឡេង" : "Text to speech"}</h1>
        <p className="mt-2 max-w-2xl text-slate-600">
          {km
            ? "វាយអត្ថបទណាមួយ ហើយស្ដាប់វាអានឮៗជាភាសាខ្មែរ ឬអង់គ្លេស។"
            : "Type any text and have it read aloud in Khmer or English."}
        </p>
      </div>
      <TextToSpeechPanel />
    </div>
  );
}
