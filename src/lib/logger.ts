/**
 * Minimal structured logger.
 *
 * Each log entry is one line of JSON, which is easy to search and is the format
 * log-collection tools expect. It is a thin wrapper around `console`, so it adds
 * no dependency; it can be swapped for a library later without touching callers.
 *
 * Never pass secrets, passwords or full request bodies as context.
 */
type LogLevel = "debug" | "info" | "warn" | "error";
type LogContext = Record<string, unknown>;

function serializeError(error: unknown): LogContext {
  if (error instanceof Error) {
    return { name: error.name, message: error.message, stack: error.stack };
  }
  return { message: String(error) };
}

function write(level: LogLevel, message: string, context?: LogContext): void {
  const entry = {
    level,
    time: new Date().toISOString(),
    message,
    ...context,
  };
  const line = JSON.stringify(entry);

  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}

export const logger = {
  debug: (message: string, context?: LogContext) => write("debug", message, context),
  info: (message: string, context?: LogContext) => write("info", message, context),
  warn: (message: string, context?: LogContext) => write("warn", message, context),
  error: (message: string, error?: unknown, context?: LogContext) =>
    write("error", message, {
      ...context,
      ...(error === undefined ? {} : { error: serializeError(error) }),
    }),
};
