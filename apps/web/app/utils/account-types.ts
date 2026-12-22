// The responses of account-api (docs/architecture.md, "Accounts"). Times are
// ISO 8601 UTC strings; member ids are the ones of the game data API.

export interface AccountUser {
  defaultProfile: null | {
    level: number;
    linkId: string;
    name: string;
    oshiId: null | string;
  };
  /** The Google account's name, or a nickname the site gave. */
  displayName: string;
  email: string;
  gameProfiles: { count: number; limit: number };
  id: string;
  loginMethods: { connectedAt: string; email: string; provider: 'google' }[];
  unreadNotifications: number;
}

/** `GET /v1/me` */
export interface MeResponse {
  user: AccountUser | null;
}

/** A game account linked to the site account. */
export interface GameProfile {
  isDefault: boolean;
  level: number;
  linkId: string;
  name: string;
  oshiId: null | string;
  playerId: string;
  /** Older than 6 hours and queued for a refresh in the background. */
  refreshing: boolean;
  /** When a manual sync works again; null while one is allowed. */
  syncAvailableAt: null | string;
  /** When the data shown was read from the game. */
  syncedAt: string;
  /** The last attempt to update failed, so the data shown is older. */
  syncFailed: boolean;
}

/** A link whose verification code has not expired. */
export interface PendingBinding {
  code: string;
  expiresAt: string;
  level: number;
  name: string;
  oshiId: null | string;
  playerId: string;
}

/** `GET /v1/me/game-profiles`: the default first, then the oldest link first. */
export interface GameProfilesResponse {
  /** False while the game can't be reached: no sync and no linking. */
  gameAvailable: boolean;
  limit: number;
  pending: PendingBinding[];
  profiles: GameProfile[];
}

export interface GamePlayer {
  level: number;
  name: string;
  oshiId: null | string;
  playerId: string;
  /** The status text on the player's in-game profile. */
  status: string;
}

/** `POST /v1/me/game-profiles/lookup` */
export interface LookupResponse {
  boundTo: 'other' | 'self' | null;
  player: GamePlayer;
}

/** `POST /v1/me/game-profiles/verify` and `…/{linkId}/sync` */
export interface ProfileResponse {
  profile: GameProfile;
}

/** `PUT /v1/me/game-profiles/default` and `DELETE …/{linkId}` */
export interface DefaultResponse {
  defaultLinkId: null | string;
}

export interface AccountNotification {
  createdAt: string;
  data: { name: string; playerId: string };
  id: string;
  /** Whether it had been read before this response, which marks it read. */
  read: boolean;
  /** The game account has been linked here again since. */
  rebound: boolean;
  type: 'game_profile_moved';
}

/** `GET /v1/me/notifications` */
export interface NotificationsResponse {
  nextCursor: null | string;
  notifications: AccountNotification[];
}

/** Every error of the API. */
export interface AccountErrorResponse {
  error: { code: string; message: string; retryAt?: string; status?: string };
}
