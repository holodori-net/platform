import type { ApiTransport } from '@holodori-net/apis/transports';
import type { log as Log } from '@holodori/core';

import {
  HolodoriApi,
  HolodoriApiError,
  type HolodoriApiOptions,
  type ProfileGetUserProfileDetailResponse,
} from '@holodori-net/apis';

import type { GameContract } from './contract.ts';

import { type PlayerSnapshot, readProfile } from './profile.ts';

/** The game did not answer: maintenance, the network, or our account. */
export class GameUnavailable extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GameUnavailable';
  }
}

/** One game account that looks players up. */
export interface Bot {
  close: () => Promise<void>;
  name: string;
  /** Null when the game knows no such player; throws `GameUnavailable`. */
  profile: (playerId: string) => Promise<null | PlayerSnapshot>;
}

/** The part of a game API client that is used here. */
export interface GameApi {
  close: () => Promise<void> | void;
  home: { login: () => Promise<unknown> };
  profile: {
    getUserProfileDetail: (request: {
      publicUserId: string;
    }) => Promise<ProfileGetUserProfileDetailResponse>;
  };
}

export interface BotOptions {
  baseUrl: string;
  contract: () => Promise<GameContract>;
  createApi?: (
    options: HolodoriApiOptions,
    transport: ApiTransport,
  ) => Promise<GameApi>;
  createTransport: () => ApiTransport;
  /** The account. Never logged. */
  credential: string;
  log: typeof Log;
  name: string;
}

const TIMEOUT_MS = 8_000;
/** gRPC codes that say the game, not the request, has a problem. */
const GAME_TROUBLE = new Set([
  1, // cancelled
  4, // deadline exceeded
  8, // resource exhausted
  13, // internal
  14, // unavailable
  16, // unauthenticated
]);

const isNotFound = (error: unknown) =>
  error instanceof HolodoriApiError &&
  error.kind === 'grpc' &&
  (error.grpcStatus === 5 || /NOT_?FOUND/i.test(error.message));

/** How the game answers for a player ID nobody has; other causes share it. */
const isInvalidArgument = (error: unknown) =>
  error instanceof HolodoriApiError &&
  error.kind === 'grpc' &&
  error.grpcStatus === 3;

const describe = (error: unknown) =>
  error instanceof HolodoriApiError
    ? {
        grpcStatus: error.grpcStatus,
        httpStatus: error.httpStatus,
        kind: error.kind,
        phase: error.transportPhase,
        reason: error.message.slice(0, 200),
      }
    : { reason: String(error).slice(0, 200) };

/**
 * Signs in on first use and stays signed in. The game ends sessions on its
 * own (a new day, a new master or app version), so any refusal is tried once
 * more with a new session before it counts.
 */
export function createBot(options: BotOptions): Bot {
  const { log, name } = options;
  const createApi =
    options.createApi ??
    ((apiOptions, transport) => HolodoriApi.create(apiOptions, transport));

  interface Session {
    api: GameApi;
    close: () => Promise<void>;
  }
  interface Opening {
    opened: Promise<Session>;
    versionCode: number;
  }
  let session: Opening | undefined;

  async function signIn(contract: GameContract): Promise<Session> {
    const transport = options.createTransport();
    const closeTransport = async () => {
      await transport.close?.();
    };
    try {
      const api = await createApi(
        {
          apiSecret: contract.apiSecret,
          appVersion: contract.versionName,
          baseUrl: options.baseUrl,
          credential: options.credential,
          timeoutMs: TIMEOUT_MS,
        },
        transport,
      );
      await api.home.login();
      log('info', 'game account signed in', {
        appVersion: contract.versionName,
        bot: name,
      });
      return {
        api,
        close: async () => {
          await api.close();
          await closeTransport();
        },
      };
    } catch (error) {
      await closeTransport();
      throw error;
    }
  }

  /** Forgets a session; calls still using it get the time to finish. */
  function drop(old: Opening): void {
    if (session === old) session = undefined;
    setTimeout(() => {
      old.opened.then((value) => value.close()).catch(() => undefined);
    }, TIMEOUT_MS).unref();
  }

  async function open(): Promise<Opening> {
    const contract = await options.contract();
    if (session && session.versionCode !== contract.versionCode) drop(session);
    session ??= {
      opened: signIn(contract),
      versionCode: contract.versionCode,
    };
    return session;
  }

  /** Whether the game still accepts a session. */
  const works = ({ api }: Session) =>
    api.home.login().then(
      () => true,
      () => false,
    );

  async function profile(playerId: string): Promise<null | PlayerSnapshot> {
    for (let attempt = 1; ; attempt += 1) {
      let used: Session | undefined;
      let current: Opening | undefined;
      try {
        current = await open();
        used = await current.opened;
        return readProfile(
          await used.api.profile.getUserProfileDetail({
            publicUserId: playerId,
          }),
        );
      } catch (error) {
        if (used && isNotFound(error)) return null;
        // A session that still works leaves only the player ID to refuse:
        // a mistyped ID must not cost a new sign-in.
        if (used && isInvalidArgument(error) && (await works(used)))
          return null;
        log('warn', 'the game refused a call', {
          attempt,
          bot: name,
          step: used ? 'profile' : 'sign-in',
          ...describe(error),
        });
        if (current) drop(current);
        if (used && attempt === 1) continue;
        // The game answered twice, with new sessions, that it will not show
        // this player: nothing is wrong with the game itself.
        if (
          used &&
          error instanceof HolodoriApiError &&
          error.kind === 'grpc' &&
          !GAME_TROUBLE.has(error.grpcStatus ?? 14)
        )
          return null;
        throw new GameUnavailable(`${name}: the game cannot be reached`);
      }
    }
  }

  return {
    async close() {
      const current = session;
      session = undefined;
      const value = await current?.opened.catch(() => undefined);
      await value?.close();
    },
    name,
    profile,
  };
}
