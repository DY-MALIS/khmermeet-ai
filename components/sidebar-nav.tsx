"use client";

import { AudioLines, BarChart3, Bot, CalendarPlus, CreditCard, FileText, History, Settings, UploadCloud, Video, Volume2 } from "lucide-react";
import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/components/ui";
import { useDisplayLanguage } from "@/lib/display-language";
import { navigationLabels } from "@/lib/navigation-labels";
import { uiText } from "@/lib/ui-translations";

type NavigationLabelKey =
  | "dashboard"
  | "meetings"
  | "recorder"
  | "upload"
  | "transcript"
  | "aiSummary"
  | "history"
  | "voices"
  | "textToSpeech"
  | "billing"
  | "settings";

type GroupLabelKey = "navGroupCapture" | "navGroupReview" | "navGroupVoiceTools" | "navGroupAccount";
type NavItem = { href: string; labelKey: NavigationLabelKey; icon: typeof BarChart3 };
// Dashboard sits on its own with no header; every other item belongs to one
// visible group, rendered with that group's label above it - a comment
// saying "these are grouped" isn't something a user can actually see.
const navGroups: Array<{ labelKey: GroupLabelKey | null; items: NavItem[] }> = [
  { labelKey: null, items: [{ href: "/dashboard", labelKey: "dashboard", icon: BarChart3 }] },
  {
    labelKey: "navGroupCapture",
    items: [
      { href: "/meetings/new", labelKey: "recorder", icon: CalendarPlus },
      { href: "/meetings/call", labelKey: "meetings", icon: Video },
      { href: "/upload", labelKey: "upload", icon: UploadCloud }
    ]
  },
  {
    labelKey: "navGroupReview",
    items: [
      { href: "/meetings", labelKey: "history", icon: History },
      { href: "/transcripts", labelKey: "transcript", icon: FileText },
      { href: "/summaries", labelKey: "aiSummary", icon: Bot }
    ]
  },
  {
    labelKey: "navGroupVoiceTools",
    items: [
      { href: "/voices", labelKey: "voices", icon: AudioLines },
      { href: "/text-to-speech", labelKey: "textToSpeech", icon: Volume2 }
    ]
  },
  {
    labelKey: "navGroupAccount",
    items: [
      { href: "/billing", labelKey: "billing", icon: CreditCard },
      { href: "/settings", labelKey: "settings", icon: Settings }
    ]
  }
];

export function SidebarNav() {
  const pathname = usePathname();
  const [language] = useDisplayLanguage();
  const labels = navigationLabels[language];
  const text = uiText[language];

  function guardActiveCall(event: { preventDefault: () => void }, href: string) {
    if (pathname === href) return;
    const hasActiveCall = sessionStorage.getItem("khmermeet-active-call") === "true";
    if (hasActiveCall) {
      event.preventDefault();
      window.alert(text.activeCallWarning);
    }
  }

  return (
    <nav className="grid grid-cols-2 gap-2 px-4 pb-4 sm:grid-cols-4 lg:block lg:px-5">
      {navGroups.map((group, groupIndex) => (
        <div key={group.labelKey ?? "top"} className="col-span-full">
          {group.labelKey ? (
            <p className={cn(
              "px-3 pb-1 text-[11px] font-bold uppercase tracking-wider text-emerald-200/50 lg:px-4",
              groupIndex > 0 && "mt-3"
            )}>
              {labels[group.labelKey]}
            </p>
          ) : null}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:block lg:space-y-2">
            {group.items.map((item) => {
              const active =
                pathname === item.href ||
                (item.href === "/meetings" &&
                  pathname.startsWith("/meetings/") &&
                  pathname !== "/meetings/new" &&
                  pathname !== "/meetings/call");
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onNavigate={(event) => guardActiveCall(event, item.href)}
                  className={cn(
                    "group relative flex min-h-11 min-w-0 items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold transition lg:gap-3 lg:px-4",
                    active
                      ? "bg-[#0b9b78] text-white shadow-lg shadow-black/10"
                      : "text-emerald-50/80 hover:bg-white/10 hover:text-white"
                  )}
                  aria-current={active ? "page" : undefined}
                >
                  {active ? <span className="absolute left-0 top-2 h-7 w-1 rounded-r-full bg-[#f5cb3f]" /> : null}
                  <item.icon className={cn("h-4 w-4", active ? "text-white" : "text-emerald-100/70 group-hover:text-white")} />
                  <span className="min-w-0 truncate leading-5">{labels[item.labelKey]}</span>
                  <NavigationPending language={language} />
                </Link>
              );
            })}
          </div>
        </div>
      ))}
    </nav>
  );
}

function NavigationPending({ language }: { language: "km" | "en" }) {
  const { pending } = useLinkStatus();
  if (!pending) return null;

  return (
    <span role="status" className="ml-auto shrink-0">
      <span className="sr-only">{language === "km" ? "កំពុងបើកទំព័រ" : "Opening page"}</span>
      <span aria-hidden="true" className="block h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />
    </span>
  );
}
