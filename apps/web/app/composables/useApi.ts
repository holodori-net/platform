/** The API base URL: in-cluster during SSR, the public domain in the browser. */
export function apiBase() {
  const config = useRuntimeConfig();
  return import.meta.server ? config.apiInternal : config.public.apiBase;
}

/**
 * Fetches an API path during SSR and in the browser; the (transformed)
 * response is part of the page payload, so hydration does not fetch it again.
 * `transform` keeps the payload to what the page uses. Lazy: a page opened
 * in the browser draws at once and shows its loading state (`useLoading`)
 * while it waits; the server still renders the page with the data.
 */
export function useApi<T, R = T>(
  key: MaybeRefOrGetter<string>,
  path: MaybeRefOrGetter<string>,
  query: MaybeRefOrGetter<Record<string, string | undefined>> = {},
  transform?: (value: T) => R,
) {
  const baseURL = apiBase();
  return useAsyncData<R>(
    () => toValue(key),
    async () => {
      const value = await $fetch<T>(toValue(path), {
        baseURL,
        query: toValue(query),
        retry: 1,
      });
      return transform ? transform(value) : (value as unknown as R);
    },
    { lazy: true, watch: [() => toValue(query), () => toValue(path)] },
  );
}
