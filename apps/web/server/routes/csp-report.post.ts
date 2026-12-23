import { firstTime, reportLine } from '../utils/security-headers';

const seen = new Set<string>();

/**
 * Takes the browsers' reports about the content security policy and logs each
 * kind once per process.
 */
export default defineEventHandler(async (event) => {
  setResponseStatus(event, 204);
  if (Number(getRequestHeader(event, 'content-length') ?? Infinity) > 16_384)
    return null;
  const text = await readRawBody(event).catch(() => undefined);
  try {
    const line = reportLine(JSON.parse(text ?? 'null'));
    if (line && firstTime(line, seen)) console.warn(line);
  } catch {
    // Not JSON: nothing to log.
  }
  return null;
});
