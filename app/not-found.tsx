import { getServerUiText } from "@/lib/server-ui-text";
import Link from "next/link";

export default async function NotFound() {
  const { language } = await getServerUiText();
  return (
    <main className="grid min-h-screen place-items-center px-4">
      <div className="kh-card max-w-md p-6 text-center">
        <h1 className="text-2xl font-bold">{language === "km" ? "រកមិនឃើញទំព័រ" : "Page not found"}</h1>
        <p className="mt-2 text-sm text-slate-500">{language === "km" ? "រកមិនឃើញកិច្ចប្រជុំ ឬទំព័រនេះមិនមានទេ។" : "No meeting found or this page does not exist."}</p>
        <Link className="kh-button-primary mt-5 inline-flex" href="/">{language === "km" ? "ត្រឡប់ទៅទំព័រដើម" : "Back to home"}</Link>
      </div>
    </main>
  );
}
