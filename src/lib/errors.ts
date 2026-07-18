/**
 * What this file does: Defines domain errors that route handlers can translate into HTTP responses.
 * What calls it: Services, auth utilities, and route handlers.
 * What it calls: Nothing beyond built-in `Error`.
 * One thing a junior engineer would likely get wrong when writing something similar: Throwing plain strings, which makes error mapping and observability much harder.
 */
export class AppError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly details?: unknown
  ) {
    super(message);
  }
}

export class AuthenticationError extends AppError {
  constructor(message = "Authentication required") {
    super(message, 401);
  }
}

export class AuthorizationError extends AppError {
  constructor(message = "You do not have permission to do that") {
    super(message, 403);
  }
}

export class NotFoundError extends AppError {
  constructor(message = "Resource not found") {
    super(message, 404);
  }
}

export class ConflictError extends AppError {
  constructor(message: string, details?: unknown) {
    super(message, 409, details);
  }
}
