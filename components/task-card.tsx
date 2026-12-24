"use client";

import { CalendarClock, Trash2 } from "lucide-react";
import { ActionButton } from "@/components/action-button";
import { useUiText } from "@/components/localized-text";
import { updateTask, deleteTask } from "@/lib/actions";
import { localizedPriority } from "@/lib/localized-values";

type Task = {
  id: string;
  title: string;
  description: string | null;
  assigneeName: string | null;
  deadline: Date | null;
  priority: string;
  status: string;
  meeting: { title: string };
};

function autoSubmit(event: React.SyntheticEvent<HTMLInputElement | HTMLSelectElement>) {
  event.currentTarget.form?.requestSubmit();
}

export function TaskCard({ task, overdue }: { task: Task; overdue: boolean }) {
  const text = useUiText();
  const formId = `update-mobile-${task.id}`;
  return (
    <div className={`rounded-xl border p-4 ${overdue ? "border-red-200 bg-red-50/50" : "border-slate-200"}`}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-semibold text-ink">{task.title}</p>
          {task.description ? <p className="text-xs text-slate-500">{task.description}</p> : null}
        </div>
        <span className="kh-badge shrink-0 bg-sky/10 text-sky">{localizedPriority(task.priority, text)}</span>
      </div>
      <p className="mt-2 text-xs text-slate-500">{text.meeting}: <span className="text-slate-700">{task.meeting.title}</span></p>
      <form id={formId} action={updateTask} className="mt-3 space-y-2">
        <input type="hidden" name="id" value={task.id} />
        <label className="block">
          <span className="text-xs font-semibold uppercase text-slate-500">{text.assignee}</span>
          <input className="kh-input mt-1" name="assigneeName" defaultValue={task.assigneeName ?? ""} onBlur={autoSubmit} />
        </label>
        <label className="block">
          <span className="text-xs font-semibold uppercase text-slate-500">{text.deadline}</span>
          <div className="mt-1 flex items-center gap-2">
            <CalendarClock className="h-4 w-4 shrink-0 text-slate-400" />
            <input className="kh-input" name="deadline" type="date" defaultValue={task.deadline?.toISOString().slice(0, 10) ?? ""} onChange={autoSubmit} />
          </div>
        </label>
        <label className="block">
          <span className="text-xs font-semibold uppercase text-slate-500">{text.status}</span>
          <select className="kh-input mt-1" name="status" defaultValue={task.status} onChange={autoSubmit}>
            <option value="not_started">{text.notStarted}</option>
            <option value="in_progress">{text.inProgress}</option>
            <option value="completed">{text.completed}</option>
          </select>
        </label>
      </form>
      <div className="mt-3">
        <form action={deleteTask}>
          <input type="hidden" name="id" value={task.id} />
          <ActionButton className="kh-button-secondary w-full justify-center text-red-600" confirmMessage={text.confirmDeleteTask}><Trash2 className="h-4 w-4" /></ActionButton>
        </form>
      </div>
    </div>
  );
}
