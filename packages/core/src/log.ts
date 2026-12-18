export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

/** One JSON object per line on stdout, so K3s and Hangar logs stay machine-readable. */
export function log(
  level: LogLevel,
  msg: string,
  fields: Record<string, unknown> = {},
): void {
  process.stdout.write(
    `${JSON.stringify({ time: new Date().toISOString(), level, msg, ...fields })}\n`,
  );
}
