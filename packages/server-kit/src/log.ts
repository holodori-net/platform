import { log, type LogLevel } from '@holodori/core';

const SECRET_KEY =
  /cookie|authorization|token|secret|password|credential|email|player_?id|verification/i;
const REDACTED = '[redacted]';

/** Replaces the value of every field, at any depth, whose name says it is secret or personal. */
export function redact(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redact);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [
      key,
      SECRET_KEY.test(key) ? REDACTED : redact(item),
    ]),
  );
}

/** `log` for services that handle accounts: fields that name personal data or secrets are masked. */
export const serviceLog = (
  level: LogLevel,
  msg: string,
  fields: Record<string, unknown> = {},
) => log(level, msg, redact(fields) as Record<string, unknown>);

/**
 * An error as one line for the log. Drizzle quotes the values of a failed
 * query in its message, and those can be personal: only what the database
 * said is kept.
 */
export function errorText(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  if ('params' in error && 'query' in error)
    return `database: ${error.cause instanceof Error ? error.cause.message : 'the query failed'}`;
  return `${error.name}: ${error.message}`;
}
