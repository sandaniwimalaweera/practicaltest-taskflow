export type FieldError = { field: string; message: string };

/** Any error we want the client to see. Everything else becomes a generic 500. */
export class ApiError extends Error {
  status: number;
  code: string;
  details?: FieldError[];

  constructor(status: number, code: string, message: string, details?: FieldError[]) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}
