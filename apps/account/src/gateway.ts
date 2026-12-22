import type {
  GatewayPlayer,
  GatewayPlayerFull,
  PlayerLookupRequest,
  PlayerLookupResponse,
  PlayersBatchRequest,
  PlayersBatchResponse,
  PlayersRefreshRequest,
} from '@holodori/server-kit';

import { HttpError } from '@holodori/server-kit';

/** The game-gateway, the only service that talks to the game and stores its data. */
export interface GameGateway {
  /** Stored data of these players, and whether the game can be reached. */
  batch: (playerIds: string[]) => Promise<PlayersBatchResponse>;
  /** Everything stored about these players, history included. */
  batchFull: (
    playerIds: string[],
  ) => Promise<PlayersBatchResponse<GatewayPlayerFull>>;
  /** Reads a player from the game now; throws the error the browser gets. */
  lookup: (playerId: string, userKey: string) => Promise<GatewayPlayer>;
  /** Asks for these players to be updated soon. */
  refresh: (playerIds: string[]) => Promise<void>;
}

/** Whether a failed use of the game was our or the game's fault, not an answer. */
export const isGameFailure = (error: unknown): boolean =>
  !(error instanceof HttpError) || error.status === 503;

const unavailable = () =>
  new HttpError(503, 'game_unavailable', 'the game cannot be reached now');

export function createGateway(options: {
  baseUrl: string;
  fetch?: typeof fetch;
  token: string;
}): GameGateway {
  const request = options.fetch ?? fetch;
  async function post<T>(
    path: string,
    body: unknown,
    timeoutMs: number,
  ): Promise<T> {
    let response: Response;
    try {
      response = await request(
        `${options.baseUrl}/internal/v1/players/${path}`,
        {
          body: JSON.stringify(body),
          headers: {
            Authorization: `Bearer ${options.token}`,
            'Content-Type': 'application/json',
          },
          method: 'POST',
          signal: AbortSignal.timeout(timeoutMs),
        },
      );
    } catch {
      throw unavailable();
    }
    if (response.status === 404)
      throw new HttpError(404, 'player_not_found', 'no player has this ID');
    if (!response.ok) {
      const { error } = (await response.json().catch(() => ({}))) as {
        error?: { code?: string };
      };
      if (error?.code === 'game_busy')
        throw new HttpError(503, 'game_busy', 'too many lookups right now');
      if (error?.code === 'game_unavailable') throw unavailable();
      throw new Error(
        `the game-gateway answered ${response.status} ${error?.code ?? ''}`,
      );
    }
    return (response.status === 202 ? undefined : await response.json()) as T;
  }
  return {
    batch: (playerIds) =>
      post<PlayersBatchResponse>(
        'batch',
        { playerIds } satisfies PlayersBatchRequest,
        5_000,
      ),
    batchFull: (playerIds) =>
      post<PlayersBatchResponse<GatewayPlayerFull>>(
        'batch',
        { full: true, playerIds } satisfies PlayersBatchRequest,
        15_000,
      ),
    // 10 s in the queue at most, then the call itself.
    lookup: async (playerId, userKey) =>
      (
        await post<PlayerLookupResponse>(
          'lookup',
          { playerId, userKey } satisfies PlayerLookupRequest,
          30_000,
        )
      ).player,
    refresh: (playerIds) =>
      post<void>(
        'refresh',
        { playerIds } satisfies PlayersRefreshRequest,
        5_000,
      ),
  };
}
