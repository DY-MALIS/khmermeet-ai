import Link from "next/link";
import { SUPPORT_TELEGRAM_URL } from "@/lib/support-contact";

export const metadata = { title: "Terms of Service | KhmerMeet AI" };

export default function TermsPage() {
  return <main className="mx-auto max-w-3xl px-5 py-12 text-slate-800">
    <Link href="/" className="text-sm font-semibold text-emerald-700">← KhmerMeet AI</Link>
    <h1 className="mt-8 text-3xl font-bold">លក្ខខណ្ឌប្រើប្រាស់ / Terms of Service</h1>
    <p className="mt-3 text-sm text-slate-500">កែប្រែចុងក្រោយ / Last updated: 23 December 2026</p>
    <div className="mt-8 space-y-7 leading-7">
      <section><h2 className="text-xl font-bold">ការប្រើប្រាស់សេវា / Using the service</h2><p>KhmerMeet AI ជួយថត ឬផ្ទុកឡើងកិច្ចប្រជុំ បម្លែងសំឡេងជាអត្ថបទ និងរៀបចំសេចក្ដីសង្ខេប។ អ្នកទទួលខុសត្រូវលើសិទ្ធិប្រើឯកសារដែលផ្ទុកឡើង និងការជូនដំណឹងដល់អ្នកដែលត្រូវបានថត។ You are responsible for having permission to upload content and record participants.</p></section>
      <section><h2 className="text-xl font-bold">លទ្ធផល AI / AI output</h2><p>អត្ថបទ និងសេចក្ដីសង្ខេបដែលបង្កើតដោយ AI អាចមានកំហុស។ សូមផ្ទៀងផ្ទាត់ឈ្មោះ កាលបរិច្ឆេទ ការសម្រេច និងការងារសំខាន់ៗជាមួយសំឡេងដើម មុនចែករំលែក ឬពឹងផ្អែកលើវា។ AI transcripts and summaries can be inaccurate; check important details against the original recording.</p></section>
      <section><h2 className="text-xl font-bold">គម្រោង និងការបង់ប្រាក់ / Plans and payments</h2><p>គម្រោងបង់ប្រាក់មានតម្លៃ និងកូតាប្រចាំខែដូចបង្ហាញនៅទំព័រតម្លៃ។ ការបង់ប្រាក់តាម QR អាចត្រូវការការផ្ទៀងផ្ទាត់ដោយអ្នកគ្រប់គ្រង មុនគម្រោងត្រូវបានបើក។ Paid plans have the displayed monthly price and limits. QR payments may require manual verification before activation.</p></section>
      <section><h2 className="text-xl font-bold">ការសងប្រាក់ / Refund requests</h2><p>មុនបង់ប្រាក់ សូមពិនិត្យគម្រោង និងចំនួនទឹកប្រាក់ឱ្យបានច្បាស់។ ប្រសិនបើមានការបង់ប្រាក់ខុស ឬសេវាមិនត្រូវបានបើកបន្ទាប់ពីផ្ទៀងផ្ទាត់ សូមផ្ញើភស្តុតាងបង់ប្រាក់តាមទំនាក់ទំនងខាងក្រោម ដើម្បីឱ្យយើងពិនិត្យសំណើ។ ការស្នើសុំមិនមានន័យថានឹងទទួលបានប្រាក់វិញដោយស្វ័យប្រវត្តិទេ។ Contact support with payment evidence for a review of incorrect payments or failed activation; refunds are not automatic.</p></section>
      <section><h2 className="text-xl font-bold">ទំនាក់ទំនង / Contact</h2><p><a className="text-emerald-700 underline" href={SUPPORT_TELEGRAM_URL}>Telegram @malis7171</a></p></section>
    </div>
    <p className="mt-10 text-sm"><Link href="/privacy" className="text-emerald-700 underline">គោលការណ៍ឯកជនភាព / Privacy Policy</Link></p>
  </main>;
}
