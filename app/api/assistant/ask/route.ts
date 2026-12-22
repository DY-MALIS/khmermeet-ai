import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { startOfTodayInCambodia } from "@/lib/meeting-analytics";
import { getServerUiText } from "@/lib/server-ui-text";

export const dynamic = "force-dynamic";

function formatTaskLine(task: { title: string; assigneeName: string | null; deadline: Date | null; meeting: { title: string } }, language: "km" | "en") {
  const deadline = task.deadline ? task.deadline.toISOString().slice(0, 10) : language === "km" ? "គ្មានថ្ងៃកំណត់" : "no deadline";
  return `- ${task.title} (${task.meeting.title}) - ${task.assigneeName ?? (language === "km" ? "មិនទាន់កំណត់អ្នកទទួលខុសត្រូវ" : "unassigned")} - ${deadline}`;
}

export async function POST(request: Request) {
  try {
    const user = await requireUser();
    const { language } = await getServerUiText();
    const t = (km: string, en: string) => language === "km" ? km : en;
    const body = await request.json().catch(() => ({}));
    const question = typeof body?.question === "string" ? body.question.trim().toLowerCase() : "";
    if (!question) return NextResponse.json({ error: "Question is required." }, { status: 400 });

    const today = startOfTodayInCambodia();
    const nextDay = new Date(today.getTime() + 86400000);
    const mentionsMeeting = /meeting|ប្រជុំ/.test(question);
    const mentionsUpcoming = /tomorrow|next|upcoming|schedule|ស្អែក|ស្រ៊ុប/.test(question);

    if (mentionsMeeting && mentionsUpcoming) {
      return NextResponse.json({
        answer:
          t("កម្មវិធីនេះបង្ហាញតែកិច្ចប្រជុំដែលបានថតរួច។ វាមិនទាន់មានកាលវិភាគកិច្ចប្រជុំនាពេលខាងមុខទេ។", "This app shows recorded meetings only; it does not track upcoming meetings yet.")
      });
    }

    if (mentionsMeeting) {
      const meetings = await prisma.meeting.findMany({
        where: { createdById: user.id },
        orderBy: { createdAt: "desc" },
        take: 5
      });
      if (!meetings.length) return NextResponse.json({ answer: t("អ្នកមិនទាន់មានកិច្ចប្រជុំដែលបានថតទេ។", "You have no recorded meetings yet.") });
      const lines = meetings.map((meeting) => `- ${meeting.title} (${meeting.createdAt.toLocaleDateString(language === "km" ? "km-KH" : "en-US", { timeZone: "Asia/Phnom_Penh" })})`).join("\n");
      return NextResponse.json({ answer: `${t("កិច្ចប្រជុំថ្មីៗបំផុត", "Most recent meetings")} (${meetings.length}):\n${lines}` });
    }

    let deadlineFilter: { gte?: Date; lt?: Date } | undefined;
    let rangeLabel = "";
    if (/overdue|ហួសកំណត់/.test(question)) {
      deadlineFilter = { lt: today };
      rangeLabel = t("ហួសកំណត់", "overdue");
    } else if (/today|ថ្ងៃនេះ/.test(question)) {
      deadlineFilter = { gte: today, lt: nextDay };
      rangeLabel = t("កំណត់ថ្ងៃនេះ", "due today");
    } else if (/this week|សប្តាហ៍នេះ|សប្ដាហ៍នេះ/.test(question)) {
      const daysUntilNextMonday = (8 - today.getUTCDay()) % 7 || 7;
      deadlineFilter = { gte: today, lt: new Date(today.getTime() + daysUntilNextMonday * 86400000) };
      rangeLabel = t("កំណត់ក្នុងសប្ដាហ៍នេះ", "due this week");
    }

    const where = { meeting: { createdById: user.id }, status: { not: "completed" }, deadline: deadlineFilter };
    const [tasks, total] = await Promise.all([
      prisma.task.findMany({ where, include: { meeting: true }, orderBy: { deadline: "asc" }, take: 15 }),
      prisma.task.count({ where })
    ]);

    if (!tasks.length) {
      return NextResponse.json({ answer: rangeLabel ? t(`អ្នកមិនមានកិច្ចការ${rangeLabel}ទេ។`, `You have no tasks ${rangeLabel}.`) : t("អ្នកមិនមានកិច្ចការកំពុងរង់ចាំទេ។", "You have no pending tasks.") });
    }

    const label = rangeLabel ? t(`កិច្ចការ${rangeLabel}`, `Tasks ${rangeLabel}`) : t("កិច្ចការកំពុងរង់ចាំ", "Pending tasks");
    return NextResponse.json({ answer: `${label} (${tasks.length}/${total}):\n${tasks.map((task) => formatTaskLine(task, language)).join("\n")}` });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Assistant failed." }, { status: 500 });
  }
}
