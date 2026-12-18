/**
 * What the browser tells the page about the app around it: whether it is
 * online, whether it can be installed and whether a new version waits. The
 * `app-state` plugin keeps these current.
 */
export function useAppState() {
  return {
    /** Whether the browser offers to install the site. */
    installable: useState('app-installable', () => false),
    /** Whether the browser is online; true until the browser says otherwise. */
    online: useState('app-online', () => true),
    /** Whether a new version has downloaded and waits to take over. */
    updateWaiting: useState('app-update-waiting', () => false),
  };
}
