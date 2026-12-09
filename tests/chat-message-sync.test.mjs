import assert from "node:assert/strict";
import test from "node:test";
import { chatChannelKey, claimChatNotification, createChatReadFence, mergeChatMessages } from "../src/lib/chat/message-sync.mjs";

const chat={id:"chat-a"};
const message=(id,content=id)=>({id,content,created_at:`2026-11-21T12:00:0${id}Z`,user_id:"peer"});
test("initial snapshot does not discard a message received during the read",()=>{
  const fence=createChatReadFence(); fence.activate(chat);
  const ticket=fence.begin(chat);
  fence.record(chat,message("2"));
  assert.deepEqual(fence.reconcile(ticket,[message("1")],[message("2")]).map(m=>m.id),["1","2"]);
});
test("Realtime updates and deletes win against a stale read or late attachment hydration",()=>{
  const fence=createChatReadFence(); fence.activate(chat);
  const ticket=fence.begin(chat);
  fence.record(chat,message("1","edited")); fence.record(chat,{id:"2"},true);
  const snapshot=[message("1","stale"),message("2")];
  assert.deepEqual(fence.reconcile(ticket,snapshot,[]).map(m=>[m.id,m.content]),[["1","edited"]]);
  assert.deepEqual(fence.reconcile(ticket,snapshot,[message("2")]).map(m=>m.id),["1"]);
});
test("late response cannot overwrite another conversation, even after returning to the first",()=>{
  const fence=createChatReadFence(); fence.activate(chat);
  const ticket=fence.begin(chat);
  fence.activate({id:"chat-b"}); fence.activate(chat);
  assert.equal(fence.sameChannel(ticket),false);
  const current=[message("3")]; assert.equal(fence.reconcile(ticket,[message("1")],current),current);
});
test("a newer refresh invalidates old reads but does not invalidate the sender's channel",()=>{
  const fence=createChatReadFence(); fence.activate(chat);
  const send=fence.capture(), first=fence.begin(chat), second=fence.begin(chat);
  assert.equal(fence.current(first),false); assert.equal(fence.current(second),true);
  assert.equal(fence.sameChannel(send),true);
});
test("events from another channel cannot enter the current snapshot",()=>{
  const fence=createChatReadFence(); fence.activate(chat);
  const ticket=fence.begin(chat); fence.record({id:"chat-b"},message("2"));
  assert.deepEqual(fence.reconcile(ticket,[message("1")],[]).map(m=>m.id),["1"]);
  assert.notEqual(chatChannelKey(chat),chatChannelKey({...chat,isProject:true}));
});
test("background refresh preserves loaded history and deduplicates own sender attachment hydration",()=>{
  const fence=createChatReadFence(); fence.activate(chat); const ticket=fence.begin(chat);
  assert.deepEqual(fence.reconcile(ticket,[message("3"),message("4")],[message("1"),message("2"),message("3")],true).map(m=>m.id),["1","2","3","4"]);
  const merged=mergeChatMessages([message("1")],[{...message("1"),attachments:[{id:"attachment"}]}]);
  assert.equal(merged.length,1); assert.equal(merged[0].attachments[0].id,"attachment");
});
test("notification waits for attachment confirmation, fires once and excludes own messages",()=>{
  const seen=new Set(); const blank=message("1","");
  assert.equal(claimChatNotification(seen,"owner",blank),false);
  assert.equal(claimChatNotification(seen,"owner",message("space","  ")),false);
  assert.equal(claimChatNotification(seen,"owner",blank,true),true);
  assert.equal(claimChatNotification(seen,"owner",blank,true),false);
  assert.equal(claimChatNotification(seen,"peer",message("2")),false);
  assert.equal(claimChatNotification(seen,"owner",message("3")),true);
  assert.equal(claimChatNotification(seen,"owner",message("3")),false);
});
