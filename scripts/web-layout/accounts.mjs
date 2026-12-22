// The sign-in and account states of the layout run (P6Login, P6Account,
// P6AuthStates, P6Notifications), against an account service made up here:
// each scenario starts from the account it describes, and the service keeps
// what the page does to it.

export const accountApi = 'https://account-api.holodori.net';

/**
 * @typedef {import('playwright').Page} Page
 * @typedef {{ status?: number, body?: unknown, hold?: boolean, abort?: boolean }} Answer
 * @typedef {{
 *   profiles?: object[],
 *   pending?: object[],
 *   notifications?: object[],
 *   available?: boolean,
 *   signedIn?: boolean,
 *   hint?: boolean,
 *   unread?: number,
 *   answers?: Record<string, Answer>,
 * }} AccountMock
 */

/** @param {Date} now */
export function accountFixtures(now) {
  /** @param {number} minutes */
  const at = (minutes) =>
    new Date(now.getTime() + minutes * 60_000).toISOString();
  const miko = {
    isDefault: true,
    level: 87,
    linkId: 'link-1',
    name: '咪口',
    oshiId: 'chr-00015',
    playerId: 'K4TZ81QA',
    refreshing: false,
    syncAvailableAt: null,
    syncedAt: at(-3 * 24 * 60),
    syncFailed: false,
  };
  const kuriko = {
    ...miko,
    isDefault: false,
    level: 42,
    linkId: 'link-2',
    name: 'Kuriko',
    oshiId: 'chr-00017',
    playerId: '7MW2XN5C',
  };
  const pending = {
    code: 'HDNW7Q2K9MX',
    expiresAt: at(9.2),
    level: 12,
    name: 'みつき',
    oshiId: 'chr-00017',
    playerId: '9RD4LP6T',
  };
  /** A name as long as the game allows, and one more digit everywhere. */
  const long = {
    ...kuriko,
    level: 120,
    linkId: 'link-3',
    name: 'ＷＷＷＷＷＷＷＷＷＷＷＷ',
  };
  const moved = (/** @type {object} */ entry) => ({
    createdAt: at(-5),
    data: { name: 'Kuriko', playerId: '7MW2XN5C' },
    id: 'note-1',
    read: false,
    rebound: false,
    type: 'game_profile_moved',
    ...entry,
  });
  return { at, kuriko, long, miko, moved, pending };
}

/**
 * Answers a page's calls to the account service.
 * @param {Page} page
 * @param {AccountMock} mock
 * @param {Date} now
 */
export async function mockAccount(page, mock, now) {
  const { at, miko, pending } = accountFixtures(now);
  const state = {
    notifications: [...(mock.notifications ?? [])],
    pending: [...(mock.pending ?? [])],
    profiles: /** @type {any[]} */ (
      (mock.profiles ?? []).map((profile) => ({ ...profile }))
    ),
    signedIn: mock.signedIn ?? true,
    unread: mock.unread ?? 0,
  };
  // Without the hint the page asks only once the account page opens.
  if (state.signedIn && mock.hint !== false)
    await page.addInitScript(() => localStorage.setItem('hd_account', '1'));
  const fallback = () =>
    state.profiles.find((profile) => profile.isDefault) ?? null;
  const user = () => ({
    defaultProfile: fallback(),
    displayName: 'Kuriko Chen',
    email: 'kuriko@example.com',
    gameProfiles: { count: state.profiles.length, limit: 5 },
    id: '019b4512-7c3e-7a10-9f42-5d8e1b6c0a37',
    loginMethods: [
      {
        connectedAt: at(-44 * 24 * 60),
        email: 'kuriko@example.com',
        provider: 'google',
      },
    ],
    unreadNotifications: state.unread,
  });
  /** @type {Record<string, (request: { body: any, id: string }) => Answer>} */
  const service = {
    'DELETE /v1/me': () => {
      state.signedIn = false;
      return { status: 204 };
    },
    'DELETE /v1/me/game-profiles/:id': ({ id }) => {
      const gone = state.profiles.find((profile) => profile.linkId === id);
      state.profiles = state.profiles.filter((profile) => profile !== gone);
      if (gone?.isDefault && state.profiles[0])
        state.profiles[0].isDefault = true;
      return { body: { defaultLinkId: fallback()?.linkId ?? null } };
    },
    'GET /v1/me': () => ({ body: { user: state.signedIn ? user() : null } }),
    'GET /v1/me/export': () => ({ body: { user: user() } }),
    'GET /v1/me/game-profiles': () => ({
      body: {
        gameAvailable: mock.available ?? true,
        limit: 5,
        pending: state.pending,
        profiles: state.profiles,
      },
    }),
    'GET /v1/me/notifications': () => {
      const notifications = state.notifications;
      state.notifications = notifications.map((entry) => ({
        ...entry,
        read: true,
      }));
      state.unread = 0;
      return { body: { nextCursor: null, notifications } };
    },
    'POST /auth/logout': () => {
      state.signedIn = false;
      return { status: 204 };
    },
    'POST /v1/me/game-profiles/:id/sync': ({ id }) => {
      const found = state.profiles.find((profile) => profile.linkId === id);
      Object.assign(found, { syncedAt: at(0), syncFailed: false });
      return { body: { profile: found } };
    },
    'POST /v1/me/game-profiles/code': ({ body }) => {
      const entry = { ...pending, ...body, level: 87, name: '咪口' };
      state.pending = [entry];
      return { body: entry };
    },
    'POST /v1/me/game-profiles/lookup': ({ body }) => ({
      body: {
        boundTo: null,
        player: {
          level: 87,
          name: '咪口',
          oshiId: 'chr-00015',
          playerId: body.playerId,
          status: 'イベント走ってます！',
        },
      },
    }),
    'POST /v1/me/game-profiles/verify': ({ body }) => {
      const profile = {
        ...miko,
        isDefault: state.profiles.length === 0,
        linkId: `link-new-${state.profiles.length}`,
        playerId: body.playerId,
        syncedAt: at(0),
      };
      state.pending = [];
      state.profiles.push(profile);
      return { body: { profile } };
    },
    'PUT /v1/me/game-profiles/default': ({ body }) => {
      for (const profile of state.profiles)
        profile.isDefault = profile.linkId === body.linkId;
      state.profiles.sort((a, b) => Number(b.isDefault) - Number(a.isDefault));
      return { body: { defaultLinkId: body.linkId } };
    },
  };
  await page.route(`${accountApi}/**`, async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const id = /game-profiles\/(link-[\w-]+)/.exec(path)?.[1] ?? '';
    const name = `${request.method()} ${id ? path.replace(id, ':id') : path}`;
    const answer =
      mock.answers?.[name] ??
      service[name]?.({ body: request.postDataJSON(), id });
    if (!answer || answer.abort) return route.abort();
    // Held for good, as on a connection that hangs.
    if (answer.hold) return;
    await route.fulfill(
      answer.body === undefined
        ? { status: answer.status ?? 200 }
        : { json: answer.body, status: answer.status ?? 200 },
    );
  });
}

/**
 * @param {string} code
 * @param {number} status
 * @param {object} [more]
 * @returns {Answer}
 */
const refused = (code, status, more = {}) => ({
  body: { error: { code, message: code, ...more } },
  status,
});

/**
 * @param {Date} now
 * @param {(page: Page, path: string) => Promise<void>} clientGo
 */
export function accountScenarios(now, clientGo) {
  const { at, kuriko, long, miko, moved, pending } = accountFixtures(now);
  const both = [miko, kuriko];
  const accountPath = '/zh-TW/cht/account';
  const loginPath = '/zh-TW/cht/login';
  const lookup = 'POST /v1/me/game-profiles/lookup';
  const verify = 'POST /v1/me/game-profiles/verify';
  const sync = 'POST /v1/me/game-profiles/:id/sync';

  const parts = [
    { selector: '.account-page h1', what: 'the title' },
    { selector: '#game', what: 'the game data section' },
    { selector: '#login', what: 'the sign-in section' },
    { selector: '#data', what: 'the data section' },
  ];
  /** @param {string} text */
  const button = (text) => (/** @type {Page} */ page) =>
    page.locator('dialog[open]').getByRole('button', { name: text });
  /** @param {Page} page */
  const bind = (page) =>
    page.getByRole('button', { name: /^綁定(新的)?遊戲資料$/ }).click();
  /** @param {Page} page */
  const findPlayer = async (page) => {
    await bind(page);
    // Typed as people do: small letters and stray spaces.
    await page.locator('#bind-player-id').fill(' k4tz81qa ');
    await button('查詢')(page).click();
    await page.locator('.bind-player').waitFor();
  };
  /** @param {Page} page */
  const getCode = async (page) => {
    await findPlayer(page);
    await button('是我，下一步')(page).click();
    await page.locator('.bind-code').waitFor();
  };
  /** @param {string} userAgent */
  const inApp = (userAgent) => async (/** @type {Page} */ page) => {
    await page.addInitScript((value) => {
      Object.defineProperty(navigator, 'userAgent', { get: () => value });
    }, userAgent);
    await page.reload({ waitUntil: 'networkidle' });
    await page.locator('.login-card__address').waitFor();
  };
  /** @param {Page} page */
  const openBell = (page) =>
    page.locator('.site-notifications__button').click();
  /** @param {Page} page */
  const syncFirst = async (page) => {
    await page.locator('.game-card .hd-btn').first().click();
  };
  /**
   * @param {Page} page
   * @param {string} text
   */
  const toast = (page, text) =>
    page.locator('.site-toast__box', { hasText: text }).waitFor();

  const widths = [390, 1280];
  const headerWidths = [
    360, 390, 640, 641, 767, 768, 900, 901, 1023, 1024, 1120, 1280,
  ];
  const scenarios = [
    // --- Signing in ---
    {
      account: { signedIn: false },
      design: 'P6Login',
      expect: [
        {
          selector:
            '.login-card__main[href="https://account-api.holodori.net/auth/google/start?return_to=%2Fzh-TW%2Fcht%2Fcards"]',
          what: 'the way to Google, with the page to come back to',
        },
        { selector: '.site-login', what: 'the button in the header' },
      ],
      name: 'login',
      path: `${loginPath}?return_to=%2Fzh-TW%2Fcht%2Fcards`,
    },
    {
      account: { signedIn: false },
      expect: [
        {
          selector: '.account-notice--warning',
          what: 'the notice of the failure',
        },
        {
          // Another site's address is dropped.
          selector: '.login-card__main[href$="return_to=%2Fen%2Feng%2F"]',
          what: 'the way to Google without a foreign address',
        },
      ],
      name: 'login-failed-en',
      path: '/en/eng/login?error=failed&return_to=%2F%2Fexample.com%2F',
    },
    { account: { signedIn: false }, name: 'login-ja', path: '/ja/jpn/login' },
    {
      account: { signedIn: false },
      act: inApp(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 410.0',
      ),
      expect: [
        {
          selector: '.login-card__main[href^="x-safari-http"]',
          what: 'the way to the browser',
        },
      ],
      name: 'login-app',
      path: loginPath,
      widths: [390],
    },
    {
      // Someone signed in goes on to where they came from.
      account: { profiles: both },
      act: async (/** @type {Page} */ page) => {
        await page.waitForURL('**/zh-TW/cht/about');
      },
      name: 'login-signed-in',
      path: `${loginPath}?return_to=%2Fzh-TW%2Fcht%2Fabout`,
      widths: [1280],
    },
    {
      account: { profiles: both },
      act: async (/** @type {Page} */ page) => {
        await toast(page, '已登入');
        if (page.url().includes('signed_in'))
          throw new Error('the address keeps signed_in');
      },
      name: 'login-returned',
      path: '/zh-TW/cht/about?signed_in=1',
    },

    // --- The account page ---
    {
      account: { profiles: both },
      design: 'P6Account',
      phoneDesign: 'P6AccountPhone',
      expect: [
        ...parts,
        { selector: '.game-card--default', what: 'the default card' },
      ],
      name: 'account',
      path: accountPath,
      widths: [390, 768, 1280, 1600],
    },
    {
      account: { profiles: [miko, long] },
      expect: parts,
      name: 'account-en',
      path: '/en/eng/account',
      widths: [390, 768, 1280],
    },
    {
      account: { profiles: [miko, long] },
      expect: parts,
      name: 'account-ja',
      path: '/ja/jpn/account',
    },
    {
      account: {},
      design: 'P6AccountStates',
      expect: [
        ...parts,
        { selector: '.account-unbound', what: 'the empty box' },
      ],
      name: 'account-unbound',
      path: accountPath,
    },
    {
      account: {
        profiles: [
          miko,
          ...[2, 3, 4, 5].map((n) => ({ ...kuriko, linkId: `link-${n}` })),
        ],
      },
      design: 'P6AccountStates',
      expect: [
        { selector: '.account-page__hint', what: 'why no more fit' },
        {
          selector: '.account-page__bar button:disabled',
          what: 'the disabled button',
        },
      ],
      name: 'account-full',
      path: accountPath,
    },
    {
      account: { pending: [pending], profiles: both },
      design: 'P6AccountStates',
      expect: [{ selector: '#game > .account-row', what: 'the waiting link' }],
      name: 'account-pending',
      path: accountPath,
    },
    {
      // Continuing a link opens the check with the same code.
      account: { pending: [pending] },
      act: async (/** @type {Page} */ page) => {
        await page.getByRole('button', { name: '繼續綁定' }).click();
        await page
          .locator('.bind-code b', { hasText: 'HDNW7Q2K9MX' })
          .waitFor();
      },
      name: 'account-pending-continue',
      path: accountPath,
      rules: 'overflow',
    },
    {
      account: {
        answers: {
          'GET /v1/me': { hold: true },
          'GET /v1/me/game-profiles': { hold: true },
        },
        hint: false,
      },
      act: async (/** @type {Page} */ page) => {
        await clientGo(page, accountPath);
        await page
          .locator('#game .loading-state:not(.loading-state--waiting)')
          .waitFor();
      },
      design: 'P6AccountStates',
      expect: parts,
      name: 'account-loading',
      path: '/zh-TW/cht/about',
    },
    {
      account: {
        answers: { 'GET /v1/me/game-profiles': { status: 500 } },
      },
      design: 'P6AccountStates',
      expect: parts,
      name: 'account-part-error',
      path: accountPath,
    },
    {
      account: {
        answers: {
          'GET /v1/me': { abort: true },
          'GET /v1/me/game-profiles': { abort: true },
        },
      },
      design: 'P6AccountStates',
      expect: [{ selector: '.error-state', what: 'the error' }],
      name: 'account-error',
      path: accountPath,
    },
    {
      // Signed out, the page gives way to the login page, which comes back.
      account: { signedIn: false },
      act: async (/** @type {Page} */ page) => {
        await page.waitForURL('**/login?return_to=/zh-TW/cht/account');
        await page.locator('.login-card').waitFor();
      },
      name: 'account-signed-out',
      path: accountPath,
      widths: [1280],
    },
    {
      account: {
        available: false,
        profiles: [
          { ...miko, refreshing: true, syncedAt: at(-7 * 60) },
          { ...kuriko, syncedAt: at(-2) },
        ],
      },
      expect: [
        { selector: '.account-notice--neutral', what: 'the notice' },
        { selector: '.game-card .hd-btn:disabled', what: 'no syncing' },
      ],
      name: 'account-game-down',
      path: accountPath,
    },
    {
      account: {
        profiles: [
          { ...miko, refreshing: true, syncedAt: at(-7 * 60) },
          { ...kuriko, syncAvailableAt: at(12), syncedAt: at(-2) },
          { ...kuriko, linkId: 'link-3', syncFailed: true },
          { ...kuriko, linkId: 'link-4', syncAvailableAt: at(23 * 60) },
        ],
      },
      act: async (/** @type {Page} */ page) => {
        const lines = await page.locator('.game-card__sync').allInnerTexts();
        const wanted = [
          '上次同步 7 小時前・稍後會自動更新',
          '上次同步 2 分鐘前・03:12 後可以再同步',
          '上次同步 2027/01/29 03:00',
          '上次同步 2027/01/29 03:00・2027/02/02 02:00 後可以再同步',
        ];
        if (lines.join('\n') !== wanted.join('\n'))
          throw new Error(`the cards say ${lines.join(' / ')}`);
      },
      name: 'account-sync-lines',
      path: accountPath,
    },
    {
      account: { answers: { [sync]: { hold: true } }, profiles: both },
      act: async (/** @type {Page} */ page) => {
        await syncFirst(page);
        await page.locator('.game-card__spin').waitFor();
      },
      name: 'account-syncing',
      path: accountPath,
    },
    {
      account: { profiles: both },
      act: async (/** @type {Page} */ page) => {
        await syncFirst(page);
        await toast(page, '遊戲資料已同步');
        await page
          .locator('.game-card__sync', { hasText: '上次同步 剛剛' })
          .waitFor();
      },
      name: 'account-synced',
      path: accountPath,
    },
    {
      account: {
        answers: { [sync]: refused('game_busy', 503) },
        profiles: both,
      },
      act: async (/** @type {Page} */ page) => {
        await syncFirst(page);
        await page.locator('.game-card .account-notice--warning').waitFor();
      },
      name: 'account-sync-busy',
      path: accountPath,
    },
    {
      account: {
        answers: {
          [sync]: refused('sync_limit', 429, { retryAt: at(20) }),
        },
        profiles: both,
      },
      act: async (/** @type {Page} */ page) => {
        await syncFirst(page);
        await page
          .locator('.game-card__sync', { hasText: '03:20 後可以再同步' })
          .waitFor();
      },
      name: 'account-sync-limit',
      path: accountPath,
      widths: [1280],
    },
    {
      account: { profiles: both },
      act: async (/** @type {Page} */ page) => {
        await page
          .getByRole('button', { name: '把「Kuriko」設為預設' })
          .click();
        await page
          .locator('.game-card--default h3', { hasText: 'Kuriko' })
          .waitFor();
        await page
          .locator('.site-account__name', { hasText: 'Kuriko' })
          .waitFor({ state: 'attached' });
      },
      name: 'account-default',
      path: accountPath,
    },
    {
      account: { profiles: both },
      act: async (/** @type {Page} */ page) => {
        const download = page.waitForEvent('download');
        await page.getByRole('button', { name: '下載我的資料' }).click();
        const file = (await download).suggestedFilename();
        if (!/^holodori-net-user-[\da-f-]{36}\.json$/.test(file))
          throw new Error(`the file is called ${file}`);
        await toast(page, '已下載');
      },
      name: 'account-export',
      path: accountPath,
    },
    {
      account: {
        answers: { 'GET /v1/me/export': { status: 500 } },
        profiles: both,
      },
      act: async (/** @type {Page} */ page) => {
        await page.getByRole('button', { name: '下載我的資料' }).click();
        await page.locator('.account-row__notice').waitFor();
      },
      name: 'account-export-failed',
      path: accountPath,
    },

    // --- Linking ---
    {
      // The first sign-in opens the dialog by itself.
      account: {},
      act: async (/** @type {Page} */ page) => {
        await page.locator('#bind-player-id:focus').waitFor();
        if (page.url().includes('bind='))
          throw new Error('the address keeps bind');
      },
      design: 'P6AuthStates',
      name: 'bind-id',
      path: `${accountPath}?bind=1`,
      rules: 'overflow',
    },
    {
      account: { answers: { [lookup]: refused('player_not_found', 404) } },
      act: async (/** @type {Page} */ page) => {
        await bind(page);
        await page.locator('#bind-player-id').fill('K4TZ81Q');
        await button('查詢')(page).click();
        await page
          .locator('#bind-id-error', { hasText: '8 碼英文或數字' })
          .waitFor();
        await page.locator('#bind-player-id').fill('K4TZ81QA');
        await button('查詢')(page).click();
        await page
          .locator('#bind-id-error', { hasText: '找不到這個玩家 ID' })
          .waitFor();
      },
      name: 'bind-id-error',
      path: accountPath,
      rules: 'overflow',
    },
    {
      account: {
        answers: {
          [lookup]: refused('too_many_attempts', 429, { retryAt: at(40) }),
        },
      },
      act: async (/** @type {Page} */ page) => {
        await bind(page);
        await page.locator('#bind-player-id').fill('K4TZ81QA');
        await button('查詢')(page).click();
        await page
          .locator('.bind-line', { hasText: '03:40 後可以再查' })
          .waitFor();
        if (await button('查詢')(page).isEnabled())
          throw new Error('looking up is still possible');
      },
      name: 'bind-id-limit',
      path: accountPath,
      rules: 'overflow',
    },
    {
      account: {
        answers: {
          [lookup]: {
            body: {
              boundTo: 'other',
              player: { ...kuriko, status: 'イベント走ってます！' },
            },
          },
        },
      },
      act: findPlayer,
      expect: [
        { selector: '.bind-content .account-notice', what: 'the notice' },
      ],
      name: 'bind-confirm-moved',
      path: accountPath,
      rules: 'overflow',
    },
    {
      account: {
        answers: { [lookup]: refused('game_unavailable', 503) },
      },
      act: async (/** @type {Page} */ page) => {
        await bind(page);
        await page.locator('#bind-player-id').fill('K4TZ81QA');
        await button('查詢')(page).click();
        await page.locator('.bind-content .account-notice--neutral').waitFor();
      },
      name: 'bind-game-down',
      path: accountPath,
      rules: 'overflow',
    },
    {
      // Closed at the code, the link waits on the page.
      account: { profiles: [miko] },
      act: async (/** @type {Page} */ page) => {
        await getCode(page);
        await page.keyboard.press('Escape');
        await page.locator('#game > .account-row').waitFor();
        await page.getByRole('button', { name: '繼續綁定' }).click();
        await page.locator('.bind-code').waitFor();
      },
      design: 'P6AuthStates',
      name: 'bind-code',
      path: accountPath,
      rules: 'overflow',
    },
    {
      account: {
        answers: {
          [verify]: refused('code_not_in_status', 422, {
            status: 'イベント走ってます！',
          }),
        },
      },
      act: async (/** @type {Page} */ page) => {
        await getCode(page);
        await button('我改好了，檢查')(page).click();
        await page.locator('.bind-content .account-notice--warning').waitFor();
      },
      name: 'bind-not-in-status',
      path: accountPath,
      rules: 'overflow',
    },
    {
      account: {},
      act: async (/** @type {Page} */ page) => {
        await getCode(page);
        await page.clock.fastForward('10:00');
        await button('重新產生驗證碼')(page).waitFor();
        if (await button('我改好了，檢查')(page).isEnabled())
          throw new Error('an expired code can still be checked');
      },
      name: 'bind-expired',
      path: accountPath,
      rules: 'overflow',
    },
    {
      account: {
        answers: {
          [verify]: refused('too_many_attempts', 429, {
            retryAt: at(24 * 60),
          }),
        },
      },
      act: async (/** @type {Page} */ page) => {
        await getCode(page);
        await button('我改好了，檢查')(page).click();
        await page
          .locator('.bind-line', { hasText: '2027/02/02 03:00 後可以再檢查' })
          .waitFor();
      },
      name: 'bind-check-limit',
      path: accountPath,
      rules: 'overflow',
    },
    {
      account: {},
      act: async (/** @type {Page} */ page) => {
        await getCode(page);
        await button('我改好了，檢查')(page).click();
        await page.locator('.bind-done').waitFor();
        await page.locator('.game-card').waitFor({ state: 'attached' });
      },
      name: 'bind-done',
      path: accountPath,
      rules: 'overflow',
    },

    // --- Unlinking and deleting ---
    {
      account: { profiles: both },
      act: async (/** @type {Page} */ page) => {
        await page.getByRole('button', { name: '解除綁定' }).first().click();
        await page
          .locator('.unlink-text', { hasText: '「Kuriko」會成為預設。' })
          .waitFor();
      },
      name: 'unlink',
      path: accountPath,
      rules: 'overflow',
    },
    {
      account: {
        answers: { 'DELETE /v1/me/game-profiles/:id': { status: 500 } },
        profiles: [miko],
      },
      act: async (/** @type {Page} */ page) => {
        await page.getByRole('button', { name: '解除綁定' }).click();
        await button('解除綁定')(page).click();
        await page.locator('.unlink-text .account-notice').waitFor();
      },
      name: 'unlink-failed',
      path: accountPath,
      rules: 'overflow',
    },
    {
      account: { profiles: both },
      act: async (/** @type {Page} */ page) => {
        await page.getByRole('button', { name: '解除綁定' }).first().click();
        await button('解除綁定')(page).click();
        await toast(page, '已解除綁定「咪口」');
        await page
          .locator('.game-card--default h3', { hasText: 'Kuriko' })
          .waitFor();
      },
      name: 'unlinked',
      path: accountPath,
    },
    {
      account: {
        answers: { 'DELETE /v1/me': { status: 500 } },
        profiles: both,
      },
      act: async (/** @type {Page} */ page) => {
        await page.getByRole('button', { name: '刪除帳號' }).click();
        if (await button('永久刪除帳號')(page).isEnabled())
          throw new Error('the account can go without the tick');
        await page.getByLabel('我了解刪除後無法復原').check();
        await button('永久刪除帳號')(page).click();
        await page
          .locator('.delete-text .account-notice', { hasText: '刪除失敗' })
          .waitFor();
      },
      name: 'delete-failed',
      path: accountPath,
      rules: 'overflow',
    },
    {
      account: { answers: { 'DELETE /v1/me': { hold: true } }, profiles: both },
      act: async (/** @type {Page} */ page) => {
        await page.getByRole('button', { name: '刪除帳號' }).click();
        await page.getByLabel('我了解刪除後無法復原').check();
        await button('永久刪除帳號')(page).click();
        await button('刪除中…')(page).waitFor();
        await page.keyboard.press('Escape');
        if (!(await page.locator('dialog[open]').count()))
          throw new Error('the dialog closed while it deletes');
      },
      name: 'delete-running',
      path: accountPath,
      rules: 'overflow',
    },
    {
      account: { profiles: both },
      act: async (/** @type {Page} */ page) => {
        await page.getByRole('button', { name: '刪除帳號' }).click();
        await page.getByLabel('我了解刪除後無法復原').check();
        await button('永久刪除帳號')(page).click();
        await page.waitForURL('**/zh-TW/cht/');
        await toast(page, '帳號已刪除');
        await page.locator('.site-login').waitFor();
      },
      name: 'deleted',
      path: accountPath,
      widths: [1280],
    },

    // --- The header ---
    {
      // At its widest: a long name, a number and the install button.
      account: { profiles: [{ ...long, isDefault: true }], unread: 12 },
      act: async (/** @type {Page} */ page) => {
        await page.evaluate(() => {
          dispatchEvent(new Event('beforeinstallprompt', { cancelable: true }));
        });
        await page.locator('.site-install').waitFor();
        await page.locator('.site-account').waitFor();
      },
      name: 'header-account',
      path: '/en/eng/about',
      rules: 'overflow',
      widths: headerWidths,
    },
    {
      // The way to sign in, in the language with the longest words.
      account: { signedIn: false },
      act: async (/** @type {Page} */ page) => {
        await page.evaluate(() => {
          dispatchEvent(new Event('beforeinstallprompt', { cancelable: true }));
        });
        await page.locator('.site-install').waitFor();
      },
      name: 'header-signed-out',
      path: '/ja/jpn/about',
      rules: 'overflow',
      widths: headerWidths,
    },
    {
      account: { profiles: both, unread: 2 },
      act: async (/** @type {Page} */ page) => {
        await page.locator('.site-account__button').click();
        await page.locator('.account-menu').waitFor();
      },
      design: 'P6AuthStates',
      name: 'account-menu',
      path: '/zh-TW/cht/about',
      rules: 'overflow',
    },
    {
      account: {},
      act: async (/** @type {Page} */ page) => {
        await page.locator('.site-account__button').click();
        await page.locator('.account-menu').waitFor();
      },
      name: 'account-menu-unbound',
      path: '/en/eng/about',
      rules: 'overflow',
    },
    {
      // Without its own button, the settings open from the menu.
      account: { profiles: both },
      act: async (/** @type {Page} */ page) => {
        await page.locator('.site-account__button').click();
        await page.locator('.account-menu__settings').click();
        await page.locator('.settings-panel__members button').first().waitFor();
      },
      name: 'account-menu-settings',
      path: '/zh-TW/cht/about',
      rules: 'overflow',
      widths: [390],
    },
    {
      account: { profiles: both },
      act: async (/** @type {Page} */ page) => {
        await page.locator('.site-account__button').click();
        await page.getByRole('button', { name: '登出' }).click();
        await toast(page, '已登出');
        await page.locator('.site-login').waitFor();
      },
      name: 'logged-out',
      path: '/zh-TW/cht/about',
    },
    {
      account: {
        notifications: [
          moved({}),
          moved({
            createdAt: at(-60 * 24 * 60),
            data: { name: '咪口', playerId: 'K4TZ81QA' },
            id: 'note-2',
            read: true,
            rebound: true,
          }),
        ],
        profiles: [miko],
        unread: 1,
      },
      act: async (/** @type {Page} */ page) => {
        await page.locator('.site-notifications__count').waitFor();
        await openBell(page);
        await page.locator('.notification--unread').waitFor();
        await page
          .locator('.site-notifications__count')
          .waitFor({ state: 'detached' });
      },
      design: 'P6Notifications',
      expect: [
        { selector: '.notification__rebound', what: 'the one linked again' },
      ],
      name: 'notifications',
      path: '/zh-TW/cht/about',
      rules: 'overflow',
    },
    {
      // Linking again opens the dialog with the ID filled in.
      account: { notifications: [moved({})], profiles: [miko], unread: 12 },
      act: async (/** @type {Page} */ page) => {
        await page
          .locator('.site-notifications__count', { hasText: '9+' })
          .waitFor();
        await openBell(page);
        await page.getByRole('button', { name: '重新綁定' }).click();
        await page.locator('#bind-player-id').waitFor();
        const id = await page.locator('#bind-player-id').inputValue();
        if (id !== '7MW2XN5C') throw new Error(`the field has ${id}`);
      },
      name: 'notifications-rebind',
      path: '/zh-TW/cht/about',
      rules: 'overflow',
    },
    {
      account: { profiles: [miko] },
      act: async (/** @type {Page} */ page) => {
        await openBell(page);
        await page.locator('.notification-state').waitFor();
      },
      name: 'notifications-empty',
      path: '/zh-TW/cht/about',
      rules: 'overflow',
    },
    {
      account: {
        answers: { 'GET /v1/me/notifications': { abort: true } },
        profiles: [miko],
        unread: 1,
      },
      act: async (/** @type {Page} */ page) => {
        await openBell(page);
        await page.locator('.notification-state[role="alert"]').waitFor();
        if (!(await page.locator('.site-notifications__count').count()))
          throw new Error('unread notifications count as read');
      },
      name: 'notifications-error',
      path: '/zh-TW/cht/about',
      rules: 'overflow',
    },
    {
      account: {
        answers: { 'GET /v1/me/notifications': { hold: true } },
        profiles: [miko],
      },
      act: async (/** @type {Page} */ page) => {
        await openBell(page);
        await page
          .locator(
            '.notification-panel .loading-state:not(.loading-state--waiting)',
          )
          .waitFor();
      },
      name: 'notifications-loading',
      path: '/zh-TW/cht/about',
      rules: 'overflow',
    },
  ].map((scenario) => ({ widths, ...scenario }));

  /** The states drawn in dark mode too. */
  const dark = new Set([
    'account',
    'account-loading',
    'account-menu',
    'account-pending',
    'account-sync-busy',
    'bind-code',
    'bind-id-error',
    'delete-running',
    'login',
    'notifications',
    'unlink-failed',
  ]);
  return [
    ...scenarios,
    ...scenarios
      .filter(({ name }) => dark.has(name))
      .map((scenario) => ({
        ...scenario,
        design: scenario.design && `${scenario.design}Dark`,
        name: `${scenario.name}-dark`,
        phoneDesign: undefined,
        scheme: /** @type {const} */ ('dark'),
        widths,
      })),
  ];
}
