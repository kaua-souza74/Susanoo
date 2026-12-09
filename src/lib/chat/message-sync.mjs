export function chatChannelKey(channel) {
  return channel ? `${channel.isProject ? "project" : "chat"}:${channel.id}` : "";
}

export function mergeChatMessages(messages, incoming) {
  const byId = new Map(messages.map(message => [message.id, message]));
  for (const message of incoming) byId.set(message.id, { ...byId.get(message.id), ...message });
  return [...byId.values()].sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)) || a.id.localeCompare(b.id));
}

export function claimChatNotification(seen, userId, message, attachmentReady = false) {
  if (message.user_id === userId || seen.has(message.id) || (!message.content?.trim() && !attachmentReady)) return false;
  seen.add(message.id);
  if (seen.size > 1000) seen.delete(seen.values().next().value);
  return true;
}

// Prevent late reads from replacing another conversation or losing Realtime events.
export function createChatReadFence() {
  let key = "", sequence = 0, revision = 0, activation = 0;
  const events = new Map();
  const current = token => token.key === key && token.sequence === sequence;
  return {
    activate(channel) {
      const next = chatChannelKey(channel);
      if (next !== key) { key = next; sequence++; activation++; events.clear(); }
    },
    begin(channel) {
      if (chatChannelKey(channel) !== key) return null;
      events.clear();
      return { key, sequence: ++sequence, revision, activation };
    },
    current,
    capture() { return { key, sequence, revision, activation }; },
    sameChannel(token) { return token.key === key && token.activation === activation; },
    record(channel, message, deleted = false) {
      if (chatChannelKey(channel) !== key) return;
      events.set(message.id, { message, deleted, revision: ++revision });
    },
    reconcile(token, snapshot, previous, preserveOlder = false) {
      if (!current(token)) return previous;
      const previousById = new Map(previous.map(message => [message.id, message]));
      const rows = new Map(snapshot.map(message => [message.id, { ...previousById.get(message.id), ...message }]));
      if (preserveOlder && snapshot.length) {
        const oldest = mergeChatMessages([], snapshot)[0];
        for (const message of previous) {
          if (String(message.created_at) < String(oldest.created_at)
            || (message.created_at === oldest.created_at && message.id < oldest.id)) rows.set(message.id, message);
        }
      }
      for (const event of events.values()) {
        if (event.revision <= token.revision) continue;
        if (event.deleted) rows.delete(event.message.id);
        else rows.set(event.message.id, { ...previousById.get(event.message.id), ...rows.get(event.message.id), ...event.message });
      }
      return mergeChatMessages([], [...rows.values()]);
    },
  };
}
