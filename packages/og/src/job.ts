/**
 * Draws the same image the same way while it stays the same; a change in
 * how images are drawn changes it, so every image is drawn again (it is in
 * every image's cache key) and the orchestrator runs the pregen job again.
 */
export const rendererVersion = 'native-2';

/**
 * How the orchestrator runs `render pregen` as a one-shot Hangar container,
 * in the shape of `jobManifest` in @holodori/orchestrator. It reads the API
 * over the tailnet; S3 keys come from the `secrets` share (`jobs/`) at /secrets.
 */
export const renderJob = {
  /** Images drawn at the same time: one per CPU. */
  concurrency: 3,
  image: 'ghcr.io/holodori-net/holodori-render',
  resources: { cpu: '3', disk: '2Gi', memory: '3Gi' },
} as const;

/** Where the pregen job's `_done.json` is, in the pipeline bucket. */
export const renderPrefix = (masterVersion: string) =>
  `render/${masterVersion}`;

/** Format of what the pregen job writes beside the images (`images.json`). */
const PREGEN_VERSION = 2;

/**
 * The pregen step's key: the data build it drew (its `_done.json` key), the
 * renderer version and the format of its output.
 */
export const renderKey = (dataKey: string) =>
  `${dataKey}@render-${rendererVersion}@${PREGEN_VERSION}`;
