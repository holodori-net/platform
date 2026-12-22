/**
 * The current time in milliseconds, kept current while the component is on
 * the page, for texts such as "5 minutes ago" and codes that run out.
 * @param interval - How often it moves, in milliseconds.
 */
export function useClock(interval: number) {
  const now = ref(Date.now());
  let timer: ReturnType<typeof setInterval> | undefined;
  const tick = () => {
    now.value = Date.now();
  };
  onMounted(() => {
    tick();
    timer = setInterval(tick, interval);
    // Timers stand still in a hidden tab.
    document.addEventListener('visibilitychange', tick);
  });
  onBeforeUnmount(() => {
    clearInterval(timer);
    document.removeEventListener('visibilitychange', tick);
  });
  return { now, tick };
}
