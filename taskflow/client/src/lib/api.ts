export type Status = 'pending' | 'in_progress' | 'completed';
export type Priority = 'low' | 'medium' | 'high';
export type TaskInput = {
  title: string; description: string; status: Status; priority: Priority; dueDate: string; assignedTo: string;
};
export type Task = TaskInput & { id: number; createdAt: string; updatedAt: string };
export type User = { email: string; name: string };
export type Stats = {
  totals: { total: number; completed: number; inProgress: number; pending: number; overdue: number };
  completionRate: number;
  statusDistribution: { status: Status; count: number; percentage: number }[];
  recentTasks: Task[];
  upcomingDeadlines: Task[];
};

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public fieldErrors: Record<string, string> = {},
  ) {
    super(message);
  }
}

// Storage can be blocked (private mode), so a failure just means "not remembered".
const KEY = 'taskflow.token';
export const tokenStore = {
  get: () => { try { return localStorage.getItem(KEY); } catch { return null; } },
  set: (token: string) => { try { localStorage.setItem(KEY, token); } catch { /* ignore */ } },
  clear: () => { try { localStorage.removeItem(KEY); } catch { /* ignore */ } },
};

let onUnauthorized = () => {};
export const setUnauthorizedHandler = (fn: () => void) => { onUnauthorized = fn; };

/** Every API call goes through here: adds the token, unwraps the response, normalises errors. */
async function request<T>(method: string, path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  const token = tokenStore.get();
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method,
      signal,
      headers: {
        ...(body !== undefined && { 'Content-Type': 'application/json' }),
        ...(token && { Authorization: `Bearer ${token}` }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (err) {
    if (signal?.aborted) throw err;
    throw new ApiError(0, "Can't reach the server. Check your connection and try again.");
  }
  const json = await res.json().catch(() => null);
  if (res.ok && json?.success) return json.data;

  if (res.status === 401 && path !== '/auth/login') onUnauthorized();
  const details: { field: string; message: string }[] = json?.error?.details ?? [];
  throw new ApiError(res.status, json?.error?.message ?? 'Something went wrong',
    Object.fromEntries(details.map((d) => [d.field, d.message])));
}

export const api = {
  login: (email: string, password: string) =>
    request<{ token: string; user: User }>('POST', '/auth/login', { email, password }),
  me: () => request<{ user: User }>('GET', '/auth/me'),
  tasks: (query: string, signal?: AbortSignal) => request<Task[]>('GET', `/tasks?${query}`, undefined, signal),
  task: (id: number) => request<Task>('GET', `/tasks/${id}`),
  createTask: (t: TaskInput) => request<Task>('POST', '/tasks', t),
  updateTask: (id: number, t: TaskInput) => request<Task>('PUT', `/tasks/${id}`, t),
  deleteTask: (id: number) => request<{ id: number }>('DELETE', `/tasks/${id}`),
  stats: (today: string, signal?: AbortSignal) =>
    request<Stats>('GET', `/dashboard/stats?days=7&today=${today}`, undefined, signal),
};

export const errorMessage = (err: unknown) => (err instanceof Error ? err.message : 'Something went wrong');
