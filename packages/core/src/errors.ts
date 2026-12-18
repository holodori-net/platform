export interface ErrorRecord {
  cause?: ErrorRecord;
  message: string;
  name: string;
  stack?: string;
}

/** A JSON-safe copy of an error and its cause chain, for logs and run records. */
export function errorRecord(error: unknown, depth = 0): ErrorRecord {
  if (!(error instanceof Error))
    return { message: String(error), name: 'Error' };
  const record: ErrorRecord = { message: error.message, name: error.name };
  if (error.stack) record.stack = error.stack;
  if (error.cause !== undefined && depth < 5)
    record.cause = errorRecord(error.cause, depth + 1);
  return record;
}
