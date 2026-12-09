export const NOTIFICATION_FIELDS = "id,title,content,type,read,user_id,created_at";
export async function loadVisibleNotifications(client, userId) {
  const { data, error } = await client.from("notifications").select(NOTIFICATION_FIELDS)
    .or(`user_id.is.null,user_id.eq.${userId}`).eq("read", false).order("created_at", { ascending: false });
  if (error) throw new Error("Não foi possível carregar as notificações.");
  return (data ?? []).filter(row => row.user_id === null || row.user_id === userId);
}
export async function markOwnNotificationRead(client, userId, id) {
  const { data, error } = await client.from("notifications").update({ read: true })
    .eq("id", id).eq("user_id", userId).select("id").maybeSingle();
  if (error || data?.id !== id) throw new Error("Não foi possível marcar esta notificação como lida.");
}
