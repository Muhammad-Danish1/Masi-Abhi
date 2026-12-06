export interface Logger {
  info(event: string, data?: Record<string, unknown>): void;
  warn(event: string, data?: Record<string, unknown>): void;
  error(event: string, data?: Record<string, unknown>): void;
}

/** Structured JSON logs (one line per event) — readable in Vercel and Supabase logs. */
export const consoleLogger: Logger = {
  info: (event, data) => console.info(JSON.stringify({ level: 'info', event, ...data })),
  warn: (event, data) => console.warn(JSON.stringify({ level: 'warn', event, ...data })),
  error: (event, data) => console.error(JSON.stringify({ level: 'error', event, ...data })),
};

/** Collects log lines in memory (tests). */
export function memoryLogger(): Logger & {
  lines: { level: string; event: string; data?: unknown }[];
} {
  const lines: { level: string; event: string; data?: unknown }[] = [];
  return {
    lines,
    info: (event, data) => lines.push({ level: 'info', event, data }),
    warn: (event, data) => lines.push({ level: 'warn', event, data }),
    error: (event, data) => lines.push({ level: 'error', event, data }),
  };
}
