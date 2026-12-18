/** An in-memory, path-style S3 endpoint served through a fake `fetch`. */
export interface FakeObject {
  body: Uint8Array;
  headers: Record<string, string>;
}

export function fakeS3(options: { pageSize?: number } = {}) {
  const objects = new Map<string, FakeObject>();
  const requests: { headers: Headers; method: string; url: URL }[] = [];
  const failures: { method: string; status: number }[] = [];

  const fetch = async (
    input: string | URL | Request,
    init: RequestInit = {},
  ): Promise<Response> => {
    const url = new URL(String(input));
    const method = init.method ?? 'GET';
    const headers = new Headers(init.headers);
    requests.push({ headers, method, url });
    const failure = failures.findIndex((f) => f.method === method);
    if (failure !== -1) {
      const status = failures.splice(failure, 1)[0]!.status;
      return new Response('<Error><Code>InternalError</Code></Error>', {
        status,
      });
    }
    const [, bucket = '', ...rest] = url.pathname.split('/');
    const key = rest.map(decodeURIComponent).join('/');
    const id = `${decodeURIComponent(bucket)}/${key}`;
    if (method === 'PUT') {
      const body = new Uint8Array(
        typeof init.body === 'string'
          ? new TextEncoder().encode(init.body)
          : (init.body as Uint8Array),
      );
      const stored: Record<string, string> = {};
      for (const name of ['content-type', 'cache-control', 'content-encoding'])
        if (headers.has(name)) stored[name] = headers.get(name)!;
      objects.set(id, { body, headers: stored });
      return new Response(null, { status: 200 });
    }
    if (method === 'DELETE') {
      objects.delete(id);
      return new Response(null, { status: 204 });
    }
    if (method === 'GET' && url.searchParams.get('list-type') === '2') {
      const prefix = `${decodeURIComponent(bucket)}/${url.searchParams.get('prefix') ?? ''}`;
      const keys = [...objects.keys()]
        .filter((k) => k.startsWith(prefix))
        .sort();
      const start = Number(url.searchParams.get('continuation-token') ?? 0);
      const size = options.pageSize ?? 1000;
      const page = keys.slice(start, start + size);
      const truncated = start + size < keys.length;
      const contents = page
        .map((k) => {
          const object = objects.get(k)!;
          const name = k.slice(decodeURIComponent(bucket).length + 1);
          return `<Contents><Key>${name.replace(/&/g, '&amp;')}</Key><Size>${object.body.byteLength}</Size><ETag>&quot;e&quot;</ETag></Contents>`;
        })
        .join('');
      return new Response(
        `<ListBucketResult>${contents}<IsTruncated>${truncated}</IsTruncated>${truncated ? `<NextContinuationToken>${start + size}</NextContinuationToken>` : ''}</ListBucketResult>`,
      );
    }
    const object = objects.get(id);
    if (!object) return new Response(null, { status: 404 });
    if (method === 'HEAD') return new Response(null, { status: 200 });
    return new Response(object.body.slice(), {
      headers: { ...object.headers, etag: '"e"' },
    });
  };

  return {
    /** Makes the next request with `method` answer `status`. */
    failNext(method: string, status: number) {
      failures.push({ method, status });
    },
    fetch: fetch as typeof globalThis.fetch,
    objects,
    requests,
  };
}
