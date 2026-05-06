import { useState, useEffect } from "react";
import { format, isToday, isPast, parseISO } from "date-fns";
import {
  useListTasks,
  useCreateTask,
  useUpdateTask,
  useDeleteTask,
  useCompleteTask,
  useUncompleteTask,
  useListReminders,
  useCreateReminder,
  useDeleteReminder,
  getListTasksQueryKey,
  getListRemindersQueryKey,
} from "@workspace/api-client-react";
import type { TaskItem, ReminderItem } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import {
  CheckSquare2, Plus, CheckCircle2, Circle, Flag, CalendarDays, Clock, Trash2,
  Edit3, Bell, BellPlus, Loader2, X, Sun, AlertCircle, List, RotateCcw,
  Link2, FileText, Mic, Globe, Sparkles, ChevronRight,
} from "lucide-react";
import { DetailDrawer } from "@/components/DetailDrawer";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { EmptyState } from "@/components/EmptyState";
import { LoadingState } from "@/components/LoadingState";
import { ErrorState } from "@/components/ErrorState";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";

// ─── Priority config ──────────────────────────────────────────────────────────
const PRIORITY_CONFIG: Record<number, { label: string; color: string; bg: string; dot: string }> = {
  0: { label: "None", color: "text-zinc-400", bg: "bg-zinc-50", dot: "bg-zinc-300" },
  1: { label: "Low", color: "text-blue-600", bg: "bg-blue-50", dot: "bg-blue-400" },
  2: { label: "Medium", color: "text-amber-600", bg: "bg-amber-50", dot: "bg-amber-400" },
  3: { label: "High", color: "text-orange-600", bg: "bg-orange-50", dot: "bg-orange-500" },
  4: { label: "Urgent", color: "text-red-600", bg: "bg-red-50", dot: "bg-red-500" },
};

const VIEWS = [
  { id: "today", label: "Today", icon: Sun, accent: "text-amber-600" },
  { id: "upcoming", label: "Upcoming", icon: CalendarDays, accent: "text-blue-600" },
  { id: "overdue", label: "Overdue", icon: AlertCircle, accent: "text-red-600" },
  { id: "completed", label: "Completed", icon: CheckCircle2, accent: "text-green-600" },
  { id: "all", label: "All Tasks", icon: List, accent: "text-zinc-600" },
] as const;

type ViewId = (typeof VIEWS)[number]["id"];

const SOURCE_ICONS: Record<string, React.ReactNode> = {
  manual: <Edit3 className="h-3 w-3" />,
  voice: <Mic className="h-3 w-3" />,
  ai: <Sparkles className="h-3 w-3" />,
  web: <Globe className="h-3 w-3" />,
  email: <FileText className="h-3 w-3" />,
};

// ─── Task form ────────────────────────────────────────────────────────────────
interface TaskFormState {
  title: string;
  description: string;
  notes: string;
  category: string;
  priority: number;
  dueAt: string;
  recurringFreq: string;
}

const DEFAULT_FORM: TaskFormState = {
  title: "",
  description: "",
  notes: "",
  category: "",
  priority: 0,
  dueAt: "",
  recurringFreq: "none",
};

function taskToForm(t: TaskItem): TaskFormState {
  const freq = (t.recurringRule as Record<string, string> | null)?.freq ?? "none";
  return {
    title: t.title,
    description: t.description ?? "",
    notes: t.notes ?? "",
    category: t.category ?? "",
    priority: t.priority,
    dueAt: t.dueAt ? format(parseISO(t.dueAt), "yyyy-MM-dd'T'HH:mm") : "",
    recurringFreq: freq,
  };
}

// ─── Reminder form ────────────────────────────────────────────────────────────
interface ReminderFormState {
  title: string;
  message: string;
  remindAt: string;
}

const DEFAULT_REMINDER_FORM: ReminderFormState = {
  title: "Reminder",
  message: "",
  remindAt: "",
};

// ─── Sub-components ───────────────────────────────────────────────────────────
function PriorityDot({ priority }: { priority: number }) {
  const cfg = PRIORITY_CONFIG[priority] ?? PRIORITY_CONFIG[0];
  if (priority === 0) return null;
  return <span className={cn("inline-block h-2 w-2 rounded-full shrink-0", cfg.dot)} title={cfg.label} />;
}

function PriorityBadge({ priority }: { priority: number }) {
  const cfg = PRIORITY_CONFIG[priority] ?? PRIORITY_CONFIG[0];
  return (
    <span className={cn("inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium", cfg.bg, cfg.color)}>
      <Flag className="h-2.5 w-2.5" />
      {cfg.label}
    </span>
  );
}

function DueLabel({ dueAt, isCompleted }: { dueAt: string | null | undefined; isCompleted: boolean }) {
  if (!dueAt) return null;
  const d = parseISO(dueAt);
  const overdue = !isCompleted && isPast(d) && !isToday(d);
  const today = isToday(d);
  return (
    <span className={cn("inline-flex items-center gap-1 text-[11px]", overdue ? "text-red-600 font-medium" : today ? "text-amber-600" : "text-zinc-400")}>
      <CalendarDays className="h-3 w-3" />
      {format(d, "MMM d")}
      {overdue && " · Overdue"}
    </span>
  );
}

function TaskRow({
  task,
  onToggle,
  onSelect,
  isTogglingId,
}: {
  task: TaskItem;
  onToggle: (t: TaskItem) => void;
  onSelect: (t: TaskItem) => void;
  isTogglingId: string | null;
}) {
  return (
    <div
      className={cn(
        "group flex items-start gap-3 rounded-lg border border-transparent px-3 py-2.5 hover:border-zinc-200 hover:bg-zinc-50 transition-colors cursor-pointer",
        task.isCompleted && "opacity-60",
      )}
      onClick={() => onSelect(task)}
    >
      <button
        className="mt-0.5 shrink-0 transition-colors"
        onClick={(e) => { e.stopPropagation(); onToggle(task); }}
        disabled={isTogglingId === task.id}
        title={task.isCompleted ? "Mark incomplete" : "Mark complete"}
      >
        {isTogglingId === task.id ? (
          <Loader2 className="h-4 w-4 animate-spin text-zinc-400" />
        ) : task.isCompleted ? (
          <CheckCircle2 className="h-4 w-4 text-green-500" />
        ) : (
          <Circle className="h-4 w-4 text-zinc-300 group-hover:text-zinc-400" />
        )}
      </button>

      <div className="min-w-0 flex-1">
        <div className="flex items-start gap-2 flex-wrap">
          <PriorityDot priority={task.priority} />
          <span className={cn("text-sm font-medium text-zinc-800 truncate", task.isCompleted && "line-through text-zinc-400")}>
            {task.title}
          </span>
        </div>
        {task.description && (
          <p className="mt-0.5 text-xs text-zinc-400 line-clamp-1">{task.description}</p>
        )}
        <div className="mt-1 flex flex-wrap items-center gap-2">
          <DueLabel dueAt={task.dueAt} isCompleted={task.isCompleted} />
          {task.category && (
            <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] text-zinc-500">{task.category}</span>
          )}
          {task.recurringRule && (
            <span className="inline-flex items-center gap-0.5 text-[10px] text-violet-500">
              <RotateCcw className="h-2.5 w-2.5" />
              Recurring
            </span>
          )}
        </div>
      </div>

      <ChevronRight className="mt-1 h-3.5 w-3.5 shrink-0 text-zinc-300 opacity-0 group-hover:opacity-100 transition-opacity" />
    </div>
  );
}

// ─── Task form dialog ─────────────────────────────────────────────────────────
function TaskFormDialog({
  open,
  editingTask,
  onClose,
  onSaved,
}: {
  open: boolean;
  editingTask: TaskItem | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [form, setForm] = useState<TaskFormState>(DEFAULT_FORM);

  useEffect(() => {
    setForm(editingTask ? taskToForm(editingTask) : DEFAULT_FORM);
  }, [editingTask, open]);

  const createTask = useCreateTask({
    mutation: {
      onSuccess() {
        qc.invalidateQueries({ queryKey: getListTasksQueryKey() });
        toast({ title: "Task created" });
        onSaved();
      },
      onError() {
        toast({ title: "Failed to create task", variant: "destructive" });
      },
    },
  });

  const updateTask = useUpdateTask({
    mutation: {
      onSuccess() {
        qc.invalidateQueries({ queryKey: getListTasksQueryKey() });
        toast({ title: "Task updated" });
        onSaved();
      },
      onError() {
        toast({ title: "Failed to update task", variant: "destructive" });
      },
    },
  });

  function handleSave() {
    if (!form.title.trim()) return;
    const recurringRule =
      form.recurringFreq !== "none" ? { freq: form.recurringFreq, interval: 1 } : null;
    const dueAt = form.dueAt ? new Date(form.dueAt).toISOString() : null;

    if (editingTask) {
      updateTask.mutate({
        id: editingTask.id,
        data: {
          title: form.title.trim(),
          description: form.description || null,
          notes: form.notes || null,
          category: form.category || null,
          priority: form.priority,
          dueAt: dueAt ?? undefined,
          recurringRule: recurringRule ?? undefined,
        },
      });
    } else {
      createTask.mutate({
        data: {
          title: form.title.trim(),
          description: form.description || undefined,
          notes: form.notes || undefined,
          category: form.category || undefined,
          priority: form.priority,
          dueAt: dueAt ?? undefined,
          recurringRule: recurringRule ?? undefined,
        },
      });
    }
  }

  const isSaving = createTask.isPending || updateTask.isPending;

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{editingTask ? "Edit task" : "New task"}</DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div className="space-y-1.5">
            <Label htmlFor="task-title">Title *</Label>
            <input
              id="task-title"
              className="w-full rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              placeholder="What needs to be done?"
              value={form.title}
              onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
              autoFocus
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="task-priority">Priority</Label>
              <select
                id="task-priority"
                className="w-full rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                value={form.priority}
                onChange={(e) => setForm((f) => ({ ...f, priority: Number(e.target.value) }))}
              >
                {Object.entries(PRIORITY_CONFIG).map(([k, v]) => (
                  <option key={k} value={k}>{v.label}</option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="task-category">Category</Label>
              <input
                id="task-category"
                className="w-full rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                placeholder="e.g. Work, Personal"
                value={form.category}
                onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="task-due">Due date</Label>
              <input
                id="task-due"
                type="datetime-local"
                className="w-full rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                value={form.dueAt}
                onChange={(e) => setForm((f) => ({ ...f, dueAt: e.target.value }))}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="task-recurring">Recurring</Label>
              <select
                id="task-recurring"
                className="w-full rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                value={form.recurringFreq}
                onChange={(e) => setForm((f) => ({ ...f, recurringFreq: e.target.value }))}
              >
                <option value="none">None</option>
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option>
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="task-desc">Description</Label>
            <textarea
              id="task-desc"
              className="w-full rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-none"
              rows={3}
              placeholder="Additional details…"
              value={form.description}
              onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="task-notes">Internal notes</Label>
            <textarea
              id="task-notes"
              className="w-full rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-none"
              rows={2}
              placeholder="Private notes about this task…"
              value={form.notes}
              onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
            />
          </div>
        </div>

        <DialogFooter>
          <button
            className="rounded-md px-4 py-2 text-sm text-zinc-600 hover:bg-zinc-100 transition-colors"
            onClick={onClose}
            disabled={isSaving}
          >
            Cancel
          </button>
          <button
            className="rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 transition-colors disabled:opacity-50"
            onClick={handleSave}
            disabled={isSaving || !form.title.trim()}
          >
            {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : editingTask ? "Save changes" : "Create task"}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ─── Add Reminder form ────────────────────────────────────────────────────────
function AddReminderRow({
  taskId,
  onAdded,
}: {
  taskId: string;
  onAdded: () => void;
}) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<ReminderFormState>(DEFAULT_REMINDER_FORM);

  const createReminder = useCreateReminder({
    mutation: {
      onSuccess() {
        qc.invalidateQueries({ queryKey: getListRemindersQueryKey({ taskId }) });
        toast({ title: "Reminder set" });
        setOpen(false);
        setForm(DEFAULT_REMINDER_FORM);
        onAdded();
      },
      onError() {
        toast({ title: "Failed to set reminder", variant: "destructive" });
      },
    },
  });

  if (!open) {
    return (
      <button
        className="flex items-center gap-1.5 rounded-md px-2 py-1.5 text-xs text-zinc-400 hover:bg-zinc-100 hover:text-zinc-600 transition-colors"
        onClick={() => setOpen(true)}
      >
        <BellPlus className="h-3.5 w-3.5" />
        Add reminder
      </button>
    );
  }

  return (
    <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-3 space-y-2">
      <div className="flex items-center gap-2">
        <input
          className="flex-1 rounded border border-zinc-200 bg-white px-2 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-indigo-500"
          placeholder="Reminder title"
          value={form.title}
          onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
        />
        <button onClick={() => setOpen(false)} className="text-zinc-400 hover:text-zinc-600">
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
      <input
        type="datetime-local"
        className="w-full rounded border border-zinc-200 bg-white px-2 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-indigo-500"
        value={form.remindAt}
        onChange={(e) => setForm((f) => ({ ...f, remindAt: e.target.value }))}
      />
      <div className="flex justify-end gap-2">
        <button
          className="rounded bg-indigo-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
          disabled={!form.title || !form.remindAt || createReminder.isPending}
          onClick={() =>
            createReminder.mutate({
              data: {
                taskId,
                title: form.title,
                message: form.message || undefined,
                remindAt: new Date(form.remindAt).toISOString(),
              },
            })
          }
        >
          {createReminder.isPending ? <Loader2 className="h-3 w-3 animate-spin" /> : "Save"}
        </button>
      </div>
    </div>
  );
}

// ─── Task detail drawer ───────────────────────────────────────────────────────
function TaskDetailDrawer({
  task,
  onClose,
  onEdit,
  onDelete,
  onToggle,
}: {
  task: TaskItem | null;
  onClose: () => void;
  onEdit: (t: TaskItem) => void;
  onDelete: (t: TaskItem) => void;
  onToggle: (t: TaskItem) => void;
}) {
  const { data: remData } = useListReminders(
    task ? { taskId: task.id } : undefined,
  );
  const qc = useQueryClient();
  const { toast } = useToast();

  const deleteReminder = useDeleteReminder({
    mutation: {
      onSuccess() {
        qc.invalidateQueries({ queryKey: getListRemindersQueryKey({ taskId: task?.id }) });
        toast({ title: "Reminder removed" });
      },
    },
  });

  if (!task) return null;
  const pri = PRIORITY_CONFIG[task.priority] ?? PRIORITY_CONFIG[0];
  const reminders = remData?.reminders ?? [];

  return (
    <DetailDrawer
      open={!!task}
      onClose={onClose}
      title={task.title}
      subtitle={task.isCompleted ? "Completed" : "Active task"}
    >
      <div className="flex flex-col gap-0">
        {/* Action bar */}
        <div className="flex items-center gap-2 border-b border-zinc-100 px-5 py-3">
          <button
            className={cn(
              "flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
              task.isCompleted
                ? "bg-zinc-100 text-zinc-600 hover:bg-zinc-200"
                : "bg-green-100 text-green-700 hover:bg-green-200",
            )}
            onClick={() => onToggle(task)}
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            {task.isCompleted ? "Mark incomplete" : "Mark complete"}
          </button>
          <button
            className="flex items-center gap-1.5 rounded-md bg-zinc-100 px-3 py-1.5 text-xs font-medium text-zinc-600 hover:bg-zinc-200 transition-colors"
            onClick={() => onEdit(task)}
          >
            <Edit3 className="h-3.5 w-3.5" />
            Edit
          </button>
          <button
            className="flex items-center gap-1.5 rounded-md bg-red-50 px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-100 transition-colors ml-auto"
            onClick={() => onDelete(task)}
          >
            <Trash2 className="h-3.5 w-3.5" />
            Delete
          </button>
        </div>

        {/* Meta */}
        <div className="flex flex-wrap gap-2 px-5 py-3 border-b border-zinc-100">
          <PriorityBadge priority={task.priority} />
          {task.category && (
            <span className="inline-flex items-center rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] text-zinc-600">
              {task.category}
            </span>
          )}
          {task.recurringRule && (
            <span className="inline-flex items-center gap-0.5 rounded bg-violet-50 px-1.5 py-0.5 text-[10px] text-violet-600">
              <RotateCcw className="h-2.5 w-2.5" />
              {(task.recurringRule as Record<string, string>)?.freq ?? "Recurring"}
            </span>
          )}
          <span className="inline-flex items-center gap-0.5 rounded bg-zinc-50 px-1.5 py-0.5 text-[10px] text-zinc-500">
            {SOURCE_ICONS[task.source] ?? <Globe className="h-2.5 w-2.5" />}
            {task.source}
          </span>
        </div>

        {/* Due date */}
        {task.dueAt && (
          <div className="flex items-center gap-2 px-5 py-3 border-b border-zinc-100">
            <CalendarDays className="h-4 w-4 text-zinc-400 shrink-0" />
            <div>
              <p className="text-[10px] text-zinc-400 uppercase tracking-wide">Due</p>
              <p className="text-sm text-zinc-700">{format(parseISO(task.dueAt), "EEEE, MMM d yyyy 'at' h:mm a")}</p>
            </div>
          </div>
        )}

        {/* Description */}
        {task.description && (
          <div className="px-5 py-3 border-b border-zinc-100">
            <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">Description</p>
            <p className="text-sm text-zinc-700 whitespace-pre-wrap">{task.description}</p>
          </div>
        )}

        {/* Internal notes */}
        {task.notes && (
          <div className="px-5 py-3 border-b border-zinc-100">
            <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">Internal notes</p>
            <p className="text-sm text-zinc-600 whitespace-pre-wrap italic">{task.notes}</p>
          </div>
        )}

        {/* Linked object */}
        {task.linkedObjectType && (
          <div className="px-5 py-3 border-b border-zinc-100">
            <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">Linked to</p>
            <div className="flex items-center gap-1.5 text-sm text-indigo-600">
              <Link2 className="h-3.5 w-3.5" />
              <span>{task.linkedObjectType}</span>
              {task.linkedObjectId && (
                <span className="text-xs text-zinc-400">{task.linkedObjectId.slice(0, 8)}…</span>
              )}
            </div>
          </div>
        )}

        {/* Reminders */}
        <div className="px-5 py-3 border-b border-zinc-100">
          <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">Reminders</p>
          {reminders.length === 0 ? (
            <p className="text-xs text-zinc-400 mb-2">No reminders set</p>
          ) : (
            <ul className="space-y-1.5 mb-2">
              {reminders.map((rem) => (
                <li key={rem.id} className="flex items-center gap-2 rounded-md bg-zinc-50 px-3 py-2">
                  <Bell className="h-3.5 w-3.5 text-amber-500 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium text-zinc-700 truncate">{rem.title}</p>
                    <p className="text-[10px] text-zinc-400">{format(parseISO(rem.remindAt), "MMM d 'at' h:mm a")}</p>
                  </div>
                  <button
                    className="text-zinc-300 hover:text-red-500 transition-colors"
                    onClick={() => deleteReminder.mutate({ id: rem.id })}
                    title="Remove reminder"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <AddReminderRow taskId={task.id} onAdded={() => {}} />
        </div>

        {/* History */}
        <div className="px-5 py-3 space-y-1">
          <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">History</p>
          <p className="text-xs text-zinc-400">Created {format(parseISO(task.createdAt), "MMM d, yyyy 'at' h:mm a")}</p>
          <p className="text-xs text-zinc-400">Updated {format(parseISO(task.updatedAt), "MMM d, yyyy 'at' h:mm a")}</p>
          {task.completedAt && (
            <p className="text-xs text-green-600">Completed {format(parseISO(task.completedAt), "MMM d, yyyy 'at' h:mm a")}</p>
          )}
        </div>
      </div>
    </DetailDrawer>
  );
}

// ─── Main page ────────────────────────────────────────────────────────────────
export default function TasksPage() {
  const { toast } = useToast();
  const qc = useQueryClient();

  const [activeView, setActiveView] = useState<ViewId>("today");
  const [formOpen, setFormOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<TaskItem | null>(null);
  const [selectedTask, setSelectedTask] = useState<TaskItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<TaskItem | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const { data, isLoading, isError } = useListTasks({ view: activeView });
  const tasks = data?.tasks ?? [];

  const completeTask = useCompleteTask({
    mutation: {
      onSuccess() { qc.invalidateQueries({ queryKey: getListTasksQueryKey() }); },
    },
  });
  const uncompleteTask = useUncompleteTask({
    mutation: {
      onSuccess() { qc.invalidateQueries({ queryKey: getListTasksQueryKey() }); },
    },
  });
  const deleteTask = useDeleteTask({
    mutation: {
      onSuccess() {
        qc.invalidateQueries({ queryKey: getListTasksQueryKey() });
        toast({ title: "Task deleted" });
        setDeleteTarget(null);
        if (selectedTask?.id === deleteTarget?.id) setSelectedTask(null);
      },
      onError() {
        toast({ title: "Failed to delete task", variant: "destructive" });
      },
    },
  });

  async function handleToggle(task: TaskItem) {
    setTogglingId(task.id);
    try {
      if (task.isCompleted) {
        await uncompleteTask.mutateAsync({ id: task.id });
        toast({ title: "Marked incomplete" });
      } else {
        await completeTask.mutateAsync({ id: task.id });
        toast({ title: "Task completed! ✓" });
      }
      if (selectedTask?.id === task.id) {
        setSelectedTask((prev) => prev ? { ...prev, isCompleted: !prev.isCompleted } : null);
      }
    } finally {
      setTogglingId(null);
    }
  }

  const viewCfg = VIEWS.find((v) => v.id === activeView);

  return (
    <div className="flex h-full flex-col">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-zinc-200 bg-white px-6 py-4">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-50">
            <CheckSquare2 className="h-5 w-5 text-amber-500" />
          </div>
          <div>
            <h1 className="text-base font-semibold text-zinc-900">Tasks</h1>
            <p className="text-xs text-zinc-500">
              {tasks.length} {tasks.length === 1 ? "task" : "tasks"} · {viewCfg?.label}
            </p>
          </div>
        </div>
        <button
          className="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 transition-colors"
          onClick={() => { setEditingTask(null); setFormOpen(true); }}
        >
          <Plus className="h-3.5 w-3.5" />
          New task
        </button>
      </div>

      {/* Body */}
      <div className="flex flex-1 overflow-hidden">
        {/* Sidebar */}
        <aside className="hidden w-44 shrink-0 border-r border-zinc-100 bg-white p-3 md:block">
          <p className="mb-1 px-3 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">Views</p>
          {VIEWS.map((v) => {
            const Icon = v.icon;
            return (
              <button
                key={v.id}
                className={cn(
                  "flex w-full items-center gap-2 rounded-md px-3 py-2 text-sm transition-colors",
                  activeView === v.id
                    ? "bg-zinc-100 font-medium text-zinc-900"
                    : "text-zinc-600 hover:bg-zinc-50",
                )}
                onClick={() => setActiveView(v.id)}
              >
                <Icon className={cn("h-3.5 w-3.5", activeView === v.id ? v.accent : "text-zinc-400")} />
                {v.label}
              </button>
            );
          })}
        </aside>

        {/* Task list */}
        <main className="flex-1 overflow-y-auto">
          {isLoading && <LoadingState label="Loading tasks…" />}
          {isError && <ErrorState message="Failed to load tasks." />}
          {!isLoading && !isError && tasks.length === 0 && (
            <EmptyState
              icon={<CheckSquare2 className="h-8 w-8 text-zinc-300" />}
              title={activeView === "completed" ? "No completed tasks" : "No tasks here"}
              description={
                activeView === "today"
                  ? "You're all caught up for today."
                  : activeView === "overdue"
                  ? "No overdue tasks — great work!"
                  : "Create a task to get started."
              }
              action={
                activeView !== "completed" ? (
                  <button
                    className="rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 transition-colors"
                    onClick={() => { setEditingTask(null); setFormOpen(true); }}
                  >
                    New task
                  </button>
                ) : undefined
              }
            />
          )}
          {!isLoading && !isError && tasks.length > 0 && (
            <div className="p-4 space-y-1">
              {tasks.map((task) => (
                <TaskRow
                  key={task.id}
                  task={task}
                  onToggle={handleToggle}
                  onSelect={setSelectedTask}
                  isTogglingId={togglingId}
                />
              ))}
            </div>
          )}
        </main>
      </div>

      {/* Task form dialog */}
      <TaskFormDialog
        open={formOpen}
        editingTask={editingTask}
        onClose={() => { setFormOpen(false); setEditingTask(null); }}
        onSaved={() => { setFormOpen(false); setEditingTask(null); }}
      />

      {/* Detail drawer */}
      <TaskDetailDrawer
        task={selectedTask}
        onClose={() => setSelectedTask(null)}
        onEdit={(t) => { setEditingTask(t); setFormOpen(true); setSelectedTask(null); }}
        onDelete={(t) => setDeleteTarget(t)}
        onToggle={handleToggle}
      />

      {/* Delete confirm */}
      <ConfirmDialog
        open={!!deleteTarget}
        onOpenChange={(o) => { if (!o) setDeleteTarget(null); }}
        title="Delete task"
        description={`"${deleteTarget?.title}" will be permanently deleted.`}
        confirmLabel="Delete"
        destructive
        onConfirm={() => {
          if (deleteTarget) deleteTask.mutate({ id: deleteTarget.id });
        }}
      />
    </div>
  );
}
