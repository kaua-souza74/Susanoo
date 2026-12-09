import type { SupabaseClient } from "@supabase/supabase-js";
export interface VisibleNotification { id: string; title: string; content: string; type: string; read: boolean; user_id: string | null; created_at: string }
export const NOTIFICATION_FIELDS: string;
export function loadVisibleNotifications(client: SupabaseClient, userId: string): Promise<VisibleNotification[]>;
export function markOwnNotificationRead(client: SupabaseClient, userId: string, id: string): Promise<void>;
