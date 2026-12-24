import Link from "next/link";
import { SUPPORT_TELEGRAM_URL } from "@/lib/support-contact";

export const metadata = { title: "Privacy Policy | KhmerMeet AI" };

export default function PrivacyPage() {
  return <main className="mx-auto max-w-3xl px-5 py-12 text-slate-800">
    <Link href="/" className="text-sm font-semibold text-emerald-700">← KhmerMeet AI</Link>
    <h1 className="mt-8 text-3xl font-bold">គោលការណ៍ឯកជនភាព / Privacy Policy</h1>
    <p className="mt-3 text-sm text-slate-500">កែប្រែចុងក្រោយ / Last updated: 23 December 2026</p>
    <div className="mt-8 space-y-7 leading-7">
      <section><h2 className="text-xl font-bold">ទិន្នន័យដែលប្រើ / Data we use</h2><p>យើងប្រើព័ត៌មានគណនី Google របស់អ្នក ដើម្បីឱ្យអ្នកចូលប្រើ និងកំណត់ថាកិច្ចប្រជុំណាជារបស់អ្នក។ នៅពេលអ្នកផ្ទុកឡើង ឬថតកិច្ចប្រជុំ យើងដំណើរការឯកសារសំឡេង/វីដេអូ អត្ថបទដែលបម្លែង សេចក្ដីសង្ខេប និងការងារពាក់ព័ន្ធ។ We use account information for sign-in and process recordings, transcripts, summaries and tasks that you create.</p></section>
      <section><h2 className="text-xl font-bold">គោលបំណង និងអ្នកផ្តល់សេវា / Purpose and providers</h2><p>ទិន្នន័យនេះត្រូវបានប្រើសម្រាប់ផ្ទុកកំណត់ត្រា បម្លែងសំឡេង សង្ខេប និងផ្តល់មុខងារប្រជុំ។ ដើម្បីដំណើរការមុខងារទាំងនេះ អត្ថបទ ឬសំឡេងពាក់ព័ន្ធអាចត្រូវផ្ញើទៅអ្នកផ្តល់សេវា AI កន្លែងផ្ទុកទិន្នន័យ និងប្រព័ន្ធប្រជុំដែលកម្មវិធីប្រើ។ Recordings and text may be processed by the AI, storage and meeting service providers used by the app.</p></section>
      <section><h2 className="text-xl font-bold">ការថតអ្នកដទៃ / Recording other people</h2><p>មុនថត ឬផ្ទុកឡើងការសន្ទនារបស់អ្នកដទៃ សូមជូនដំណឹងដល់អ្នកចូលរួម និងទទួលការយល់ព្រមដែលចាំបាច់។ Before recording or uploading other people’s speech, notify participants and obtain any required consent.</p></section>
      <section><h2 className="text-xl font-bold">ការគ្រប់គ្រងទិន្នន័យ / Your choices</h2><p>អ្នកអាចមើលកំណត់ត្រារបស់ខ្លួន និងលុបកិច្ចប្រជុំតាមមុខងារ History។ ប្រសិនបើចង់ស្នើសុំជំនួយអំពីទិន្នន័យគណនី សូមទាក់ទងមកយើង។ You can review your records and delete meetings in History. Contact us for account data requests.</p></section>
      <section><h2 className="text-xl font-bold">សុវត្ថិភាព / Security</h2><p>ការចូលទៅកាន់កំណត់ត្រាផ្ទាល់ខ្លួនត្រូវការការចូលគណនី។ ទោះយ៉ាងណា គ្មានប្រព័ន្ធអ៊ីនធឺណិតណាអាចធានាសុវត្ថិភាពបាន ១០០% ទេ។ Access to personal records requires sign-in. No internet service can guarantee absolute security.</p></section>
      <section><h2 className="text-xl font-bold">ទំនាក់ទំនង / Contact</h2><p>សម្រាប់សំណួរអំពីឯកជនភាព សូមទាក់ទង <a className="text-emerald-700 underline" href={SUPPORT_TELEGRAM_URL}>Telegram @malis7171</a>។ For privacy questions, contact us there.</p></section>
    </div>
    <p className="mt-10 text-sm"><Link href="/terms" className="text-emerald-700 underline">លក្ខខណ្ឌប្រើប្រាស់ / Terms of Service</Link></p>
  </main>;
}
