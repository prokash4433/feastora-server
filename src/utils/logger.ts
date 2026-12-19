type Level = "DEBUG" | "INFO" | "WARN" | "ERROR";

function timestamp(): string {
  return new Date().toISOString();
}

function format(level: Level, message: string): string {
  return `[${timestamp()}] [${level}] ${message}`;
}

/**
 * Minimal zero-dependency logger. Swap for pino/winston later if structured
 * logging becomes a requirement — the call sites will not change.
 */
export const logger = {
  debug(message: string, ...args: unknown[]): void {
    if (process.env.NODE_ENV !== "production") {
      console.debug(format("DEBUG", message), ...args);
    }
  },
  info(message: string, ...args: unknown[]): void {
    console.info(format("INFO", message), ...args);
  },
  warn(message: string, ...args: unknown[]): void {
    console.warn(format("WARN", message), ...args);
  },
  error(message: string, ...args: unknown[]): void {
    console.error(format("ERROR", message), ...args);
  },
};
