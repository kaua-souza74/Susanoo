type Channel = { id: string; isProject?: boolean } | null;
type Message = { id: string; created_at?: string };
type Token = { key: string; sequence: number; revision: number; activation: number };
export function chatChannelKey(channel: Channel): string;
export function mergeChatMessages<T extends Message>(messages: T[], incoming: T[]): T[];
export function claimChatNotification(seen: Set<string>, userId: string, message: { id: string; user_id: string; content?: string }, attachmentReady?: boolean): boolean;
export function createChatReadFence(): {
  activate(channel: Channel): void;
  begin(channel: Channel): Token | null;
  current(token: Token): boolean;
  capture(): Token;
  sameChannel(token: Token): boolean;
  record(channel: Channel, message: Message, deleted?: boolean): void;
  reconcile<T extends Message>(token: Token, snapshot: T[], previous: T[], preserveOlder?: boolean): T[];
};
