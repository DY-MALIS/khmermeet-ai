export type DisplayLanguage = "km" | "en";

export const languageNames: Record<DisplayLanguage, string> = {
  km: "ខ្មែរ",
  en: "English"
};

export const navigationLabels = {
  km: {
    dashboard: "ផ្ទាំងគ្រប់គ្រង",
    meetings: "ប្រជុំ",
    recorder: "ថតសំឡេង",
    upload: "សំឡេងទៅជាអត្ថបទ (ផ្ទុកឯកសារ)",
    transcript: "អត្ថបទប្រជុំ",
    aiSummary: "សង្ខេបដោយ AI",
    studio: "Scribe Studio",
    tasks: "កិច្ចការ",
    history: "ប្រវត្តិ",
    voices: "សំឡេងដែលចងចាំ",
    textToSpeech: "អត្ថបទទៅជាសំឡេង",
    billing: "ការបង់ប្រាក់",
    settings: "ការកំណត់",
    navGroupMeeting: "កិច្ចប្រជុំ",
    navGroupAccount: "គណនី",
    language: "ភាសា",
    localMode: "របៀប Local MVP",
    aiWorkspace: "AI Workspace"
  },
  en: {
    dashboard: "Dashboard",
    meetings: "Meetings",
    recorder: "Recorder",
    upload: "Speech to text (upload file)",
    transcript: "Transcript",
    aiSummary: "AI Summary",
    studio: "Scribe Studio",
    tasks: "Tasks",
    history: "History",
    voices: "Voice memory",
    textToSpeech: "Text to speech",
    billing: "Billing",
    settings: "Settings",
    navGroupMeeting: "Meetings",
    navGroupAccount: "Account",
    language: "Language",
    localMode: "Local MVP mode",
    aiWorkspace: "AI Workspace"
  }
} satisfies Record<DisplayLanguage, Record<string, string>>;
