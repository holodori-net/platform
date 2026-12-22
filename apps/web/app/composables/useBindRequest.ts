import type { PendingBinding } from '~/utils/account-types';

/** What the linking dialog opens with. */
export interface BindRequest {
  /** A link that waits for its code: the dialog opens at the check. */
  pending?: PendingBinding;
  /** Filled in for a game account that moved away. */
  playerId?: string;
}

/** The linking dialog, which the account page shows: null while closed. */
export function useBindRequest() {
  return useState<BindRequest | null>('bind-request', () => null);
}
