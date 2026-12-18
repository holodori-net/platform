/** A map that keeps its newest `size` entries (reading one makes it newest). */
export function createLru<K, V>(size: number) {
  const entries = new Map<K, V>();
  return {
    delete(key: K): void {
      entries.delete(key);
    },
    get(key: K): undefined | V {
      const value = entries.get(key);
      if (value === undefined) return undefined;
      entries.delete(key);
      entries.set(key, value);
      return value;
    },
    set(key: K, value: V): void {
      if (size <= 0) return;
      entries.delete(key);
      entries.set(key, value);
      while (entries.size > size) entries.delete(entries.keys().next().value!);
    },
    get size() {
      return entries.size;
    },
  };
}
