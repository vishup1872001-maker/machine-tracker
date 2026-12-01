/** Errors carry an HTTP status so routes and server actions can map them uniformly. */
export class AppError extends Error {
  constructor(public status: number, public code: string, message?: string) {
    super(message ?? code);
    this.name = new.target.name;
  }
}
export class ValidationError extends AppError {
  constructor(code: string, message?: string) { super(400, code, message); }
}
export class NotFoundError extends AppError {
  constructor(code = "not_found") { super(404, code); }
}
export class ConflictError extends AppError {
  constructor(code: string, message?: string) { super(409, code, message); }
}
