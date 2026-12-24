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

// A separate "Save" click per field read as an extra, unexplained step -
// each field now commits itself (on blur for text, on change for date/
// status) the moment it has a value worth keeping.
function autoSubmit(event: React.SyntheticEvent<HTMLInputElement | HTMLSelectElement>) {
  event.currentTarget.form?.requestSubmit();
}

export function TaskRow({ task, overdue }: { task: Task; overdue: boolean }) {
  const text = useUiText();
  const formId = `update-${task.id}`;
  return (
    <tr className={overdue ? "bg-red-50/50" : ""}>
      <td className="px-4 py-3">
        <p className="font-semibold text-ink">{task.title}</p>
        <p className="text-xs text-slate-500">{task.description}</p>
      </td>
      <td className="px-4 py-3 text-slate-600">{task.meeting.title}</td>
      <td className="px-4 py-3">
        <form id={formId} action={updateTask} className="contents">
          <input type="hidden" name="id" value={task.id} />
          <input className="kh-input min-w-40" name="assigneeName" defaultValue={task.assigneeName ?? ""} onBlur={autoSubmit} />
        </form>
      </td>
      <td className="px-4 py-3">
        <div className="flex items-center gap-2">
          <CalendarClock className="h-4 w-4 text-slate-400" />
          <input form={formId} className="kh-input min-w-36" name="deadline" type="date" defaultValue={task.deadline?.toISOString().slice(0, 10) ?? ""} onChange={autoSubmit} />
        </div>
      </td>
      <td className="px-4 py-3"><span className="kh-badge bg-sky/10 text-sky">{localizedPriority(task.priority, text)}</span></td>
      <td className="px-4 py-3">
        <select form={formId} className="kh-input min-w-40" name="status" defaultValue={task.status} onChange={autoSubmit}>
          <option value="not_started">{text.notStarted}</option>
          <option value="in_progress">{text.inProgress}</option>
          <option value="completed">{text.completed}</option>
        </select>
      </td>
      <td className="px-4 py-3">
        <form action={deleteTask}>
          <input type="hidden" name="id" value={task.id} />
          <ActionButton className="kh-button-secondary text-red-600" confirmMessage={text.confirmDeleteTask}><Trash2 className="h-4 w-4" /></ActionButton>
        </form>
      </td>
    </tr>
  );
}
