<script setup lang="ts">
import { useAssetUrl } from '~/utils/game-assets';
import {
  createSignatureRenderer,
  type SignatureRenderer,
} from '~/utils/signature-renderer';

/**
 * The movies over a card's still art: the animated art, and the signature,
 * which the game writes over the last seconds of each loop of the animation
 * and fades out as the loop ends. With the animation off, the finished
 * signature stands still over the still art.
 *
 * The signature movie is stored opaque, colour above alpha (see the asset
 * pipeline), because Safari ignores the alpha plane of a WebM; a WebGL canvas
 * puts the two halves back together, so it looks the same in every browser.
 */
const props = defineProps<{
  assetId: string | null;
  /** Stored paths of the movies; absent in data built before them. */
  media?: {
    movieFull0: null | string;
    movieFull1: null | string;
    movieSign: null | string;
  };
  variant: 'full_0' | 'full_1';
}>();
const animate = defineModel<boolean>('animate', { required: true });
const showSignature = defineModel<boolean>('showSignature', { required: true });

/** Where the game holds the signature when it is not animated: fully written, before the fade. */
const STILL_SIGNATURE_TIME = 8;
/** Frames over which the still signature is drawn again after a seek. */
const STILL_REDRAWS = 10;
/** How long to wait before starting a movie the browser paused. */
const RESUME_DELAY = 500;
/** Checks (one a second) the art may stand still while playing before it is loaded again. */
const STALL_CHECKS = 3;
/** How far the signature may drift from the art before it is seeked back. */
const DRIFT = 0.2;

const asset = useAssetUrl();
const { t } = useSite();
const d = useCardDetailText();
const cardUrl = computed(() =>
  asset(
    props.variant === 'full_0'
      ? props.media?.movieFull0
      : props.media?.movieFull1,
  ),
);
const signatureUrl = computed(() => asset(props.media?.movieSign));
/**
 * The signature movie, read whole into memory. It is small, and a movie in
 * memory can always seek: Chrome treats a movie it took from its HTTP cache
 * as unseekable, so the signature could not restart with each loop.
 */
const signatureSource = ref<null | string>(null);

const cardVideo = useTemplateRef<HTMLVideoElement>('cardVideo');
const signatureVideo = useTemplateRef<HTMLVideoElement>('signatureVideo');
const canvas = useTemplateRef<HTMLCanvasElement>('canvas');
const mediaRoot = useTemplateRef<HTMLElement>('mediaRoot');
/** The art movie shows only once it has drawn a frame, never as a black box. */
const cardShown = ref(false);
const signatureShown = ref(false);
/** The art movie failed: the still art stays, with a retry in the corner. */
const cardFailed = ref(false);
/**
 * The signature failed: it goes without a word (P1LoadingParts 5), and the
 * reader's 顯示簽名 choice is kept, so turning it off and on tries again.
 */
const signFailed = ref(false);
/** Bumped to load the art movie afresh after a failure. */
const attempt = ref(0);
// The movie's wait (P1LoadingParts 5): a 影片載入中… pill after 150ms over
// the still art, and the corner's retry when it fails or takes over 10s.
const cardLoading = useLoading(
  () =>
    animate.value &&
    Boolean(cardUrl.value) &&
    !cardShown.value &&
    !cardFailed.value,
);
const cardStuck = computed(
  () =>
    cardFailed.value ||
    (cardLoading.view.value.timedOut && animate.value && !cardShown.value),
);
function retryCard() {
  cardFailed.value = false;
  cardShown.value = false;
  attempt.value++;
  void cardLoading.retry(() => nextTick(play));
}
/** The signature movie is still on its way: a small note in the corner. */
const signatureLoading = computed(
  () =>
    showSignature.value &&
    Boolean(signatureUrl.value) &&
    !signatureSource.value &&
    !signFailed.value,
);

let renderer: null | SignatureRenderer = null;
let frame: null | number = null;
let drawnTime = -1;
/**
 * How far the signature had been written when the art changed (the bloomed
 * card has its own movie, of another length): the new movie starts where the
 * signature stands, so the signature carries on instead of starting over.
 */
let signatureResume: null | number = null;
/** The signature movie already sent to the still frame's time. */
let stillSought: HTMLVideoElement | null = null;

function signatureRenderer() {
  if (!renderer && canvas.value)
    renderer = createSignatureRenderer(canvas.value);
  return renderer;
}

/** Draws the signature's current frame; false when it cannot be drawn. */
function drawSignature(video: HTMLVideoElement) {
  if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return true;
  if (video.currentTime === drawnTime && signatureShown.value) return true;
  const target = signatureRenderer();
  if (!target?.draw(video)) return false;
  drawnTime = video.currentTime;
  signatureShown.value = true;
  return true;
}

function hideSignature() {
  signatureShown.value = false;
  drawnTime = -1;
}

/** One step of the animation: keeps the signature on the art's clock and draws it. */
function tick() {
  frame = null;
  const card = cardVideo.value;
  if (!card || card.paused || document.hidden) return;
  frame = requestAnimationFrame(tick);
  if (!cardShown.value && card.currentTime > 0) cardShown.value = true;
  const sign = signatureVideo.value;
  if (!showSignature.value || !sign) return;
  if (!Number.isFinite(card.duration) || !Number.isFinite(sign.duration))
    return;
  const elapsed = card.currentTime - Math.max(0, card.duration - sign.duration);
  if (elapsed < 0) {
    if (!sign.paused) sign.pause();
    if (sign.currentTime !== 0) sign.currentTime = 0;
    hideSignature();
    return;
  }
  if (Math.abs(sign.currentTime - elapsed) > DRIFT) sign.currentTime = elapsed;
  if (sign.paused && !sign.ended) void sign.play().catch(() => undefined);
  if (!drawSignature(sign)) signFailed.value = true;
}

/**
 * Checks once a second that the art is really moving while it should be:
 * browsers can pause a muted movie by themselves, hold a loop on its last
 * frame, or stall it while waiting for data, and say nothing. A paused
 * movie is started again, one stuck at its end is loaded again from the
 * top, and one stuck elsewhere is loaded again from where it stood.
 */
let lastTime = -1;
let stillChecks = 0;
function guard() {
  const card = cardVideo.value;
  if (!card || !playing || !animate.value || document.hidden || !inView) return;
  if (card.paused) {
    play();
    return;
  }
  if (Math.abs(card.currentTime - lastTime) > 0.05) {
    lastTime = card.currentTime;
    stillChecks = 0;
    return;
  }
  stillChecks++;
  // A loop held on its last frame is loaded again at once: seeking it back
  // to the top can hang the same way.
  if (stillChecks < STALL_CHECKS && !atEnd(card)) return;
  stillChecks = 0;
  const time = atEnd(card) ? 0 : card.currentTime;
  card.load();
  card.currentTime = time;
  play();
}
let guardTimer: ReturnType<typeof setInterval> | undefined;

const atEnd = (video: HTMLVideoElement) =>
  Number.isFinite(video.duration) && video.currentTime >= video.duration - 0.1;

function startLoop() {
  if (frame === null) frame = requestAnimationFrame(tick);
}

function stopLoop() {
  if (frame !== null) cancelAnimationFrame(frame);
  frame = null;
}

function play() {
  const card = cardVideo.value;
  if (!card || document.hidden || !inView) return;
  playing = true;
  // A movie paused on its last frame does not always loop when it resumes.
  if (atEnd(card)) card.currentTime = 0;
  card.play().then(startLoop, (error: unknown) => {
    // Only a movie the browser cannot play counts as failed: the still art
    // stays with a retry, and the reader's 動態卡面 choice is kept. A refused
    // start (a phone saving power, a movie out of view) or one cut short by a
    // newer call is tried again when the page or movie is back.
    if ((error as DOMException)?.name === 'NotSupportedError')
      cardFailed.value = true;
  });
}

/** Whether this component wants the art playing, so a pause it did not ask for stands out. */
let playing = false;
function pause() {
  stopLoop();
  playing = false;
  cardVideo.value?.pause();
  signatureVideo.value?.pause();
}

/**
 * Browsers pause a muted movie on their own: Safari when it scrolls out of
 * view or the phone saves power, any browser when the network stalls. The
 * animation is meant to run whenever it is on and seen, so it starts again.
 */
let resumeTimer: ReturnType<typeof setTimeout> | undefined;
function onCardPause() {
  stopLoop();
  if (!playing || !animate.value) return;
  clearTimeout(resumeTimer);
  resumeTimer = setTimeout(play, RESUME_DELAY);
}

/** A movie that did not loop by itself starts over. */
function onCardEnded() {
  const card = cardVideo.value;
  if (!card || !animate.value) return;
  card.currentTime = 0;
  play();
}

/** Whether the movie is on screen; the browser may refuse to start one that is not. */
let inView = true;
let observer: IntersectionObserver | undefined;

/** The finished signature, standing still, for when the art is not animated. */
function showStill() {
  const sign = signatureVideo.value;
  if (animate.value || !showSignature.value || !sign) return;
  sign.pause();
  if (!Number.isFinite(sign.duration)) return;
  const time = Math.min(
    STILL_SIGNATURE_TIME,
    Math.max(0, sign.duration - 0.05),
  );
  // Seek once; if the movie cannot seek there, the frame it has is drawn.
  if (Math.abs(sign.currentTime - time) > 0.01 && stillSought !== sign) {
    stillSought = sign;
    sign.currentTime = time; // `seeked` draws it
    return;
  }
  // Right after a seek some browsers hand WebGL an empty picture, so the
  // still frame is drawn again over the next few frames.
  let frames = STILL_REDRAWS;
  const redraw = () => {
    frame = null;
    if (animate.value || !showSignature.value || signatureVideo.value !== sign)
      return;
    drawnTime = -1;
    if (!drawSignature(sign)) {
      signFailed.value = true;
      return;
    }
    if (--frames > 0) frame = requestAnimationFrame(redraw);
  };
  stopLoop();
  redraw();
}

function onSignatureEvent() {
  if (animate.value) return;
  showStill();
}

function onVideoError(kind: 'card' | 'signature') {
  if (kind === 'card') cardFailed.value = true;
  else signFailed.value = true;
}

function onVisibilityChange() {
  if (document.hidden) pause();
  else if (animate.value) play();
}

watch(cardUrl, () => {
  // Runs before the old movie leaves the page: the signature keeps its last
  // frame on the canvas and waits for the new movie to catch up with it.
  const card = cardVideo.value;
  const sign = signatureVideo.value;
  signatureResume = null;
  if (
    card &&
    sign &&
    signatureShown.value &&
    Number.isFinite(card.duration) &&
    Number.isFinite(sign.duration)
  ) {
    const elapsed =
      card.currentTime - Math.max(0, card.duration - sign.duration);
    if (elapsed >= 0) signatureResume = elapsed;
    sign.pause();
  }
  cardShown.value = false;
  cardFailed.value = false;
});

/** Starts a new art movie where the signature stands (see signatureResume). */
function onCardMetadata() {
  const card = cardVideo.value;
  const sign = signatureVideo.value;
  const resume = signatureResume;
  signatureResume = null;
  if (resume === null || !card || !sign || !Number.isFinite(card.duration))
    return;
  if (!Number.isFinite(sign.duration)) return;
  const start = Math.max(0, card.duration - sign.duration) + resume;
  if (start < card.duration - 0.1) card.currentTime = start;
}
watch(
  [signatureUrl, showSignature],
  ([url, on], _, onCleanup) => {
    hideSignature();
    signFailed.value = false;
    if (!url || !on) return;
    const load = new AbortController();
    let objectUrl: null | string = null;
    onCleanup(() => {
      load.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      signatureSource.value = null;
    });
    fetch(url, { signal: load.signal })
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.blob();
      })
      .then((blob) => {
        objectUrl = URL.createObjectURL(blob);
        signatureSource.value = objectUrl;
      })
      .catch(() => {
        if (!load.signal.aborted) signFailed.value = true;
      });
  },
  { immediate: true },
);
watch(animate, async (on) => {
  pause();
  hideSignature();
  stillSought = null;
  cardShown.value = false;
  await nextTick();
  if (on) play();
  else showStill();
});
watch(showSignature, async (on) => {
  hideSignature();
  stillSought = null;
  if (!on) {
    signatureVideo.value?.pause();
    return;
  }
  await nextTick();
  if (animate.value) startLoop();
  else showStill();
});

onMounted(() => {
  document.addEventListener('visibilitychange', onVisibilityChange);
  guardTimer = setInterval(guard, 1000);
  const root = mediaRoot.value;
  if (root && 'IntersectionObserver' in window) {
    observer = new IntersectionObserver(([entry]) => {
      inView = entry?.isIntersecting ?? true;
      if (!inView) pause();
      else if (animate.value) play();
    });
    observer.observe(root);
  }
  if (animate.value) play();
  else showStill();
});

onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange', onVisibilityChange);
  observer?.disconnect();
  clearInterval(guardTimer);
  clearTimeout(resumeTimer);
  pause();
  renderer?.dispose();
  renderer = null;
});
</script>

<template>
  <div ref="mediaRoot" class="card-media" aria-hidden="true">
    <video
      v-if="animate && cardUrl && !cardFailed"
      ref="cardVideo"
      :key="`${cardUrl}#${attempt}`"
      :src="cardUrl"
      :class="{ 'card-media--shown': cardShown }"
      muted
      playsinline
      loop
      disablepictureinpicture
      preload="auto"
      @loadedmetadata="onCardMetadata"
      @canplay="play"
      @pause="onCardPause"
      @ended="onCardEnded"
      @error="onVideoError('card')"
    />
    <!-- Never shown (colour above alpha): the canvas draws it. It keeps its
         size, since browsers may stop decoding a movie that seems off screen. -->
    <video
      v-if="signatureSource && showSignature && !signFailed"
      ref="signatureVideo"
      :key="signatureSource"
      :src="signatureSource"
      muted
      playsinline
      disablepictureinpicture
      preload="auto"
      @loadedmetadata="onSignatureEvent"
      @seeked="onSignatureEvent"
      @error="onVideoError('signature')"
    />
    <canvas
      v-show="showSignature && !signFailed"
      ref="canvas"
      :class="{ 'card-media--shown': signatureShown }"
    />
  </div>
  <span
    v-if="cardLoading.view.value.skeleton && !cardStuck"
    class="card-media__loading"
    role="status"
    ><span class="spin" aria-hidden="true" />{{ d('movie.loading') }}</span
  >
  <span v-else-if="cardStuck" class="card-media__failed"
    >{{ d('movie.failed')
    }}<button type="button" @click="retryCard">
      {{ t('error.retry') }}
    </button></span
  >
  <span
    v-if="signatureLoading && !cardStuck"
    class="card-media__sign-loading"
    role="status"
    ><span class="spin" aria-hidden="true" />{{ d('sign.loading') }}</span
  >
</template>

<style scoped>
.card-media {
  position: absolute;
  inset: 0;
  overflow: hidden;
  border-radius: inherit;
  pointer-events: none;
}
.card-media video,
.card-media canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: contain;
  opacity: 0;
}
.card-media .card-media--shown {
  opacity: 1;
}
.card-media__loading,
.card-media__failed {
  position: absolute;
  z-index: 2;
  display: inline-flex;
  align-items: center;
  border-radius: 999px;
  /* fixed-colour: drawn over the card art, the same in every theme. */
  background: #000000a6;
  color: #fff;
}
.card-media__loading {
  left: 50%;
  top: 50%;
  transform: translate(-50%, -50%);
  gap: 8px;
  min-height: 40px;
  padding: 0 14px;
  font-size: 13px;
}
.card-media__failed {
  /* Clear of the attribute icon and the star column on the left. */
  right: 8px;
  bottom: 8px;
  max-width: calc(100% - 64px);
  gap: 8px;
  min-height: 32px;
  padding: 0 6px 0 10px;
  font-size: 12px;
}
.card-media__failed button {
  min-height: 24px;
  padding: 0 8px;
  border: 0;
  border-radius: 999px;
  background: var(--surface);
  color: var(--text-brand);
  font: inherit;
  font-weight: 700;
  cursor: pointer;
}
.card-media__failed button:focus-visible {
  /* fixed-colour: drawn over the card art, the same in every theme. */
  outline: 2px solid #fff;
  outline-offset: 2px;
}
.card-media__sign-loading {
  position: absolute;
  z-index: 2;
  right: 8px;
  bottom: 8px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: var(--text-muted);
}
.card-media__sign-loading .spin {
  width: 12px;
  height: 12px;
}
</style>
