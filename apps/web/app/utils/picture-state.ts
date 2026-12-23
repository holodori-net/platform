/**
 * Marks when a picture has come (`data-loaded`), failed (`data-failed`) or is
 * waited for in view (`data-waiting`), which is what the loading hints of
 * `.pic` and `.pic-group` go by (site.css). It runs in the head, before the
 * app, so a picture is marked while the page's own scripts still start.
 *
 * A picture out of the cache never shows a hint, also when scripts keep the
 * page busy: the CSS animation `pic-wait` says 0.15s after a picture appears
 * that it is there to be looked at, and what the browser had lined up by then,
 * its arrival included, goes first.
 *
 * It is put into the page as text, so it may use nothing from outside.
 */
export function watchPictures() {
  document.documentElement.dataset.pictures = '';
  const large = 1_000_000;
  /** The part that shows the hint: the group of the picture, or itself. */
  const hinted = (img: HTMLImageElement) =>
    img.closest<HTMLElement>('.pic-group') ?? img;
  const parts = (target: HTMLElement) =>
    target instanceof HTMLImageElement
      ? [target]
      : [...target.querySelectorAll<HTMLImageElement>(':scope > img')];
  const isWaiting = (target: HTMLElement) =>
    parts(target).some((img) => !('loaded' in img.dataset)) &&
    !parts(target).some((img) => 'failed' in img.dataset);
  const mark = (img: HTMLImageElement, state: 'failed' | 'loaded') => {
    delete img.dataset[state === 'failed' ? 'loaded' : 'failed'];
    img.dataset[state] = '';
    const target = hinted(img);
    if (!isWaiting(target)) delete target.dataset.waiting;
  };
  document.addEventListener(
    'load',
    ({ target: img }) => {
      if (!(img instanceof HTMLImageElement)) return;
      if (img.naturalWidth * img.naturalHeight <= large)
        return mark(img, 'loaded');
      // A large one is drawn a moment after its file is there; the hint stays
      // until then.
      const src = img.currentSrc;
      const done = () => {
        if (img.currentSrc === src) mark(img, 'loaded');
      };
      img.decode().then(done, done);
    },
    true,
  );
  document.addEventListener(
    'error',
    ({ target }) => {
      if (target instanceof HTMLImageElement) mark(target, 'failed');
    },
    true,
  );
  const show = (target: HTMLElement) => {
    for (const img of parts(target))
      if (img.complete && img.getAttribute('src'))
        mark(img, img.naturalWidth ? 'loaded' : 'failed');
    if (isWaiting(target)) target.dataset.waiting = '';
  };
  // Out of view there is no hint: it would run for nothing, and a picture
  // that is only fetched when it comes near would begin with one.
  const far = new WeakSet<Element>();
  const near = new IntersectionObserver(
    (entries) => {
      for (const { isIntersecting, target } of entries) {
        if (!isIntersecting) {
          far.add(target);
          continue;
        }
        near.unobserve(target);
        const part = target as HTMLElement;
        if (far.has(target)) setTimeout(() => show(part), 200);
        else show(part);
      }
    },
    { rootMargin: '300px' },
  );
  document.addEventListener(
    'animationstart',
    ({ animationName, target }) => {
      if (animationName === 'pic-wait')
        setTimeout(() => near.observe(target as HTMLElement), 50);
    },
    true,
  );
}

export const pictureScript = `(${watchPictures.toString()})()`;
