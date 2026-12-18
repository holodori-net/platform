import type { Directive } from 'vue';

/** Whether a picture has finished loading without a picture to show. */
const isBroken = (img: HTMLImageElement) =>
  img.complete && img.naturalWidth === 0 && Boolean(img.getAttribute('src'));

const listeners = new WeakMap<HTMLImageElement, () => void>();

/**
 * `v-img-error="handler"` calls the handler when the picture fails to load
 * (P1LoadingParts 6), so the component can show its fallback: the card's
 * name, the member's initial, the attribute in words. A picture the server
 * sent can fail before the page wakes up, so a failure that already
 * happened counts too.
 */
const imgError: Directive<HTMLImageElement, () => void> = {
  beforeUnmount(img) {
    const listener = listeners.get(img);
    if (listener) img.removeEventListener('error', listener);
  },
  getSSRProps: () => ({}),
  mounted(img, binding) {
    const listener = () => binding.value();
    listeners.set(img, listener);
    img.addEventListener('error', listener);
    if (isBroken(img)) listener();
  },
  updated(img, binding) {
    const old = listeners.get(img);
    if (old) img.removeEventListener('error', old);
    const listener = () => binding.value();
    listeners.set(img, listener);
    img.addEventListener('error', listener);
  },
};

export default defineNuxtPlugin((nuxtApp) => {
  nuxtApp.vueApp.directive('img-error', imgError);
});
