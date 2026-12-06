import { ValidationError } from "../errors/index.js";

export function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

export function assertNonEmptyString(value: unknown, fieldName: string): string {
  if (!isNonEmptyString(value)) {
    throw new ValidationError(`Expected "${fieldName}" to be a non-empty string.`, {
      field: fieldName,
    });
  }
  return value.trim();
}

export function isValidIsoTimestamp(value: unknown): value is string {
  if (typeof value !== "string" || value.trim().length === 0) {
    return false;
  }
  const timestamp = Date.parse(value);
  return !Number.isNaN(timestamp);
}

export function assertValidIsoTimestamp(value: unknown, fieldName: string): string {
  if (!isValidIsoTimestamp(value)) {
    throw new ValidationError(`Expected "${fieldName}" to be a valid ISO timestamp.`, {
      field: fieldName,
    });
  }
  return value;
}
