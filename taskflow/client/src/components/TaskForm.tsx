import { useState, type FormEvent, type ReactNode } from 'react';
import { api, ApiError, errorMessage, type Priority, type Status, type Task, type TaskInput } from '../lib/api';
import { PRIORITY, STATUS, validateTask } from '../lib/format';
import { Modal } from './ui';

const EMPTY: TaskInput = { title: '', description: '', status: 'pending', priority: 'medium', dueDate: '', assignedTo: '' };

function Field({ name, label, error, children }: { name: string; label: string; error?: string; children: ReactNode }) {
  return (
    <div>
      <label htmlFor={name} className="mb-1 block text-sm font-medium">{label}</label>
      {children}
      {error && <p id={`${name}-error`} className="mt-1 text-xs text-red-700">{error}</p>}
    </div>
  );
}

/** One form for both jobs: pass a task to edit it, or null to create one. */
export function TaskForm({ task, onClose, onSaved }: { task: Task | null; onClose: () => void; onSaved: (message: string) => void }) {
  const [values, setValues] = useState<TaskInput>(() => {
    if (!task) return EMPTY;
    const { title, description, status, priority, dueDate, assignedTo } = task;
    return { title, description, status, priority, dueDate, assignedTo };
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const bind = (name: keyof TaskInput) => ({
    id: name,
    value: values[name],
    className: 'input',
    'aria-invalid': !!errors[name],
    'aria-describedby': errors[name] ? `${name}-error` : undefined,
    onChange: (e: { target: { value: string } }) => {
      setValues((v) => ({ ...v, [name]: e.target.value }));
      setErrors((all) => ({ ...all, [name]: '' }));
    },
  });

  async function submit(e: FormEvent) {
    e.preventDefault();
    setFormError('');
    const found = validateTask(values);
    setErrors(found);
    if (Object.keys(found).length) return;
    setSaving(true);
    try {
      if (task) await api.updateTask(task.id, values);
      else await api.createTask(values);
      onSaved(task ? 'Task updated' : 'Task created');
    } catch (err) {
      if (err instanceof ApiError) setErrors(err.fieldErrors);
      setFormError(errorMessage(err));
      setSaving(false);
    }
  }

  return (
    <Modal title={task ? 'Edit task' : 'New task'} onClose={onClose}>
      <form onSubmit={submit} noValidate className="space-y-4">
        {formError && <p role="alert" className="rounded bg-red-50 p-3 text-sm text-red-800">{formError}</p>}
        <Field name="title" label="Title" error={errors.title}><input {...bind('title')} autoFocus /></Field>
        <Field name="description" label="Description (optional)" error={errors.description}><textarea {...bind('description')} rows={3} /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field name="status" label="Status" error={errors.status}>
            <select {...bind('status')}>
              {(Object.keys(STATUS) as Status[]).map((s) => <option key={s} value={s}>{STATUS[s].label}</option>)}
            </select>
          </Field>
          <Field name="priority" label="Priority" error={errors.priority}>
            <select {...bind('priority')}>
              {(Object.keys(PRIORITY) as Priority[]).map((p) => <option key={p} value={p}>{PRIORITY[p].label}</option>)}
            </select>
          </Field>
          <Field name="dueDate" label="Due date" error={errors.dueDate}><input {...bind('dueDate')} type="date" /></Field>
          <Field name="assignedTo" label="Assigned to" error={errors.assignedTo}><input {...bind('assignedTo')} /></Field>
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" className="btn-plain" onClick={onClose}>Cancel</button>
          <button className="btn-primary" disabled={saving}>{saving ? 'Saving…' : task ? 'Save changes' : 'Create task'}</button>
        </div>
      </form>
    </Modal>
  );
}
