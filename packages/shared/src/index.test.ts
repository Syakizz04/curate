import { describe, expect, it } from "vitest";
import {
  CurateError,
  ValidationError,
  assertNonEmptyString,
  assertValidIsoTimestamp,
  createLogger,
  isNonEmptyString,
  isValidIsoTimestamp,
  noopLogger,
  type LogEntry,
} from "./index.js";

describe("@curate/shared errors", () => {
  it("constructs CurateError with code, details, and cause", () => {
    const rootCause = new Error("disk full");
    const err = new CurateError("Failed to save rules", {
      code: "STORAGE_ERROR",
      cause: rootCause,
      details: { store: "rules" },
    });

    expect(err).toBeInstanceOf(Error);
    expect(err.name).toBe("CurateError");
    expect(err.code).toBe("STORAGE_ERROR");
    expect(err.cause).toBe(rootCause);
    expect(err.details).toEqual({ store: "rules" });
  });

  it("constructs ValidationError with VALIDATION_ERROR code", () => {
    const err = new ValidationError("Invalid field", { field: "value" });
    expect(err).toBeInstanceOf(CurateError);
    expect(err.name).toBe("ValidationError");
    expect(err.code).toBe("VALIDATION_ERROR");
    expect(err.details).toEqual({ field: "value" });
  });
});

describe("@curate/shared logging", () => {
  it("respects minimum log level and supports scoped child loggers", () => {
    const entries: LogEntry[] = [];
    const fixedDate = new Date("2026-01-01T00:00:00.000Z");
    const logger = createLogger({
      scope: "engine",
      minLevel: "warn",
      sink: (entry) => entries.push(entry),
      now: () => fixedDate,
    });

    logger.debug("ignored debug");
    logger.info("ignored info");
    logger.warn("kept warn", { ruleId: "r1" });
    logger.child("matcher").error("kept error");

    expect(entries).toEqual([
      {
        level: "warn",
        scope: "engine",
        message: "kept warn",
        timestamp: "2026-01-01T00:00:00.000Z",
        context: { ruleId: "r1" },
      },
      {
        level: "error",
        scope: "engine:matcher",
        message: "kept error",
        timestamp: "2026-01-01T00:00:00.000Z",
      },
    ]);
  });

  it("provides a silent noopLogger", () => {
    expect(() => noopLogger.error("should not throw")).not.toThrow();
  });
});

describe("@curate/shared validation", () => {
  it("validates non-empty strings", () => {
    expect(isNonEmptyString("hello")).toBe(true);
    expect(isNonEmptyString("   ")).toBe(false);
    expect(isNonEmptyString(42)).toBe(false);
    expect(assertNonEmptyString("  machine learning  ", "keyword")).toBe("machine learning");
    expect(() => assertNonEmptyString("   ", "keyword")).toThrow(ValidationError);
  });

  it("validates ISO timestamps", () => {
    expect(isValidIsoTimestamp("2026-01-01T00:00:00.000Z")).toBe(true);
    expect(isValidIsoTimestamp("not-a-date")).toBe(false);
    expect(isValidIsoTimestamp("")).toBe(false);
    expect(assertValidIsoTimestamp("2026-01-01T00:00:00.000Z", "createdAt")).toBe(
      "2026-01-01T00:00:00.000Z",
    );
    expect(() => assertValidIsoTimestamp("invalid", "createdAt")).toThrow(ValidationError);
  });
});
