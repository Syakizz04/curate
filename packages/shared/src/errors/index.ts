export type CurateErrorCode =
  | "VALIDATION_ERROR"
  | "NOT_FOUND"
  | "STORAGE_ERROR"
  | "ADAPTER_ERROR"
  | "MESSAGING_ERROR"
  | "INTERNAL_ERROR";

export interface CurateErrorOptions {
  code: CurateErrorCode;
  cause?: unknown;
  details?: Record<string, unknown>;
}

export class CurateError extends Error {
  public readonly code: CurateErrorCode;
  public readonly details?: Record<string, unknown>;

  constructor(message: string, options: CurateErrorOptions) {
    super(message, options.cause !== undefined ? { cause: options.cause } : undefined);
    this.name = "CurateError";
    this.code = options.code;
    if (options.details !== undefined) {
      this.details = options.details;
    }
  }
}

export class ValidationError extends CurateError {
  constructor(message: string, details?: Record<string, unknown>) {
    super(message, {
      code: "VALIDATION_ERROR",
      ...(details !== undefined ? { details } : {}),
    });
    this.name = "ValidationError";
  }
}
