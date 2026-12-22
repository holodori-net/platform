export interface Toast {
  failed: boolean;
  id: number;
  text: string;
}

/** A short message at the bottom of the window, one at a time. */
export function useToast() {
  const toast = useState<null | Toast>('toast', () => null);
  function show(text: string, { failed = false } = {}) {
    toast.value = { failed, id: (toast.value?.id ?? 0) + 1, text };
  }
  return { show, toast };
}
