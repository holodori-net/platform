import { z } from 'zod';

import { retry, type RetryDeps, type RetryOptions } from './retry.ts';
import {
  emptyPayloadHash,
  type S3Credentials,
  sha256Hex,
  signV4,
  uriEncode,
} from './sigv4.ts';

export interface S3Deps {
  fetch: typeof globalThis.fetch;
  now: () => Date;
}

export interface S3Options {
  credentials: S3Credentials;
  /** Path-style endpoint, such as `https://s3.example.com`. */
  endpoint: string;
  region: string;
}

export interface PutOptions {
  cacheControl?: string;
  /** Such as `gzip`, for a body stored compressed and served as it is. */
  contentEncoding?: string;
  contentType?: string;
}

export interface S3Object {
  body: Uint8Array;
  contentType: string | undefined;
  etag: string | undefined;
}

export interface ListedObject {
  etag: string;
  key: string;
  size: number;
}

export interface S3Client {
  /** Removes the key; a key that does not exist is not an error. */
  delete(bucket: string, key: string): Promise<void>;
  /** Undefined when the key does not exist. */
  get(bucket: string, key: string): Promise<S3Object | undefined>;
  /** Whether the key exists. */
  has(bucket: string, key: string): Promise<boolean>;
  /** Every object under `prefix`, in key order. */
  list(bucket: string, prefix: string): AsyncGenerator<ListedObject>;
  /**
   * Writes the object, replacing any existing one. Garage ignores
   * `If-None-Match`, so callers that must not overwrite check `has` first.
   */
  put(
    bucket: string,
    key: string,
    body: string | Uint8Array,
    options?: PutOptions,
  ): Promise<void>;
}

export class S3Error extends Error {
  readonly code: string | undefined;
  readonly status: number;

  constructor(
    message: string,
    status: number,
    code: string | undefined,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = 'S3Error';
    this.status = status;
    this.code = code;
  }
}

/** S3 settings from the environment (see the `garage-s3` secret and `holodori-config`). */
export const s3EnvSchema = z.object({
  AWS_ACCESS_KEY_ID: z.string().min(1),
  AWS_SECRET_ACCESS_KEY: z.string().min(1),
  S3_ENDPOINT: z.url(),
  S3_REGION: z.string().min(1),
});

export function s3OptionsFromEnv(env: z.infer<typeof s3EnvSchema>): S3Options {
  return {
    credentials: {
      accessKeyId: env.AWS_ACCESS_KEY_ID,
      secretAccessKey: env.AWS_SECRET_ACCESS_KEY,
    },
    endpoint: env.S3_ENDPOINT,
    region: env.S3_REGION,
  };
}

const xmlText = (xml: string, tag: string) =>
  new RegExp(`<${tag}>([^<]*)</${tag}>`).exec(xml)?.[1];

const xmlUnescape = (text: string) =>
  text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');

/** A minimal path-style S3 client for Garage, signed with SigV4. */
export function createS3Client(deps: S3Deps, options: S3Options): S3Client {
  const base = options.endpoint.replace(/\/+$/, '');

  const objectUrl = (bucket: string, key = '') =>
    new URL(
      `${base}/${uriEncode(bucket)}/${key.split('/').map(uriEncode).join('/')}`,
    );

  async function send(
    method: string,
    url: URL,
    body?: string | Uint8Array,
    headers: Record<string, string> = {},
  ): Promise<Response> {
    const signed = signV4({
      credentials: options.credentials,
      headers,
      method,
      now: deps.now(),
      payloadHash: body === undefined ? emptyPayloadHash : sha256Hex(body),
      region: options.region,
      url,
    });
    // fetch sets Host itself and refuses an explicit one.
    const sendHeaders = Object.fromEntries(
      Object.entries(signed).filter(([name]) => name !== 'host'),
    );
    return deps.fetch(url, {
      body:
        body === undefined || typeof body === 'string'
          ? (body ?? null)
          : new Uint8Array(body),
      headers: sendHeaders,
      method,
      signal: AbortSignal.timeout(120_000),
    });
  }

  async function fail(response: Response, what: string): Promise<never> {
    const text = await response.text().catch(() => '');
    const code = xmlText(text, 'Code');
    throw new S3Error(
      `S3 ${what} failed: ${response.status}${code ? ` ${code}` : ''}`,
      response.status,
      code,
    );
  }

  return {
    async delete(bucket, key) {
      const response = await send('DELETE', objectUrl(bucket, key));
      if (!response.ok && response.status !== 404)
        return fail(response, `DELETE ${bucket}/${key}`);
      await response.body?.cancel();
    },

    async get(bucket, key) {
      const response = await send('GET', objectUrl(bucket, key));
      if (response.status === 404) {
        await response.body?.cancel();
        return undefined;
      }
      if (!response.ok) return fail(response, `GET ${bucket}/${key}`);
      return {
        body: new Uint8Array(await response.arrayBuffer()),
        contentType: response.headers.get('content-type') ?? undefined,
        etag: response.headers.get('etag') ?? undefined,
      };
    },

    async has(bucket, key) {
      const response = await send('HEAD', objectUrl(bucket, key));
      if (response.status === 404) return false;
      if (!response.ok) return fail(response, `HEAD ${bucket}/${key}`);
      return true;
    },

    async *list(bucket, prefix) {
      let token: string | undefined;
      do {
        const url = objectUrl(bucket);
        url.searchParams.set('list-type', '2');
        url.searchParams.set('prefix', prefix);
        if (token) url.searchParams.set('continuation-token', token);
        const response = await send('GET', url);
        if (!response.ok) return fail(response, `LIST ${bucket}/${prefix}`);
        const xml = await response.text();
        for (const [, entry = ''] of xml.matchAll(
          /<Contents>([\s\S]*?)<\/Contents>/g,
        )) {
          yield {
            etag: xmlUnescape(xmlText(entry, 'ETag') ?? ''),
            key: xmlUnescape(xmlText(entry, 'Key') ?? ''),
            size: Number(xmlText(entry, 'Size') ?? 0),
          };
        }
        token =
          xmlText(xml, 'IsTruncated') === 'true'
            ? xmlUnescape(xmlText(xml, 'NextContinuationToken') ?? '')
            : undefined;
      } while (token);
    },

    async put(bucket, key, body, putOptions = {}) {
      const headers: Record<string, string> = {};
      if (putOptions.contentType)
        headers['content-type'] = putOptions.contentType;
      if (putOptions.cacheControl)
        headers['cache-control'] = putOptions.cacheControl;
      if (putOptions.contentEncoding)
        headers['content-encoding'] = putOptions.contentEncoding;
      const response = await send('PUT', objectUrl(bucket, key), body, headers);
      if (!response.ok) return fail(response, `PUT ${bucket}/${key}`);
      await response.body?.cancel();
    },
  };
}

/** Whether an S3 failure is worth another try: throttling, server errors, network errors. */
export function isRetryableS3Error(error: unknown): boolean {
  if (error instanceof S3Error)
    return error.status === 429 || error.status >= 500;
  return error instanceof TypeError;
}

/**
 * Wraps a client so every call retries throttling, server and network errors
 * with exponential backoff (the Garage endpoint answers 429 under bursts).
 */
export function withS3Retry(
  deps: RetryDeps,
  client: S3Client,
  options: Pick<RetryOptions, 'attempts' | 'baseDelayMs'> = {
    attempts: 6,
    baseDelayMs: 1000,
  },
): S3Client {
  const again = <T>(fn: () => Promise<T>) =>
    retry(deps, { ...options, retryable: isRetryableS3Error }, fn);
  return {
    delete: (bucket, key) => again(() => client.delete(bucket, key)),
    get: (bucket, key) => again(() => client.get(bucket, key)),
    has: (bucket, key) => again(() => client.has(bucket, key)),
    async *list(bucket, prefix) {
      const objects = await again(async () => {
        const all: ListedObject[] = [];
        for await (const object of client.list(bucket, prefix))
          all.push(object);
        return all;
      });
      yield* objects;
    },
    put: (bucket, key, body, putOptions) =>
      again(() => client.put(bucket, key, body, putOptions)),
  };
}
