export function includedPlanFeatures(language: "km" | "en") {
  const t = (km: string, en: string) => language === "km" ? km : en;
  return [
    t("ថតកិច្ចប្រជុំផ្ទាល់ និងប្រជុំតាមវីដេអូ LiveKit", "Record meetings and host LiveKit video calls"),
    t("បញ្ចូលឯកសារសំឡេង ឬវីដេអូដែលបានថតរួច", "Upload existing audio or video recordings"),
    t("បម្លែងសំឡេងជាអត្ថបទ និងបកប្រែខ្មែរ–អង់គ្លេស", "Khmer and English transcription and translation"),
    t("សេចក្ដីសង្ខេប ការសម្រេចចិត្ត និងសំណួរជាមួយ AI", "AI summaries, decisions, and meeting Q&A"),
    t("កិច្ចការ អ្នកទទួលខុសត្រូវ និងថ្ងៃកំណត់", "Action items, assignees, and deadlines"),
    t("ប្រវត្តិកិច្ចប្រជុំ និងអត្ថបទដែលបានរក្សាទុក", "Meeting history and saved transcripts"),
    t("Scribe Studio សម្រាប់កែ បកប្រែ និងសង្ខេបអត្ថបទ", "Scribe Studio to edit, translate, and summarize text"),
    t("ចងចាំឈ្មោះអ្នកនិយាយពីការថតដែលគាំទ្រ", "Speaker memory for supported recordings"),
    t("បម្លែងអត្ថបទជាសំឡេងខ្មែរ ឬអង់គ្លេស", "Khmer and English text to speech"),
    t("នាំចេញជា Word, Excel និង PowerPoint", "Export to Word, Excel, and PowerPoint")
  ];
}
