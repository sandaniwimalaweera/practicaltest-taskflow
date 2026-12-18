import type { Priority, Status, TaskInput } from './api';

export const STATUS: Record<Status, { label: string; badge: string; bar: string }> = {
  completed: { label: 'Completed', badge: 'bg-green-100 text-green-800', bar: 'bg-green-600' },
  in_progress: { label: 'In progress', badge: 'bg-blue-100 text-blue-800', bar: 'bg-blue-600' },
  pending: { label: 'Pending', badge: 'bg-amber-100 text-amber-900', bar: 'bg-amber-500' },
};
export const PRIORITY: Record<Priority, { label: string; badge: string }> = {
  high: { label: 'High', badge: 'bg-red-100 text-red-800' },
  medium: { label: 'Medium', badge: 'bg-stone-200 text-stone-700' },
  low: { label: 'Low', badge: 'bg-stone-100 text-stone-600' },
};

/** The user's local date. toISOString() would give the UTC date, which is wrong near midnight. */
export function today(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const format = (d: Date) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
/** "T00:00:00" makes it local midnight, so the day doesn't shift with the time zone. */
export const formatDay = (day: string) => format(new Date(`${day}T00:00:00`));
export const formatTimestamp = (iso: string) => format(new Date(iso));

export function dueNote(dueDate: string, status: Status): 'Overdue' | 'Due today' | null {
  if (status === 'completed') return null;
  if (dueDate < today()) return 'Overdue'; // YYYY-MM-DD strings sort in date order
  return dueDate === today() ? 'Due today' : null;
}

/** Fast feedback only. The API checks the same rules and has the final say. */
export function validateTask(t: TaskInput): Record<string, string> {
  const errors: Record<string, string> = {};
  const title = t.title.trim();
  const assignee = t.assignedTo.trim().replace(/\s+/g, ' ');
  if (!title) errors.title = 'Title is required';
  else if (title.length < 3 || title.length > 120) errors.title = 'Title must be 3–120 characters';
  if (t.description.trim().length > 1000) errors.description = 'Description must be at most 1000 characters';
  if (!t.dueDate) errors.dueDate = 'Due date is required';
  if (!assignee) errors.assignedTo = 'Assigned to is required';
  else if (assignee.length < 2 || assignee.length > 80) errors.assignedTo = 'Assigned to must be 2–80 characters';
  return errors;
}
