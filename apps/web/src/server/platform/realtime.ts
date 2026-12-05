/**
 * Supabase Realtime topics (private broadcast channels). Clients subscribe to
 * the topics their session may read (enforced by Realtime authorization in
 * `supabase/`); the server publishes through the outbox.
 */
export const topic = {
  /** Everything addressed to one user: payment status, offers, chat badges. */
  user: (userId: string) => `user:${userId}`,
  booking: (bookingId: string) => `booking:${bookingId}`,
  /** New messages in a chat (participants only). */
  conversation: (conversationId: string) => `conversation:${conversationId}`,
  /** Admin dashboards (dispatch board, SOS, payouts queue). */
  staff: (board: string) => `staff:${board}`,
} as const;
