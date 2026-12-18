import { useEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import type { Priority, Status } from '../lib/api';
import { dueNote, formatDay, PRIORITY, STATUS } from '../lib/format';

const badge = 'inline-block whitespace-nowrap rounded px-2 py-0.5 text-xs font-medium';
export const StatusBadge = ({ status }: { status: Status }) => (
  <span className={`${badge} ${STATUS[status].badge}`}>{STATUS[status].label}</span>
);
export const PriorityBadge = ({ priority }: { priority: Priority }) => (
  <span className={`${badge} ${PRIORITY[priority].badge}`}>{PRIORITY[priority].label}</span>
);

export function DueDate({ date, status }: { date: string; status: Status }) {
  const note = dueNote(date, status);
  return (
    <span className="whitespace-nowrap">
      {formatDay(date)}
      {note && (
        <span className={`ml-2 text-xs font-medium ${note === 'Overdue' ? 'text-red-700' : 'text-amber-800'}`}>{note}</span>
      )}
    </span>
  );
}

export const Loading = ({ label = 'Loading…' }: { label?: string }) => (
  <p role="status" className="p-10 text-center text-sm text-slate-500">{label}</p>
);

export const ErrorState = ({ message, onRetry }: { message: string; onRetry: () => void }) => (
  <div role="alert" className="p-10 text-center">
    <p className="mb-4 text-sm text-red-700">{message}</p>
    <button className="btn-plain" onClick={onRetry}>Try again</button>
  </div>
);

export const EmptyState = ({ title, text, action }: { title: string; text: string; action?: ReactNode }) => (
  <div className="p-10 text-center">
    <p className="font-medium">{title}</p>
    <p className="mt-1 mb-4 text-sm text-slate-500">{text}</p>
    {action}
  </div>
);

/** The browser's own <dialog> gives us the focus trap, Escape to close and the backdrop. */
export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      className="m-auto w-full max-w-lg rounded-lg bg-white p-6 text-slate-800 shadow-xl backdrop:bg-slate-900/50"
    >
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-lg font-semibold">{title}</h2>
        <button type="button" aria-label="Close" className="rounded p-1 hover:bg-slate-100" onClick={onClose}><X size={18} /></button>
      </div>
      {children}
    </dialog>
  );
}
