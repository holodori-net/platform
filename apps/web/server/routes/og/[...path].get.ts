// The link preview images (/og/…) are drawn by the rendering service at the
// same paths on its own domain (apps/render). Addresses made before it, such
// as those in earlier posts, are sent there.
export default defineEventHandler((event) => {
  const base = useRuntimeConfig(event).public.ogBase.replace(/\/+$/, '');
  return sendRedirect(event, `${base}${event.path}`, 301);
});
