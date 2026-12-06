export type LogLevel = "debug" | "info" | "warn" | "error" | "silent";

export type LogContext = Record<string, unknown>;

export interface LogEntry {
  level: Exclude<LogLevel, "silent">;
  scope: string;
  message: string;
  timestamp: string;
  context?: LogContext;
}

export interface Logger {
  debug(message: string, context?: LogContext): void;
  info(message: string, context?: LogContext): void;
  warn(message: string, context?: LogContext): void;
  error(message: string, context?: LogContext): void;
  child(subScope: string): Logger;
}

export type LogSink = (entry: LogEntry) => void;

const LOG_LEVEL_WEIGHT: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
  silent: 50,
};

export interface CreateLoggerOptions {
  scope: string;
  minLevel?: LogLevel;
  sink?: LogSink;
  now?: () => Date;
}

interface ConsoleLike {
  debug?: (...args: unknown[]) => void;
  info?: (...args: unknown[]) => void;
  warn?: (...args: unknown[]) => void;
  error?: (...args: unknown[]) => void;
  log?: (...args: unknown[]) => void;
}

function getRuntimeConsole(): ConsoleLike | undefined {
  return (globalThis as { console?: ConsoleLike }).console;
}

function defaultSink(entry: LogEntry): void {
  const runtimeConsole = getRuntimeConsole();
  if (!runtimeConsole) {
    return;
  }

  const prefix = `[curate:${entry.scope}] ${entry.message}`;
  const writer = runtimeConsole[entry.level] ?? runtimeConsole.log;
  if (!writer) {
    return;
  }

  if (entry.context !== undefined) {
    writer.call(runtimeConsole, prefix, entry.context);
  } else {
    writer.call(runtimeConsole, prefix);
  }
}

export function createLogger(options: CreateLoggerOptions): Logger {
  const minLevel = options.minLevel ?? "info";
  const sink = options.sink ?? defaultSink;
  const now = options.now ?? (() => new Date());

  const emit = (level: Exclude<LogLevel, "silent">, message: string, context?: LogContext) => {
    if (LOG_LEVEL_WEIGHT[level] < LOG_LEVEL_WEIGHT[minLevel]) {
      return;
    }

    const entry: LogEntry = {
      level,
      scope: options.scope,
      message,
      timestamp: now().toISOString(),
      ...(context !== undefined ? { context } : {}),
    };
    sink(entry);
  };

  return {
    debug: (message, context) => emit("debug", message, context),
    info: (message, context) => emit("info", message, context),
    warn: (message, context) => emit("warn", message, context),
    error: (message, context) => emit("error", message, context),
    child: (subScope) =>
      createLogger({
        scope: `${options.scope}:${subScope}`,
        minLevel,
        sink,
        now,
      }),
  };
}

export const noopLogger: Logger = createLogger({
  scope: "noop",
  minLevel: "silent",
  sink: () => {},
});
