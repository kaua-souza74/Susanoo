"use client";
import { RichText } from "@/components/chat/RichText";
import { ProgressiveImage } from "@/components/ui/progressive-image";
import { useEffect, useState, useRef } from "react";
import { supabase } from "@/lib/supabase";
import { isAdminUserId, isUserAdmin } from "@/lib/admin/access";
import { legacyChatImageUrl, parseLegacyChatImages } from "@/lib/chat/legacy-images";
import {
    ArrowUp,
    Search,
    Users,
    Phone,
    Video,
    MoreHorizontal,
    Hash,
    Plus,
    PlusCircle,
    Settings,
    Pin,
    X,
    Paperclip,
    CornerUpLeft,
    Trash2,
    Pencil,
    FileText,
    UserCircle,
    PlusSquare,
    Edit3,
    ArrowLeft,
    Loader2
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { playNotificationSound } from "@/lib/utils";
import { CHAT_ATTACHMENT_MAX_COUNT, validateChatAttachmentBatch } from "@/lib/chat/attachment-validation.mjs";
import { createMessageWithPrivateAttachments, loadMessageAttachments, type SecureAttachment } from "@/lib/chat/attachments-client";
import { ChatNotificationSettings } from "@/components/chat/ChatNotificationSettings";
import { SupportAvatarSettings } from "@/components/chat/SupportAvatarSettings";
import { PrivateAttachmentImage } from "@/components/chat/PrivateAttachmentImage";
import { chatChannelKey, claimChatNotification, createChatReadFence, mergeChatMessages } from "@/lib/chat/message-sync.mjs";
import { PageSkeleton } from "@/components/ui/skeleton";

const READ_ONLY_DEVELOPMENT =
    process.env.NODE_ENV === 'development' &&
    process.env.NEXT_PUBLIC_SUSANOO_DEV_READ_ONLY === 'true';

type Message = {
    id: string;
    chat_id?: string | null;
    project_id?: string | null;
    content: string;
    created_at: string;
    user_id: string;
    sender_name?: string;
    attachments?: SecureAttachment[];
};

const parseReply = (content: string) => {
    if (content && content.startsWith("[REPLY:")) {
        const match = content.match(/^\[REPLY:([^|]+)\|([\s\S]*?)\]([\s\S]*)$/);
        if (match) {
            return {
                isReply: true,
                replyToName: match[1],
                replyToContent: match[2],
                actualContent: match[3]
            };
        }
    }
    return { isReply: false, replyToName: "", replyToContent: "", actualContent: content || "" };
};

export default function AdminTeamsChat() {
   const [user, setUser] = useState<any>(null);
   const [adminProfile, setAdminProfile] = useState<any>(null);
   const [channels, setChannels] = useState<any[]>([]);
   const [activeChannel, setActiveChannel] = useState<any>(null);
   const [messages, setMessages] = useState<Message[]>([]);
   const [initialLoading, setInitialLoading] = useState(true);
   const [content, setContent] = useState("");
   const [searchTerm, setSearchTerm] = useState("");
   const [replyingTo, setReplyingTo] = useState<Message | null>(null);
   const [editingMessage, setEditingMessage] = useState<Message | null>(null);
   const [messageToDelete, setMessageToDelete] = useState<Message | null>(null);
   const [messageDeleteLoading, setMessageDeleteLoading] = useState(false);
   const [sendError, setSendError] = useState<string | null>(null);
   const [sendingMessage, setSendingMessage] = useState(false);
   const sendingMessageRef = useRef(false);
   const uploadAbortRef = useRef<AbortController | null>(null);
   const [uploadProgress, setUploadProgress] = useState<number | null>(null);
   const [hasOlderMessages, setHasOlderMessages] = useState(false);
   const [loadingOlderMessages, setLoadingOlderMessages] = useState(false);
   const [unreadCounts, setUnreadCounts] = useState<Record<string, number>>({});
   const [pinnedChannelIds, setPinnedChannelIds] = useState<string[]>([]);
   const [profilesMapState, setProfilesMapState] = useState<Record<string, any>>({});
   const [lastActivityMapState, setLastActivityMapState] = useState<Record<string, number>>({});

   // Group CRUD State
   const [isModalOpen, setIsModalOpen] = useState(false);
   const [groupName, setGroupName] = useState("");
   const [isEditingChat, setIsEditingChat] = useState<any>(null);

   // Attachment Staging
   const [stagedFiles, setStagedFiles] = useState<File[]>([]);
   const [previews, setPreviews] = useState<string[]>([]);

    const messagesEndRef = useRef<HTMLDivElement>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const messageInputRef = useRef<HTMLTextAreaElement>(null);
    const channelsRef = useRef<any[]>([]);
    const activeChannelRef = useRef<any>(null);
    const readFence = useRef(createChatReadFence());
    const incomingMessage = useRef<(message: Message) => void>(() => {});
    const notifiedMessages = useRef(new Set<string>());
    const [realtimeStatus, setRealtimeStatus] = useState("CONNECTING");

   // Retorna o nome do staff de forma confiável
   const getMyName = (currentUser = user, currentProfile = adminProfile) => {
       // Prioridade 1: nome salvo na tabela profiles
       if (currentProfile?.name) return currentProfile.name;
       // Prioridade 2: mapeamento por email
       if (currentUser?.email) {
           const emailLower = currentUser.email.toLowerCase();
           if (emailLower === 'kauasesi156@gmail.com' || emailLower.startsWith('kaua')) return 'Kauã';
           if (emailLower === 'vinicius172321@gmail.com' || emailLower.startsWith('vinicius')) return 'Vinícius';
           if (emailLower.startsWith('davi')) return 'Davi';
           if (emailLower === 'limasilvallsss@gmail.com' || emailLower.startsWith('lucas')) return 'Lucas';
           // Prioridade 3: user_metadata ou parte do email
           return currentUser.user_metadata?.full_name || currentUser.user_metadata?.name || currentUser.email.split('@')[0];
       }
       return 'Staff';
    };

    useEffect(() => {
        channelsRef.current = channels;
    }, [channels]);

    useEffect(() => {
        activeChannelRef.current = activeChannel;
        readFence.current.activate(activeChannel);
    }, [activeChannel]);

   const lastMessageId = messages[messages.length - 1]?.id;
    useEffect(() => { messagesEndRef.current?.scrollIntoView({ behavior: "smooth" }); }, [lastMessageId]);

    useEffect(() => {
        const input = messageInputRef.current;
        if (!input) return;
        input.style.height = "0px";
        input.style.height = `${Math.min(128, Math.max(44, input.scrollHeight))}px`;
    }, [content]);


    // Listener global para mensagens em todos os canais (som pop, contador de não lidas, notificação nativa, fixar topo)
    useEffect(() => {
        if (!user) return;

        const receive = (newMsg: Message) => {
                if (!newMsg) return;

                const currentChannels = channelsRef.current;
                const currentActive = activeChannelRef.current;

                // Verificar se a mensagem pertence a algum dos nossos canais
                const targetChannelId = newMsg.project_id || newMsg.chat_id;
                if (!targetChannelId) return;
                const matchingChannel = currentChannels.find(c => c.id === targetChannelId);
                if (!matchingChannel) return;

                // Fixar conversa: move o canal imediatamente para o topo com a nova interação/notificação
                setLastActivityMapState(prev => ({ ...prev, [targetChannelId]: Date.now() }));

                const isActive = currentActive && currentActive.id === targetChannelId;
                const isAlertEnabled = localStorage.getItem("susanoo_chat_alerts") !== "false";
                const announce = (attachmentReady = false) => {
                    if (!claimChatNotification(notifiedMessages.current, user.id, newMsg, attachmentReady)) return;
                    if (!isActive) setUnreadCounts(prev => ({ ...prev, [targetChannelId]: (prev[targetChannelId] || 0) + 1 }));
                    if (isAlertEnabled) {
                        playNotificationSound();
                        if ("Notification" in window && Notification.permission === "granted") {
                            try { new Notification(matchingChannel.name || "Nova mensagem no SUSANOO", { body: newMsg.content || "Enviou uma imagem" }); } catch { /* Browser notifications may be unavailable even with permission. */ }
                        }
                    }
                };

                if (isActive) {
                    readFence.current.record(currentActive, newMsg);
                    setMessages(prev => mergeChatMessages(prev, [newMsg]));
                }
                if (newMsg.content) announce();
                const hydrationTicket = readFence.current.capture();
                void loadMessageAttachments(supabase, [newMsg]).then(map => {
                    const attachments = map.get(newMsg.id) ?? [];
                    if (readFence.current.current(hydrationTicket) && isActive) {
                        setMessages(prev => prev.map(message => message.id === newMsg.id ? { ...message, attachments } : message));
                    }
                    if (attachments.length && !newMsg.content) announce(true);
                }).catch(error => { if (isActive) setSendError(error instanceof Error ? error.message : "Falha ao carregar anexo novo."); });
        };
        incomingMessage.current = receive;
        const refresh = () => { const current = activeChannelRef.current; if (current && document.visibilityState === "visible") void loadMessages(current); };
        const recovery = window.setInterval(refresh, 15000);
        window.addEventListener("focus", refresh);
        const globalCh = supabase.channel('global-chat-admin-listener')
            .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, (payload: any) => receive(payload.new))
            .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'messages' }, (payload: any) => {
                const updatedMessage = payload.new as Message | undefined;
                if (!updatedMessage?.id) return;
                if (chatChannelKey({ id: updatedMessage.project_id || updatedMessage.chat_id || "", isProject: Boolean(updatedMessage.project_id) }) !== chatChannelKey(activeChannelRef.current)) return;
                readFence.current.record(activeChannelRef.current, updatedMessage);
                setMessages(prev => prev.map(message => message.id === updatedMessage.id ? { ...message, ...updatedMessage } : message));
            })
            .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'messages' }, (payload: any) => {
                const deletedId = payload.old?.id as string | undefined;
                if (!deletedId) return;
                readFence.current.record(activeChannelRef.current, { id: deletedId }, true);
                setMessages(prev => prev.filter(message => message.id !== deletedId));
            })
            .subscribe(status => { setRealtimeStatus(status); if (status === "SUBSCRIBED") refresh(); });

        return () => { incomingMessage.current = () => {}; window.clearInterval(recovery); window.removeEventListener("focus", refresh); supabase.removeChannel(globalCh); };
    }, [user]);

    useEffect(() => {
        if (!user) return;
        const channel = supabase.channel(`admin-private-attachments-${user.id}-${crypto.randomUUID()}`)
            .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'message_attachments' }, (payload) => {
                const current = activeChannelRef.current;
                if (current) void loadMessages(current);
                const id = payload.new?.message_id;
                if (id) void supabase.from("messages").select("*").eq("id", id).maybeSingle().then(({ data }) => { if (data) incomingMessage.current(data); });
            }).subscribe();
        return () => { supabase.removeChannel(channel); };
    }, [user]);


   const togglePinChannel = (channelId: string) => {
       setPinnedChannelIds(prev => {
           const next = prev.includes(channelId)
               ? prev.filter(id => id !== channelId)
               : [channelId, ...prev];
           if (typeof window !== "undefined" && user?.id) {
               localStorage.setItem(`susanoo_pinned_chats_${user.id}`, JSON.stringify(next));
           }
           return next;
       });
   };

   async function closeSupportCall() {
       const channel = activeChannelRef.current;
       const { data: { session } } = await supabase.auth.getSession();
       if (!channel || !session) return;
       setSendError(null);
       const response = await fetch('/api/chat/support-call', {
           method: 'DELETE',
           headers: { authorization: `Bearer ${session.access_token}`, 'content-type': 'application/json' },
           body: JSON.stringify(channel.isProject ? { project_id: channel.id } : { chat_id: channel.id }),
       }).catch(() => null);
       if (!response?.ok) { setSendError('Não foi possível encerrar o chamado. Tente de novo.'); return; }
       setChannels(prev => prev.filter(c => c.id !== channel.id));
       setMessages([]);
       setActiveChannel(null);
   }

   async function fetchData() {
       const { data: { session } } = await supabase.auth.getSession();
       if (!session || !isUserAdmin(session.user)) {
           window.location.href = '/chat';
           return;
       }
       if (session) {
           setUser(session.user);

           // Carregar fixados persistidos do usuário
           if (typeof window !== "undefined") {
               const saved = localStorage.getItem(`susanoo_pinned_chats_${session.user.id}`);
               if (saved) {
                   try { setPinnedChannelIds(JSON.parse(saved)); } catch(e) {}
               }
           }

           // Buscar perfil do admin para ter o nome certo
           const { data: prof } = await supabase
               .from('profiles')
               .select('*')
               .eq('id', session.user.id)
               .single();

           // Verificar se o usuário tem permissão de admin ou staff
           if (!isUserAdmin(session.user)) {
               window.location.href = '/chat';
               return;
           }

           if (prof && prof.name) {
               setAdminProfile(prof);
           } else {
               // Se não tem nome, derivar do email e salvar para uso futuro
               const emailLower = session.user.email?.toLowerCase() || '';
               let derivedName = 'Staff';
               if (emailLower === 'kauasesi156@gmail.com' || emailLower.startsWith('kaua')) derivedName = 'Kauã';
               else if (emailLower === 'vinicius172321@gmail.com' || emailLower.startsWith('vinicius')) derivedName = 'Vinícius';
               else if (emailLower.startsWith('davi')) derivedName = 'Davi';
               else if (emailLower === 'limasilvallsss@gmail.com' || emailLower.startsWith('lucas')) derivedName = 'Lucas';
               else derivedName = session.user.user_metadata?.full_name || session.user.user_metadata?.name || emailLower.split('@')[0];

               if (!READ_ONLY_DEVELOPMENT) {
                   await supabase.from('profiles').upsert({
                       id: session.user.id,
                       name: derivedName,
                       updated_at: new Date().toISOString()
                   });
               }
               setAdminProfile({ ...prof, name: derivedName });
           }
       }

       const [projectResponse, chatResponse] = await Promise.all([
           fetch('/api/admin/projects', { cache: 'no-store' }),
           fetch('/api/admin/chat', { cache: 'no-store' }),
       ]);
       const projectResult = await projectResponse.json();
       const chatResult = await chatResponse.json();
       if (!projectResponse.ok || !chatResponse.ok) throw new Error(projectResult.error || chatResult.error || 'Não foi possível carregar os canais.');
       const calls: { chat_id: string | null; project_id: string | null; reason: string | null }[] = chatResult.calls ?? [];
       // Projeto com desenvolvedor é conversa particular: só aparece aqui se alguém chamou a Susanoo.
       const projs = (projectResult.projects as { id: string; name: string; cover_url: string | null; developer_id: string | null }[])
           .filter(p => !p.developer_id || p.developer_id === session.user.id || calls.some(call => call.project_id === p.id));
       const custChats: { id: string; name: string; type: string; user_id: string | null; participants: string[] | null }[] = chatResult.chats;

       const myUserId = session.user.id;
       const filteredCustChats = (custChats || []).filter(c => {
           // DM: só se o admin participa ou se alguém da conversa chamou a Susanoo
           if (c.type === 'dm') {
               return c.user_id === myUserId || c.participants?.includes(myUserId) || calls.some(call => call.chat_id === c.id);
           }
           // Mostrar grupos e canais de suporte no admin
           return c.type === 'group' || c.type === 'support';
       });

       // Buscar perfis das pessoas associadas aos chats com suas fotos de perfil (avatar_url)
       const userIdsToFetch = new Set<string>();
       filteredCustChats.forEach(c => {
           if (c.user_id) userIdsToFetch.add(c.user_id);
           if (c.participants && Array.isArray(c.participants)) {
               c.participants.forEach((pid: string) => userIdsToFetch.add(pid));
           }
       });

       const profilesMap: Record<string, any> = {};
       if (userIdsToFetch.size > 0) {
           const { data: profiles, error } = await supabase.from('public_profiles').select('id, name, role, avatar_url').in('id', Array.from(userIdsToFetch));
           if (error) throw new Error('Não foi possível carregar os perfis públicos das conversas.');
           (profiles || []).forEach(p => { profilesMap[p.id] = p; });
       }
       setProfilesMapState(profilesMap);

       const all = [
           ...(projs || []).map(p => ({
               ...p,
               isProject: true,
               name: p.name,
               sub: p.developer_id ? 'Chamou a Susanoo' : 'Projeto',
               call: calls.find(call => call.project_id === p.id),
               avatar_url: p.cover_url || null
           })),
           ...filteredCustChats.map(c => {
               let name = c.name;
               let sub = 'Grupo HQ';
               let avatar_url = null;

               if (c.type === 'support') {
                   const clientProfile = c.user_id ? profilesMap[c.user_id] : null;
                   const clientName = clientProfile?.name || clientProfile?.email?.split('@')[0] || 'Cliente';
                   const clientRole = clientProfile?.role === 'developer' ? 'Dev' : 'Cliente';
                   name = `${clientName} (Suporte ${clientRole})`;
                   sub = 'Atendimento Suporte';
                   avatar_url = clientProfile?.avatar_url || null;
               } else if (c.type === 'dm') {
                   const otherId = c.participants?.find((pid: string) => pid !== myUserId);
                   const otherProf = otherId ? profilesMap[otherId] : null;
                   name = otherProf?.name || otherProf?.email?.split('@')[0] || c.name || 'Chat Privado';
                   const otherRole = otherProf?.role === 'developer' ? 'Desenvolvedor' : (otherProf?.role === 'admin' ? 'Administrador' : 'Cliente');
                   sub = `DM com ${otherRole}`;
                   avatar_url = otherProf?.avatar_url || null;
                   if (!c.participants?.includes(myUserId) && c.user_id !== myUserId) {
                       name = (c.participants ?? []).map((pid: string) => profilesMap[pid]?.name || 'Sem nome').join(' e ');
                       sub = 'Chamou a Susanoo';
                   }
               } else if (c.type === 'group') {
                   name = c.name;
                   sub = 'Grupo Staff';
               }

               return {
                   ...c,
                   isProject: false,
                   call: calls.find(call => call.chat_id === c.id),
                   name,
                   sub,
                   avatar_url
               };
           })
       ];

        // Buscar última atividade de cada canal para já vir ordenado por última mensagem/interação
        const channelIds = all.map(c => c.id);
        const lastActivityMap: Record<string, number> = {};
        if (channelIds.length > 0) {
            const { data: recentMsgs } = await supabase
                .from('messages')
                .select('chat_id, project_id, created_at')
                .or(`chat_id.in.(${channelIds.join(',')}),project_id.in.(${channelIds.join(',')})`)
                .order('created_at', { ascending: false });

            if (recentMsgs) {
                recentMsgs.forEach(m => {
                    const cid = m.chat_id || m.project_id;
                    if (cid && (!lastActivityMap[cid] || new Date(m.created_at).getTime() > lastActivityMap[cid])) {
                        lastActivityMap[cid] = new Date(m.created_at).getTime();
                    }
                });
            }
        }
        setLastActivityMapState(lastActivityMap);

        // Ordenar canais pela última atividade/interação
        all.sort((a, b) => {
            const timeA = lastActivityMap[a.id] || 0;
            const timeB = lastActivityMap[b.id] || 0;
            return timeB - timeA;
        });

        channelsRef.current = all;
        setChannels(all);

        const requestedChatId = new URLSearchParams(window.location.search).get("chatId");
        const requestedChannel = requestedChatId ? all.find(channel => channel.id === requestedChatId) : null;
        if (requestedChannel && !activeChannel) await handleSelectChannel(requestedChannel);
        else if (all.length > 0 && !activeChannel && window.matchMedia("(min-width: 768px)").matches) await handleSelectChannel(all[0]);
    }
   useEffect(() => {
       queueMicrotask(() => {
           void fetchData()
               .catch(error => setSendError(error instanceof Error ? error.message : 'Falha ao carregar os canais.'))
               .finally(() => setInitialLoading(false));
       });
   }, []);


    async function loadMessages(channel: any) {
        const ticket = readFence.current.begin(channel);
        if (!ticket) return;
        const field = channel.isProject ? 'project_id' : 'chat_id';
        const { data, error } = await supabase.from('messages').select('*').eq(field, channel.id)
            .order('created_at', { ascending: false }).order('id', { ascending: false }).limit(50);
        if (!readFence.current.current(ticket)) return;
        if (error) { setSendError(`Não foi possível carregar mensagens: ${error.message}`); return; }
        if (data) {
            setHasOlderMessages(data.length === 50);
            setMessages(previous => readFence.current.reconcile(ticket, data.slice().reverse() as Message[], previous, true));
            try {
                const attachmentMap = await loadMessageAttachments(supabase, data);
                if (!readFence.current.current(ticket)) return;
                setMessages(previous => readFence.current.reconcile(ticket, data.slice().reverse().map(message => ({ ...message, attachments: attachmentMap.get(message.id) ?? [] })) as Message[], previous, true));
            } catch (loadError) {
                if (!readFence.current.current(ticket)) return;
                setSendError(loadError instanceof Error ? loadError.message : "Falha ao carregar anexos privados.");
            }
        }
    };

   const loadOlderMessages = async () => {
        if (!activeChannel || !messages.length || loadingOlderMessages || !hasOlderMessages) return;
        const ticket = readFence.current.capture();
        setLoadingOlderMessages(true);
        try {
            const oldest = messages[0];
            const field = activeChannel.isProject ? 'project_id' : 'chat_id';
            const timestamp = oldest.created_at;
            const { data, error } = await supabase.from('messages').select('*').eq(field, activeChannel.id)
                .or(`created_at.lt.${timestamp},and(created_at.eq.${timestamp},id.lt.${oldest.id})`)
                .order('created_at', { ascending: false }).order('id', { ascending: false }).limit(50);
            if (!readFence.current.current(ticket)) return;
            if (error) throw new Error(`Não foi possível carregar mensagens anteriores: ${error.message}`);
            if (data) {
                setHasOlderMessages(data.length === 50);
                setMessages(previous => mergeChatMessages(data.slice().reverse() as Message[], previous));
                const attachmentMap = await loadMessageAttachments(supabase, data);
                if (!readFence.current.current(ticket)) return;
                setMessages(previous => previous.map(message => attachmentMap.has(message.id) ? { ...message, attachments: attachmentMap.get(message.id) } : message));
            }
        } catch (error) {
            if (readFence.current.sameChannel(ticket)) setSendError(error instanceof Error ? error.message : 'Falha ao carregar mensagens antigas.');
        } finally { if (readFence.current.sameChannel(ticket)) setLoadingOlderMessages(false); }
    };

    async function handleSelectChannel(channel: any) {
        activeChannelRef.current = channel;
        readFence.current.activate(channel);
        setLoadingOlderMessages(false);
        setActiveChannel(channel);
        setReplyingTo(null);
        setEditingMessage(null);
        setStagedFiles([]);
        setPreviews([]);

        setUnreadCounts(prev => ({
            ...prev,
            [channel.id]: 0
        }));

        await loadMessages(channel);
    };

    const handleCreateGroup = async () => {
        if (!groupName.trim()) return;

        if (isEditingChat) {
            const table = isEditingChat.isProject ? 'projects' : 'chats';
            const { error } = await supabase.from(table).update({ name: groupName }).eq('id', isEditingChat.id);
            if (!error) {
                setChannels(prev => prev.map(c => c.id === isEditingChat.id ? { ...c, name: groupName } : c));
                if (activeChannel?.id === isEditingChat.id) {
                    setActiveChannel((prev: any) => ({ ...prev, name: groupName }));
                }
                setIsEditingChat(null);
            }
        } else {
            const { data, error } = await supabase.from('chats').insert([{ name: groupName, type: 'group' }]).select().single();
            if (data) {
                const newChat = { ...data, isProject: false, name: groupName, sub: 'Grupo Staff' };
                setChannels(prev => [newChat, ...prev]);
                setPinnedChannelIds(prev => [newChat.id, ...prev]);
                await handleSelectChannel(newChat);
            }
        }
        setGroupName("");
        setIsModalOpen(false);
    };

    const handleDeleteChat = async (id: string) => {
        if (!confirm("Deseja realmente excluir este grupo?")) return;
        const { data: { session }, error: sessionError } = await supabase.auth.getSession();
        if (sessionError || !session?.access_token) { setSendError("Sessão expirada; entre novamente para excluir o grupo."); return; }
        try {
            const response = await fetch(`/api/admin/chat/${encodeURIComponent(id)}`, { method: "DELETE", headers: { authorization: `Bearer ${session.access_token}` } });
            const result = await response.json();
            if (!response.ok) throw new Error(result.error || "Falha ao excluir grupo.");
            setChannels(prev => prev.filter(c => c.id !== id));
            if (activeChannel?.id === id) {
                setActiveChannel(channels[0] || null);
            }
            if (result.cleanup_pending) setSendError("Grupo removido; alguns anexos foram enviados para limpeza posterior.");
        } catch (error) {
            setSendError(error instanceof Error ? error.message : "Não foi possível excluir o grupo.");
        }
    };

    const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const files = Array.from(e.target.files || []);
        e.target.value = '';
        if (!files.length) return;
        if (stagedFiles.length + files.length > CHAT_ATTACHMENT_MAX_COUNT) {
            setSendError('Até 4 imagens por mensagem.');
            return;
        }
        const result = await validateChatAttachmentBatch(files);
        const invalidIndex = result.errors.findIndex(Boolean);
        if (!result.valid) {
            setSendError(invalidIndex < 0 ? result.errors[0] ?? 'Anexo inválido.' : `${files[invalidIndex].name}: ${result.errors[invalidIndex]}`);
            return;
        }
        setSendError(null);
        setStagedFiles(prev => [...prev, ...files]);
        const newPreviews = files.map(file => URL.createObjectURL(file));
        setPreviews(prev => [...prev, ...newPreviews]);
    };

    const removeStagedFile = (index: number) => {
        setStagedFiles(prev => prev.filter((_, i) => i !== index));
        setPreviews(prev => {
            if (prev[index] !== 'file') URL.revokeObjectURL(prev[index]);
            return prev.filter((_, i) => i !== index);
        });
    };

    const handleSend = async (e: React.FormEvent) => {
        e.preventDefault();
        if ((!content.trim() && stagedFiles.length === 0) || !activeChannel || sendingMessage || sendingMessageRef.current) return;
        if (!user?.id) { setSendError('Sua sessão expirou. Entre novamente antes de enviar.'); return; }
        setSendError(null);

        const temp = content;
        const currentStaged = [...stagedFiles];
        setSendError(null);

        // ✅ Capturar o nome ANTES do upload assíncrono, passando os valores atuais
        // para evitar que o estado mude durante o processo
        const currentUser = user;
        const currentProfile = adminProfile;
        const staffName = `[STAFF] ${getMyName(currentUser, currentProfile)}`;

        if (editingMessage) {
            if (currentStaged.length) { setSendError("Remova os anexos antes de editar uma mensagem."); return; }
            const parsed = parseReply(editingMessage.content);
            const newContent = parsed.isReply ? `[REPLY:${parsed.replyToName}|${parsed.replyToContent}]${temp}` : temp;
            const { data: updatedMessage, error } = await supabase.from('messages').update({ content: newContent }).eq('id', editingMessage.id).select().single();
            if (error || !updatedMessage) { setSendError(error?.message || "Não foi possível editar a mensagem."); return; }
            setMessages(prev => prev.map(message => message.id === updatedMessage.id ? { ...message, ...updatedMessage } : message));
            setContent("");
            setEditingMessage(null);
            return;
        }

        let finalContent = temp;
        if (replyingTo) {
            const author = replyingTo.sender_name || 'Staff';
            let snippet = parseReply(replyingTo.content).actualContent;
            if (snippet.length > 50) snippet = snippet.substring(0, 50) + "...";
            finalContent = `[REPLY:${author}|${snippet}]${temp}`;
            setReplyingTo(null);
        }

        const basePayload = activeChannel.isProject
            ? { project_id: activeChannel.id }
            : { chat_id: activeChannel.id };
        const userId = user.id;
        const sendTicket = readFence.current.capture();

        sendingMessageRef.current = true;
        uploadAbortRef.current = new AbortController();
        setSendingMessage(true);
        try {
            const { message, attachments } = await createMessageWithPrivateAttachments(supabase, {
                ...basePayload, user_id: userId, content: finalContent, sender_name: staffName,
            }, currentStaged, {
                signal: uploadAbortRef.current.signal,
                onProgress: (fileIndex, loaded, total) => {
                    const totalBytes = currentStaged.reduce((sum, file) => sum + file.size, 0);
                    const priorBytes = currentStaged.slice(0, fileIndex).reduce((sum, file) => sum + file.size, 0);
                    setUploadProgress(totalBytes ? Math.round(((priorBytes + (loaded / total) * currentStaged[fileIndex].size) / totalBytes) * 100) : 0);
                },
            });
            if (!readFence.current.sameChannel(sendTicket)) return;
            readFence.current.record(activeChannelRef.current, { ...message, attachments });
            setMessages(prev => mergeChatMessages(prev, [{ ...message, attachments } as Message]));
            setContent(""); setStagedFiles([]); setPreviews([]); setReplyingTo(null);
        } catch (error) {
            setSendError(error instanceof Error ? error.message : "Não foi possível enviar a mensagem.");
        } finally {
            sendingMessageRef.current = false;
            uploadAbortRef.current = null;
            setUploadProgress(null);
            setSendingMessage(false);
        }

        // Ao enviar mensagem, fixar a conversa no topo
        if (activeChannel?.id) {
            setPinnedChannelIds(prev => [activeChannel.id, ...prev.filter(id => id !== activeChannel.id)]);
        }
    };

    const handleDeleteMessage = async () => {
        if (!messageToDelete) return;
        setMessageDeleteLoading(true);
        const deletedId = messageToDelete.id;
        const { data: { session }, error: sessionError } = await supabase.auth.getSession();
        if (sessionError || !session?.access_token) { setSendError("Sessão expirada; entre novamente para excluir."); setMessageDeleteLoading(false); return; }
        try {
            await fetch("/api/chat/attachments/delete-message", { method: "POST", headers: { authorization: `Bearer ${session.access_token}`, "content-type": "application/json" }, body: JSON.stringify({ message_id: deletedId }) }).then(async response => { const result = await response.json(); if (!response.ok) throw new Error(result.error || "Falha ao excluir mensagem."); });
            setMessages(prev => prev.filter(message => message.id !== deletedId));
            setMessageToDelete(null);
        } catch (error) {
            setSendError(error instanceof Error ? error.message : "Não foi possível excluir a mensagem.");
        }
        setMessageDeleteLoading(false);
    };

    if (initialLoading) return <PageSkeleton variant="admin-chat" />;

    return (
        <div className="chat-inbox-shell chat-inbox-admin-shell relative flex h-full min-w-0 flex-1 overflow-hidden bg-[#050505] font-sans text-white">

            <AnimatePresence>
                {messageToDelete && (
                    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 z-[120] flex items-center justify-center bg-black/80 p-5 backdrop-blur-md" role="dialog" aria-modal="true" aria-labelledby="admin-delete-message-title">
                        <motion.div initial={{ opacity: 0, y: 14, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 10, scale: 0.98 }} className="w-full max-w-sm rounded-[2rem] border border-red-500/20 bg-[#0a0a0a] p-7 shadow-2xl">
                            <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-2xl bg-red-500/10 text-red-500"><Trash2 className="h-6 w-6" /></div>
                            <h2 id="admin-delete-message-title" className="text-xl font-black">Excluir esta mensagem?</h2>
                            <p className="mt-2 text-sm leading-relaxed text-white/45">A mensagem será removida em tempo real para todos os participantes.</p>
                            <div className="mt-6 flex gap-3">
                                <button type="button" onClick={() => setMessageToDelete(null)} disabled={messageDeleteLoading} className="flex-1 rounded-xl border border-white/10 bg-white/5 py-3 text-xs font-black text-white/65 hover:bg-white/10">Cancelar</button>
                                <button type="button" onClick={handleDeleteMessage} disabled={messageDeleteLoading} className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-red-500 py-3 text-xs font-black text-white hover:bg-red-600 disabled:opacity-60">
                                    {messageDeleteLoading ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" /> : <Trash2 className="h-4 w-4" />} Excluir
                                </button>
                            </div>
                        </motion.div>
                    </motion.div>
                )}
                {isModalOpen && (
                    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 z-[100] flex items-center justify-center bg-black/80 p-4 backdrop-blur-md sm:p-6">
                         <div className="w-full max-w-sm rounded-[2rem] border border-[#222] bg-[#0a0a0a] p-6 sm:p-8">
                             <h2 className="text-xl font-black mb-6">{isEditingChat ? 'Editar Nome da Conversa' : 'Novo Grupo Staff'}</h2>
                             <input
                                 type="text" value={groupName} onChange={e => setGroupName(e.target.value)}
                                 placeholder="Nome do grupo ou conversa..."
                                 className="w-full bg-[#111] border border-[#222] p-4 rounded-xl outline-none mb-6 focus:border-accent"
                             />
                             <div className="flex gap-3">
                                 <button onClick={() => setIsModalOpen(false)} className="flex-1 bg-[#111] border border-[#222] py-4 rounded-xl font-bold">Cancelar</button>
                                 <button onClick={handleCreateGroup} className="flex-1 bg-white text-black py-4 rounded-xl font-black">{isEditingChat ? 'SALVAR' : 'CRIAR'}</button>
                             </div>
                         </div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* Sidebar */}
            <div className={`chat-inbox-sidebar ${activeChannel ? "hidden md:flex" : "flex"} h-full w-full shrink-0 flex-col border-r border-[#222] bg-[#0a0a0a] md:w-[300px]`}>
                <div className="chat-inbox-sidebar-head border-b border-[#222] p-4 sm:p-6">
                    <div className="flex justify-between items-center mb-5">
                         <h2 className="text-xl font-black text-white tracking-tighter flex items-center gap-3">
                             <Users className="w-5 h-5 text-accent"/> Equipes HQ
                         </h2>
                         {realtimeStatus !== "SUBSCRIBED" && <p role="status" className="mt-2 text-xs text-foreground/60">Reconectando. As mensagens também são atualizadas automaticamente.</p>}
                         <button onClick={() => { setIsEditingChat(null); setGroupName(""); setIsModalOpen(true); }} className="p-1 hover:bg-white/5 rounded-lg text-accent">
                             <PlusSquare className="w-5 h-5"/>
                         </button>
                    </div>
                    <SupportAvatarSettings />
                    <ChatNotificationSettings />
                    <div className="relative">
                        <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#444]"/>
                        <input
                            type="text" placeholder="Filtrar..."
                            value={searchTerm} onChange={e => setSearchTerm(e.target.value)}
                            className="w-full bg-[#111] border border-[#222] text-xs p-2.5 pl-9 rounded-xl outline-none"
                        />
                    </div>
                </div>
                <div className="chat-inbox-list flex-1 overflow-y-auto p-4 space-y-1.5 custom-scrollbar">
                     {[...channels]
                         .sort((a, b) => {
                             const aPinned = pinnedChannelIds.includes(a.id);
                             const bPinned = pinnedChannelIds.includes(b.id);
                             if (aPinned && !bPinned) return -1;
                             if (!aPinned && bPinned) return 1;
                             if (aPinned && bPinned) return pinnedChannelIds.indexOf(a.id) - pinnedChannelIds.indexOf(b.id);
                             const timeA = lastActivityMapState[a.id] || 0;
                             const timeB = lastActivityMapState[b.id] || 0;
                             return timeB - timeA;
                         })
                         .filter(c => c.name.toLowerCase().includes(searchTerm.toLowerCase())).map(c => {
                             const unreadCount = unreadCounts[c.id] || 0;
                             const isPinned = pinnedChannelIds.includes(c.id);
                             return (
                                 <div key={c.id} className="group relative flex items-center">
                                      <button
                                          onClick={() => handleSelectChannel(c)}
                                          className={`chat-inbox-conversation w-full flex items-center gap-3 p-3 rounded-xl cursor-pointer transition-all duration-200 hover:scale-[1.01] active:scale-[0.99] ${activeChannel?.id === c.id ? 'bg-accent/10 border border-accent/20 shadow-sm' : 'hover:bg-[#111] border border-transparent hover:shadow-sm'}`}
                                      >
                                          <div className={`w-10 h-10 rounded-xl flex items-center justify-center font-black text-sm transition-colors relative shrink-0 overflow-hidden ${activeChannel?.id === c.id ? 'bg-accent text-white shadow-lg shadow-accent/20' : 'bg-[#222] text-[#888] group-hover:bg-accent/20 group-hover:text-accent'}`}>
                                              {c.avatar_url ? (
                                                  <ProgressiveImage src={c.avatar_url} alt={c.name} className="w-full h-full object-cover" />
                                              ) : (
                                                  c.name.substring(0,2).toUpperCase()
                                              )}
                                          </div>
                                          <div className="flex flex-col items-start overflow-hidden flex-1 min-w-0 pr-14">
                                               <span className="text-sm font-bold text-white truncate w-full flex items-center justify-between gap-1.5">
                                                   <span className="truncate">{c.name}</span>
                                                   {unreadCount > 0 ? (
                                                       <span className="text-[10px] bg-red-600 text-white min-w-[20px] h-5 px-1.5 rounded-full font-black flex items-center justify-center shrink-0 shadow-md shadow-red-600/40 animate-pulse">
                                                           {unreadCount > 99 ? '99+' : unreadCount}
                                                       </span>
                                                   ) : (
                                                       isPinned && (
                                                           <span className="text-[8px] bg-accent/20 text-accent px-1.5 py-0.5 rounded font-black uppercase shrink-0 flex items-center gap-1">
                                                               <Pin className="w-2.5 h-2.5 fill-accent" /> Fixada
                                                           </span>
                                                       )
                                                   )}
                                               </span>
                                               <span className="text-[10px] text-[#555] font-black uppercase truncate">{c.isProject ? 'Software' : c.sub}</span>
                                          </div>
                                      </button>

                                      {/* Ações de Fixar e Editar no Hover */}
                                      <div className={`absolute right-2 ${isPinned ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'} flex items-center gap-1 bg-[#141414]/90 backdrop-blur-md p-1 rounded-lg border border-white/10 shadow-xl transition-all duration-200`}>
                                          <button
                                              onClick={(e) => {
                                                  e.stopPropagation();
                                                  togglePinChannel(c.id);
                                              }}
                                              className={`p-1.5 rounded-md transition-all cursor-pointer ${isPinned ? 'bg-accent/20 text-accent' : 'hover:bg-white/10 text-white/40 hover:text-white'}`}
                                              title={isPinned ? "Desafixar conversa" : "Fixar conversa no topo"}
                                          >
                                              <Pin className={`w-3.5 h-3.5 ${isPinned ? 'fill-accent' : ''}`}/>
                                          </button>
                                          <button
                                              onClick={(e) => {
                                                  e.stopPropagation();
                                                  setIsEditingChat(c);
                                                  setGroupName(c.name);
                                                  setIsModalOpen(true);
                                              }}
                                              className="p-1.5 hover:bg-white/10 rounded-md text-white/40 hover:text-white transition-colors cursor-pointer"
                                              title="Editar nome"
                                          >
                                              <Edit3 className="w-3.5 h-3.5"/>
                                          </button>
                                      </div>
                                 </div>
                             );
                         })}
                </div>
            </div>

           {/* Chat Main */}
           <div className={`chat-inbox-main ${activeChannel ? "flex" : "hidden md:flex"} h-full min-w-0 flex-1 flex-col bg-[#050505]`}>
               {activeChannel ? (
                   <>
                        <div className="chat-inbox-header flex items-center justify-between gap-2 border-b border-[#222] bg-[#0a0a0a]/80 p-3 backdrop-blur-xl sm:p-5">
                            <div className="flex min-w-0 items-center gap-2 sm:gap-3">
                                <button type="button" onClick={() => setActiveChannel(null)} aria-label="Voltar para conversas" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white/55 hover:bg-white/5 hover:text-white md:hidden">
                                    <ArrowLeft className="h-5 w-5" />
                                </button>
                               <div className="w-10 h-10 rounded-xl overflow-hidden bg-[#222] border border-[#333] flex items-center justify-center text-sm font-bold text-white shrink-0">
                                   {activeChannel.avatar_url ? (
                                       <ProgressiveImage src={activeChannel.avatar_url} alt={activeChannel.name} className="w-full h-full object-cover" />
                                   ) : (
                                       activeChannel.name?.substring(0, 2).toUpperCase()
                                   )}
                               </div>
                                <div className="min-w-0">
                                    <h1 className="truncate font-bold text-white">{activeChannel.name}</h1>
                                    <p className="truncate text-[10px] font-bold uppercase text-[#666]">{activeChannel.sub}</p>
                               </div>
                           </div>
                           <div className="flex gap-2">
                               <button
                                   onClick={() => togglePinChannel(activeChannel.id)}
                                   className={`p-2 rounded-xl border text-xs font-bold flex items-center gap-2 transition-all cursor-pointer ${pinnedChannelIds.includes(activeChannel.id) ? 'bg-accent/20 text-accent border-accent/30' : 'bg-[#111] text-white/60 hover:text-white border-[#222]'}`}
                               >
                                   <Pin className={`w-4 h-4 ${pinnedChannelIds.includes(activeChannel.id) ? 'fill-accent' : ''}`} />
                                    <span className="hidden sm:inline">{pinnedChannelIds.includes(activeChannel.id) ? 'Fixada' : 'Fixar'}</span>
                               </button>
                           </div>
                       </div>

                        {activeChannel.call && (
                            <div className="flex items-center justify-between gap-3 border-b border-[#222] bg-accent/10 px-4 py-2.5 text-[13px] text-white/80">
                                <p>Chamaram a Susanoo aqui.{activeChannel.call.reason ? ` Motivo: ${activeChannel.call.reason}` : ''} Quando resolver, encerre: a conversa volta a ser particular.</p>
                                <button type="button" onClick={() => void closeSupportCall()} className="h-8 shrink-0 rounded-lg px-3 ring-1 ring-white/20 hover:bg-white/10">Encerrar chamado</button>
                            </div>
                        )}

                        <div className="chat-inbox-stream custom-scrollbar flex flex-1 flex-col gap-5 overflow-y-auto p-3 sm:gap-8 sm:p-8">
                           {hasOlderMessages && <button type="button" disabled={loadingOlderMessages} onClick={loadOlderMessages} className="mx-auto rounded-lg border border-white/10 px-4 py-2 text-xs text-white/60 disabled:opacity-50">{loadingOlderMessages ? "Carregando…" : "Carregar mensagens anteriores"}</button>}
                           {messages.map((msg, idx) => {
                               const isStaff = isAdminUserId(msg.user_id) || (msg.user_id === user?.id && isUserAdmin(user));
                               const parsed = parseReply(msg.content);
                               const displayName = msg.sender_name?.replace(/^\[STAFF\]\s*/i, "") || "Cliente";
                               const authorAvatar = profilesMapState[msg.user_id]?.avatar_url;

                               return (
                                    <div key={msg.id} className={`flex w-full gap-2.5 sm:gap-4 ${isStaff ? 'flex-row-reverse' : 'flex-row'}`}>
                                       <div className={`w-10 h-10 rounded-full shrink-0 border flex items-center justify-center text-[10px] font-black uppercase overflow-hidden ${isStaff ? 'bg-accent border-accent/30 text-white shadow-[0_0_15px_rgba(var(--accent-rgb),0.3)]' : 'bg-[#111] border-[#222] text-[#555]'}`}>
                                           {isStaff ? (
                                               'HQ'
                                           ) : authorAvatar ? (
                                               <ProgressiveImage src={authorAvatar} alt={displayName} className="w-full h-full object-cover" />
                                           ) : (
                                               displayName[0] || '?'
                                           )}
                                       </div>

                                        <div className={`flex max-w-[82%] flex-col sm:max-w-[70%] ${isStaff ? 'items-end' : 'items-start'}`}>
                                           <span className={`text-[10px] font-black uppercase mb-2 tracking-widest flex items-center gap-2 ${isStaff ? 'text-accent' : 'text-[#444]'}`}>
                                               {isStaff && <div className="w-1.5 h-1.5 rounded-full bg-accent animate-pulse"></div>}
                                               {displayName}
                                           </span>
                                           <div className={`chat-inbox-bubble ${isStaff ? 'chat-inbox-bubble--mine' : 'chat-inbox-bubble--theirs'} p-4 rounded-2xl border ${isStaff ? 'bg-accent/10 border-accent/20 text-white' : 'bg-[#111] border-[#222] text-[#ccc]'}`}>
                                               {parsed.isReply && (
                                                   <div className="mb-3 p-2 bg-black/20 rounded-lg border-l-2 border-accent text-[11px] opacity-60">
                                                       <span className="font-black text-accent">{parsed.replyToName}</span>
                                                       <p className="italic truncate">{parsed.replyToContent}</p>
                                                   </div>
                                               )}
                                               {msg.attachments?.map(attachment => (
                                                   <div key={attachment.id} className="mb-3">
                                                       <PrivateAttachmentImage attachment={attachment} className="rounded-xl max-w-full max-h-72 object-cover" />
                                                   </div>
                                               ))}
                                               {(() => {
                                                   const { text: cleanText, inlineImages } = parseLegacyChatImages(parsed.actualContent);
                                                   const directImageUrl = legacyChatImageUrl(parsed.actualContent);
                                                   return (
                                                       <>
                                                           {inlineImages.map((img, i) => (
                                                               <div key={i} className="mb-3">
                                                                   <ProgressiveImage src={img.url} alt={img.name} referrerPolicy="no-referrer" onClick={() => window.open(img.url, "_blank", "noopener,noreferrer")} className="rounded-xl max-w-full max-h-72 object-cover cursor-pointer hover:scale-[1.02] transition-transform" />
                                                                   {img.name && img.name !== 'Imagem' && <p className="text-[10px] opacity-40 mt-1">{img.name}</p>}
                                                               </div>
                                                           ))}
                                                           {directImageUrl ? (
                                                               <ProgressiveImage src={directImageUrl} alt="Imagem" referrerPolicy="no-referrer" onClick={() => window.open(directImageUrl, "_blank", "noopener,noreferrer")} className="rounded-xl max-w-full max-h-72 object-cover cursor-pointer hover:scale-[1.02] transition-transform mb-2" />
                                                           ) : (
                                                               cleanText ? <div className="text-sm font-medium leading-relaxed whitespace-pre-wrap"><RichText text={cleanText} /></div> : null
                                                           )}
                                                       </>
                                                   );
                                               })()}
                                               <div className="mt-2 text-[8px] font-bold opacity-30 text-right">{new Date(msg.created_at).toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'})}</div>
                                            </div>
                                             <div className={`mt-1 flex gap-2 opacity-100 transition-opacity md:opacity-0 md:hover:opacity-100 ${isStaff ? 'flex-row-reverse' : ''}`}>
                                                <button onClick={() => setReplyingTo(msg)} className="text-[9px] font-black text-accent uppercase tracking-widest cursor-pointer">Responder</button>
                                                {isStaff && (
                                                    <button onClick={() => { setEditingMessage(msg); setContent(parseReply(msg.content).actualContent); }} className="text-[9px] font-black text-emerald-500 uppercase tracking-widest cursor-pointer hover:underline">Editar</button>
                                                )}
                                                <button onClick={() => setMessageToDelete(msg)} className="text-[9px] font-black text-red-500 uppercase tracking-widest cursor-pointer">Apagar</button>
                                            </div>
                                       </div>
                                   </div>
                               );
                           })}
                           <div ref={messagesEndRef} className="h-4"/>
                       </div>

                        <div className="border-t border-[#222] bg-[#0a0a0a] p-3 sm:p-6">
                            <div className="max-w-5xl mx-auto flex flex-col gap-3">
                                {editingMessage && (
                                    <div className="flex justify-between items-center px-4 py-2 bg-accent/20 rounded-xl border border-accent/30 text-xs font-bold text-white mb-1 animate-pulse">
                                        <span>Editando mensagem...</span>
                                        <button onClick={() => { setEditingMessage(null); setContent(""); }} className="text-red-400 hover:text-red-300 uppercase tracking-wider text-[10px] cursor-pointer">Cancelar</button>
                                    </div>
                                )}
                                {replyingTo && (
                                    <div className="flex justify-between items-center px-4 py-2 bg-white/5 rounded-xl border border-white/10 text-xs font-bold text-[#888] mb-1">
                                        <span>Respondendo a <strong className="text-white">{replyingTo.sender_name}</strong>...</span>
                                        <button onClick={() => setReplyingTo(null)} className="text-red-400 hover:text-red-300 uppercase tracking-wider text-[10px] cursor-pointer">Cancelar</button>
                                    </div>
                                )}
                               {sendingMessage && stagedFiles.length > 0 && <div className="flex items-center gap-2 text-[10px] text-white/50"><span>Upload {uploadProgress ?? 0}%</span><button type="button" onClick={() => uploadAbortRef.current?.abort()} className="text-red-400">Cancelar envio</button></div>}
                               {stagedFiles.length > 0 && (
                                   <div className="flex gap-3 overflow-x-auto pb-2 p-3 bg-[#111] rounded-2xl border border-[#222]">
                                       {previews.map((p, i) => (
                                           <div key={i} className="relative w-20 h-20 shrink-0 border border-[#333] rounded-xl overflow-hidden bg-black/50">
                                               {p === 'file' ? <div className="w-full h-full flex flex-col items-center justify-center gap-1"><FileText className="w-6 h-6 opacity-30"/></div> : <ProgressiveImage src={p} alt={`Prévia do arquivo anexado ${i + 1}`} className="w-full h-full object-cover" />}
                                               <button disabled={sendingMessage} onClick={() => removeStagedFile(i)} className="absolute top-1 right-1 bg-red-500 text-white rounded-full p-0.5 disabled:opacity-30"><X className="w-3 h-3"/></button>
                                           </div>
                                       ))}
                                   </div>
                               )}
                               {sendError && <p role="alert" className="rounded-xl border border-red-500/15 bg-red-500/5 px-3 py-2 text-xs text-red-400">{sendError}</p>}
                               <form onSubmit={handleSend} className="flex items-end gap-1.5 rounded-full border border-[#2c2d30] bg-[#111] p-1.5 shadow-[0_12px_34px_rgba(0,0,0,0.25)] transition-colors focus-within:border-accent/60 focus-within:ring-4 focus-within:ring-accent/10 sm:gap-2 sm:p-2">
                                   <label htmlFor="admin-chat-message" className="sr-only">Escreva sua mensagem</label>
                                   <button
                                       type="button"
                                       onClick={() => fileInputRef.current?.click()}
                                       disabled={sendingMessage || Boolean(editingMessage)}
                                       aria-label="Anexar imagens"
                                       title="Anexar imagens"
                                       className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-white/45 transition-colors hover:bg-white/5 hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-not-allowed disabled:opacity-35 sm:h-11 sm:w-11"
                                   >
                                       <Paperclip className="h-5 w-5" aria-hidden="true" />
                                   </button>
                                   <textarea
                                       id="admin-chat-message"
                                       ref={messageInputRef}
                                       rows={1}
                                       value={content}
                                       onChange={e => setContent(e.target.value)}
                                       placeholder={editingMessage ? "Editar mensagem..." : "Escreva uma mensagem..."}
                                       aria-describedby="admin-chat-composer-hint"
                                       className="max-h-32 min-h-11 min-w-0 flex-1 resize-none overflow-y-auto bg-transparent px-2 py-2.5 text-sm font-medium leading-relaxed text-white outline-none placeholder:text-white/30"
                                       onKeyDown={event => {
                                           if (event.key === "Enter" && !event.shiftKey) {
                                               event.preventDefault();
                                               event.currentTarget.form?.requestSubmit();
                                           }
                                       }}
                                   />
                                   <input type="file" accept="image/jpeg,image/png,image/webp" multiple hidden ref={fileInputRef} disabled={sendingMessage || Boolean(editingMessage)} onChange={handleFileSelect} />
                                   <button
                                       type="submit"
                                       disabled={sendingMessage || (!content.trim() && stagedFiles.length === 0)}
                                       aria-label={sendingMessage ? "Enviando mensagem" : "Enviar mensagem"}
                                       title={sendingMessage ? "Enviando mensagem" : "Enviar mensagem"}
                                       className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent text-white shadow-md shadow-accent/25 transition-all hover:brightness-110 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-[#111] disabled:cursor-not-allowed disabled:opacity-35 sm:h-11 sm:w-11"
                                   >
                                       {sendingMessage ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <ArrowUp className="h-5 w-5" aria-hidden="true" />}
                                   </button>
                               </form>
                               <div id="admin-chat-composer-hint" className="flex items-center justify-between gap-3 px-3 text-[10px] leading-4 text-white/35">
                                   <span className="min-w-0 truncate">Até 4 imagens · 5 MB cada · JPEG, PNG ou WebP</span>
                                   <span className="hidden shrink-0 sm:inline">Enter envia · Shift+Enter quebra a linha</span>
                               </div>
                           </div>
                       </div>
                   </>
               ) : (
                   <div className="flex-1 flex flex-col items-center justify-center opacity-20">
                       <Hash className="w-16 h-16 mb-4"/>
                       <p className="font-black uppercase tracking-widest text-xs">Selecione uma Unidade</p>
                   </div>
               )}
           </div>
       </div>
   );
}
