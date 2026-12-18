import { z } from 'zod';
import { isRealDate, todayLocal } from './dates.ts';
import { ApiError } from './errors.ts';

const choice = <const T extends readonly [string, ...string[]]>(label: string, values: T) =>
  z.enum(values, { error: `${label} must be one of: ${values.join(', ')}` });

const status = choice('Status', ['pending', 'in_progress', 'completed']);
const priority = choice('Priority', ['low', 'medium', 'high']);

/** Required text. A missing or blank value gives one clear "is required" message. */
const text = (label: string, min: number, max: number) =>
  z.string({ error: (i) => (i.input == null ? `${label} is required` : `${label} must be text`) })
    .transform((s) => s.trim())
    .superRefine((s, ctx) => {
      if (!s) ctx.addIssue({ code: 'custom', message: `${label} is required` });
      else if (s.length < min || s.length > max)
        ctx.addIssue({ code: 'custom', message: `${label} must be ${min}–${max} characters` });
    });

const realDate = (label: string) =>
  z.string({ error: `${label} is required` })
    .refine(isRealDate, { error: `${label} must be a valid date (YYYY-MM-DD)` });

const base = {
  title: text('Title', 3, 120),
  description: z.string({ error: 'Description must be text' }).trim()
    .max(1000, { error: 'Description must be at most 1000 characters' }).default(''),
  dueDate: realDate('Due date'),
  assignedTo: z.preprocess(
    (v) => (typeof v === 'string' ? v.replace(/\s+/g, ' ') : v),
    text('Assigned to', 2, 80),
  ),
};

/** POST: status and priority are optional. */
export const createTaskSchema = z.object(
  { ...base, status: status.default('pending'), priority: priority.default('medium') },
  { error: 'Request body must be a JSON object' },
);
/** PUT is a full replacement, so status and priority are required. */
export const updateTaskSchema = z.object(
  { ...base, status, priority },
  { error: 'Request body must be a JSON object' },
);
export type TaskInput = z.infer<typeof updateTaskSchema>;

// The filters send "" for "no filter", so treat it as missing.
const blankAsMissing = <T extends z.ZodType>(schema: T) =>
  z.preprocess((v) => (v === '' ? undefined : v), schema);

export const taskQuerySchema = z.object({
  search: z.string({ error: 'Search must be a single value' }).trim().max(120).optional(),
  status: blankAsMissing(status.optional()),
  priority: blankAsMissing(priority.optional()),
  sortBy: blankAsMissing(choice('sortBy', ['dueDate', 'createdAt']).default('dueDate')),
  order: blankAsMissing(choice('order', ['asc', 'desc']).default('asc')),
});
export type TaskQuery = z.infer<typeof taskQuerySchema>;

const daysError = { error: 'days must be a whole number from 1 to 90' };
export const statsQuerySchema = z.object({
  days: z.coerce.number(daysError).int(daysError).min(1, daysError).max(90, daysError).default(7),
  today: realDate('today').default(() => todayLocal()),
});

export const loginSchema = z.object({
  email: z.string({ error: 'Email is required' }).trim().min(1, { error: 'Email is required' }),
  password: z.string({ error: 'Password is required' }).min(1, { error: 'Password is required' }),
}, { error: 'Request body must be a JSON object' });

/** Returns clean values, or throws a 400 that lists every invalid field. */
export function parse<T extends z.ZodType>(schema: T, input: unknown): z.infer<T> {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  const details = result.error.issues.map((i) => ({
    field: i.path.join('.') || 'body',
    message: i.message,
  }));
  throw new ApiError(400, 'VALIDATION_ERROR', 'Some fields are invalid', details);
}

export function parseId(raw: unknown): number {
  const id = Number(raw);
  if (!/^\d+$/.test(String(raw)) || id < 1 || !Number.isSafeInteger(id)) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Some fields are invalid',
      [{ field: 'id', message: 'Task id must be a positive whole number' }]);
  }
  return id;
}
