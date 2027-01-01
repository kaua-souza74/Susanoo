/* eslint-disable @typescript-eslint/no-explicit-any, react-hooks/set-state-in-effect, react-hooks/immutability, prefer-const */
"use client";
import { RichText, plainText } from "@/components/chat/RichText";
import { ProgressiveImage } from "@/components/ui/progressive-image";
import { PageSkeleton, Skeleton } from "@/components/ui/skeleton";
import { useEffect, useState, useRef, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { ArrowUp, Paperclip, X, FileText, UserRound, Loader2, Search, ShieldAlert, Pin, ArrowLeft, Trash2, AlertTriangle, MoreHorizontal, Check, CheckCheck, MessageSquare, BadgeCheck } from "lucide-react";
import { motion, AnimatePresence, MotionConfig } from "framer-motion";
import { playNotificationSound } from "@/lib/utils";
import { CHAT_ATTACHMENT_MAX_COUNT, validateChatAttachmentBatch } from "@/lib/chat/attachment-validation.mjs";
import { createMessageWithPrivateAttachments, loadMessageAttachments, type SecureAttachment } from "@/lib/chat/attachments-client";
import { SupportCallStrip } from "@/components/chat/SupportCallStrip";
import { ChatNotificationSettings } from "@/components/chat/ChatNotificationSettings";
import { PrivateAttachmentImage } from "@/components/chat/PrivateAttachmentImage";
import { chatChannelKey, claimChatNotification, createChatReadFence, mergeChatMessages } from "@/lib/chat/message-sync.mjs";
import { legacyChatImageUrl, parseLegacyChatImages } from "@/lib/chat/legacy-images";
import { isAdminUserId, isUserAdmin } from "@/lib/admin/access";
import { compressImageLosslessly } from "@/lib/images/compress-losslessly";
import { SUPPORT_DISPLAY_NAME } from "@/lib/branding/support-avatar";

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

type ChannelPreview = { text: string; mine: boolean };

const GROUP_WINDOW_MS = 5 * 60 * 1000;

function previewText(content: string | null | undefined) {
    const { text } = parseLegacyChatImages(content || "");
    const clean = plainText(legacyChatImageUrl(content || "") ? "" : text).replace(/\s+/g, " ").trim();
    return clean || "Imagem";
}

function isSameDay(a: Date, b: Date) {
    return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

/** "14:32" today, "Ontem", weekday this week, otherwise "12/03". */
function formatListTime(ts?: number) {
    if (!ts) return "";
    const date = new Date(ts);
    const now = new Date();
    if (isSameDay(date, now)) return date.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
    const yesterday = new Date(now); yesterday.setDate(now.getDate() - 1);
    if (isSameDay(date, yesterday)) return "Ontem";
    if (now.getTime() - ts < 6 * 24 * 60 * 60 * 1000) return date.toLocaleDateString("pt-BR", { weekday: "short" }).replace(".", "");
    return date.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
}

function formatDayLabel(date: Date) {
    const now = new Date();
    if (isSameDay(date, now)) return "Hoje";
    const yesterday = new Date(now); yesterday.setDate(now.getDate() - 1);
    if (isSameDay(date, yesterday)) return "Ontem";
    return date.toLocaleDateString("pt-BR", { day: "numeric", month: "long", year: date.getFullYear() === now.getFullYear() ? undefined : "numeric" });
}

function ChatPageContent() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const initDevId = searchParams.get('devId');
    const initDevName = searchParams.get('devName');
    const initChatId = searchParams.get('chatId');
    // Mensagem pronta vinda de outra tela (ex.: pedido de dados nas Configurações): só falta apertar Enter.
    const initMessage = (searchParams.get('message') ?? '').slice(0, 500);

    const [user, setUser] = useState<any>(null);
    const [profile, setProfile] = useState<any>(null);
    const [channels, setChannels] = useState<any[]>([]);
    const [activeChannel, setActiveChannel] = useState<any>(null);
    const [messages, setMessages] = useState<Message[]>([]);
    const [content, setContent] = useState(initMessage);
    const [loading, setLoading] = useState(true);
    const [showOnboarding, setShowOnboarding] = useState(false);
    const [newName, setNewName] = useState("");
    const [stagedFiles, setStagedFiles] = useState<File[]>([]);
    const [previews, setPreviews] = useState<string[]>([]);
    const [searchTerm, setSearchTerm] = useState("");
    const [unreadCounts, setUnreadCounts] = useState<Record<string, number>>({});
    const [pinnedChannelIds, setPinnedChannelIds] = useState<string[]>([]);
    const [profilesMapState, setProfilesMapState] = useState<Record<string, any>>({});
    const [lastActivityMapState, setLastActivityMapState] = useState<Record<string, number>>({});
    const [lastPreviewMap, setLastPreviewMap] = useState<Record<string, ChannelPreview>>({});
    const [headerMenuOpen, setHeaderMenuOpen] = useState(false);
    const [supportAvatar, setSupportAvatar] = useState<string | null>(null);

    useEffect(() => {
        fetch("/api/branding/support-avatar")
            .then(res => res.json())
            .then(data => setSupportAvatar(typeof data?.url === "string" ? data.url : null))
            .catch(() => {});
    }, []);
    const headerMenuRef = useRef<HTMLDivElement>(null);
    const [editingMessage, setEditingMessage] = useState<any | null>(null);
    const [messageToDelete, setMessageToDelete] = useState<Message | null>(null);
    const [showRemoveConversation, setShowRemoveConversation] = useState(false);
    const [destructiveActionLoading, setDestructiveActionLoading] = useState(false);
    const [attachmentError, setAttachmentError] = useState<string | null>(null);
    const [preparingImages, setPreparingImages] = useState(false);
    const preparingImagesRef = useRef(false);
    const [sendingMessage, setSendingMessage] = useState(false);
    const sendingMessageRef = useRef(false);
    const uploadAbortRef = useRef<AbortController | null>(null);
    const [hasOlderMessages, setHasOlderMessages] = useState(false);
    const [loadingOlderMessages, setLoadingOlderMessages] = useState(false);
    const [chatRefresh, setChatRefresh] = useState(0);
    const [startingConversation, setStartingConversation] = useState(false);

    const startConversation = async (kind: "support" | "dm", peer?: string) => {
        setStartingConversation(true); setAttachmentError(null);
        try {
            const { data, error } = await supabase.rpc("ensure_own_chat", { p_kind: kind, p_peer: peer ?? null });
            if (error || !data) throw new Error(error?.code === "PGRST202" ? "A criação segura de conversas depende do SQL de compatibilidade." : "Não foi possível iniciar esta conversa.");
            setChatRefresh(value => value + 1);
        } catch (error) { setAttachmentError(error instanceof Error ? error.message : "Não foi possível iniciar a conversa."); }
        finally { setStartingConversation(false); }
    };

    const messagesEndRef = useRef<HTMLDivElement>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const messageInputRef = useRef<HTMLTextAreaElement>(null);
    const channelsRef = useRef<any[]>([]);
    const activeChannelRef = useRef<any>(null);
    const readFence = useRef(createChatReadFence());
    const incomingMessage = useRef<(message: Message) => void>(() => {});
    const notifiedMessages = useRef(new Set<string>());
    const [realtimeStatus, setRealtimeStatus] = useState("CONNECTING");

    const getMyName = () => {
        if (profile?.name) return profile.name;
        if (user?.email) return user.email.split('@')[0];
        return 'Usuário';
    };

    useEffect(() => {
        channelsRef.current = channels;
    }, [channels]);

    useEffect(() => {
        activeChannelRef.current = activeChannel;
        readFence.current.activate(activeChannel);
    }, [activeChannel]);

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

    useEffect(() => {
        let mounted = true;
        const init = async () => {
          try {
            const { data: { session } } = await supabase.auth.getSession();
            if (!session) { router.push("/login"); return; }
            if (!mounted) return;
            setUser(session.user);

            // Carregar fixados do usuário do localStorage
            if (typeof window !== "undefined") {
                const saved = localStorage.getItem(`susanoo_pinned_chats_${session.user.id}`);
                if (saved) {
                    try { setPinnedChannelIds(JSON.parse(saved)); } catch(e) {}
                }
            }

            const { data: prof } = await supabase.from('profiles').select('*').eq('id', session.user.id).single();
            if (prof) {
                setProfile(prof);
                if (!prof.name) setShowOnboarding(true);
            } else {
                setShowOnboarding(true);
            }

            // Buscar todos os chats nos quais este usuário participa ou de suporte atrelados a ele
            const { data: allChatsData, error: chatsError } = await supabase.from('chats')
                .select('*')
                .contains('participants', [session.user.id]);

            const { data: oldSupportChats, error: ownedChatsError } = await supabase.from('chats')
                .select('*')
                .eq('user_id', session.user.id);
            if (chatsError || ownedChatsError) throw new Error("Não foi possível carregar suas conversas.");
            const { data: ownedProjects, error: projectsError } = await supabase.from('projects')
                .select('id,name,client_id,developer_id,cover_url')
                .or(`client_id.eq.${session.user.id},developer_id.eq.${session.user.id}`);
            if (projectsError) throw new Error("Não foi possível carregar as conversas dos seus projetos.");

            let allChats = [...(allChatsData || [])];
            (oldSupportChats || []).forEach(osc => {
                if (!allChats.find(c => c.id === osc.id)) {
                    allChats.push(osc);
                }
            });

            // Chat de Suporte Oficial (Tabela chats de type 'support')
            let supportChannel = allChats.find(c => c.type === 'support');
            if (!supportChannel && !READ_ONLY_DEVELOPMENT) {
                // Se não existir, cria o chat de suporte na tabela chats com participants
                const { data: newSc, error: createErr } = await supabase.from('chats').insert([{
                    name: `Suporte - ${session.user.email?.split('@')[0] || 'Cliente'}`,
                    type: 'support',
                    user_id: session.user.id,
                    participants: [session.user.id]
                }]).select().single();
                if (!createErr && newSc) {
                    supportChannel = newSc;
                    allChats.push(newSc);
                }
            }

            // Purchase welcome messages are not inserted as a forged system sender.

            // Se veio pelo botão de contato do dev (DM)
            let addedDevChat = null;
            if (initDevId && initDevName) {
                // Buscar DM existente com ambos os IDs em participants
                const existingDm = allChats.find(c =>
                    c.type === 'dm' &&
                    c.participants &&
                    c.participants.includes(session.user.id) &&
                    c.participants.includes(initDevId)
                );

                if (existingDm) {
                    addedDevChat = existingDm;
                } else if (!READ_ONLY_DEVELOPMENT) {
                    const myProfileName = prof?.name || session.user.email?.split('@')[0] || 'Cliente';
                    const { data: newDc } = await supabase.from('chats').insert([{
                        name: `DM - ${myProfileName} & ${initDevName}`,
                        type: 'dm',
                        user_id: session.user.id,
                        participants: [session.user.id, initDevId]
                    }]).select().single();
                    if (newDc) {
                        addedDevChat = newDc;
                        allChats.push(newDc);
                    }
                }
            }

            // Mapear perfis dos outros participantes de DMs e do suporte
            const allParticipantIds = new Set<string>();
            allChats.forEach(c => {
                if (c.user_id) allParticipantIds.add(c.user_id);
                if (c.participants && Array.isArray(c.participants)) {
                    c.participants.forEach((pid: string) => {
                        allParticipantIds.add(pid);
                    });
                }
            });

            let profilesMap: Record<string, any> = {};
            if (allParticipantIds.size > 0) {
                const { data: profs } = await supabase
                    .from('public_profiles')
                    .select('id, name, role, avatar_url')
                    .in('id', Array.from(allParticipantIds));
                if (profs) {
                    profs.forEach(p => { profilesMap[p.id] = p; });
                }
            }
            setProfilesMapState(profilesMap);

            // Formatar os canais do cliente com nomes reais e avatares reais
            const loadedChats = allChats.map(c => {
                let name = c.name;
                let isStaff = false;
                let sub = 'Rede Geral';
                let avatar_url = null;

                if (c.type === 'support') {
                    name = SUPPORT_DISPLAY_NAME;
                    isStaff = true;
                    sub = 'Suporte oficial';
                } else if (c.type === 'dm') {
                    const otherId = c.participants?.find((pid: string) => pid !== session.user.id);
                    const otherProf = otherId ? profilesMap[otherId] : null;
                    if (otherProf) {
                        name = otherProf.name || otherProf.email?.split('@')[0] || 'Membro';
                        sub = otherProf.role === 'developer' ? 'Desenvolvedor' : (otherProf.role === 'admin' ? 'Administrador' : 'Cliente');
                        avatar_url = otherProf.avatar_url || null;
                    } else {
                        name = c.name?.replace('Chat com ', '') || 'Conversa Privada';
                        sub = 'Direct Message';
                    }
                }

                return {
                    ...c,
                    isProject: false,
                    name,
                    isStaff,
                    sub,
                    avatar_url,
                    profileId: c.type === 'dm' ? c.participants?.find((pid: string) => pid !== session.user.id) : null
                };
            });
            loadedChats.push(...(ownedProjects ?? []).filter(project => project.client_id === session.user.id || project.developer_id === session.user.id).map(project => ({
                ...project, isProject: true, type: 'project', isStaff: false,
                sub: 'Conversa do projeto', avatar_url: project.cover_url, profileId: null,
            })));

            // Buscar última atividade de cada canal para já vir ordenado por última mensagem/interação
            const channelIds = loadedChats.map(c => c.id);
            let lastActivityMap: Record<string, number> = {};
            const previews: Record<string, ChannelPreview> = {};
            if (channelIds.length > 0) {
                const { data: recentMsgs } = await supabase
                    .from('messages')
                    .select('chat_id, project_id, created_at, content, user_id')
                    .or(`chat_id.in.(${channelIds.join(',')}),project_id.in.(${channelIds.join(',')})`)
                    .order('created_at', { ascending: false });

                if (recentMsgs) {
                    recentMsgs.forEach(m => {
                        const cid = m.chat_id || m.project_id;
                        if (cid && (!lastActivityMap[cid] || new Date(m.created_at).getTime() > lastActivityMap[cid])) {
                            lastActivityMap[cid] = new Date(m.created_at).getTime();
                            previews[cid] = { text: previewText(m.content), mine: m.user_id === session.user.id };
                        }
                    });
                }
            }
            setLastActivityMapState(lastActivityMap);
            setLastPreviewMap(previews);

            // Ordenar canais pela última atividade/interação
            loadedChats.sort((a, b) => {
                const timeA = lastActivityMap[a.id] || 0;
                const timeB = lastActivityMap[b.id] || 0;
                return timeB - timeA;
            });

            channelsRef.current = loadedChats;
            setChannels(loadedChats);

            let actCh = null;
            if (initChatId) {
                actCh = loadedChats.find(c => c.id === initChatId) || null;
            } else if (addedDevChat) {
                actCh = loadedChats.find(c => c.id === addedDevChat.id);
            } else if (supportChannel) {
                actCh = loadedChats.find(c => c.id === supportChannel.id);
            } else {
                actCh = loadedChats[0];
            }

            if (actCh && mounted) {
                activeChannelRef.current = actCh;
                readFence.current.activate(actCh);
                setActiveChannel(actCh);
                await loadMessages(actCh);
            }
            if (mounted) setLoading(false);
          } catch (error) {
            if (mounted) { setAttachmentError(error instanceof Error ? error.message : "Não foi possível carregar o chat."); setLoading(false); }
          }
        };
        init();
        return () => { mounted = false; };
    }, [router, initDevId, initDevName, initChatId, chatRefresh]);

    // Solicita permissão para notificações do navegador uma única vez se ativado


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
                setPinnedChannelIds(prev => [targetChannelId, ...prev.filter(id => id !== targetChannelId)]);
                setLastActivityMapState(prev => ({ ...prev, [targetChannelId]: new Date(newMsg.created_at || Date.now()).getTime() }));
                setLastPreviewMap(prev => ({ ...prev, [targetChannelId]: { text: previewText(newMsg.content), mine: newMsg.user_id === user.id } }));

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
                }).catch(error => { if (isActive) setAttachmentError(error instanceof Error ? error.message : "Falha ao carregar anexo novo."); });
        };
        incomingMessage.current = receive;
        const refresh = () => { const current = activeChannelRef.current; if (current && document.visibilityState === "visible") void loadMessages(current); };
        const recovery = window.setInterval(refresh, 15000);
        window.addEventListener("focus", refresh);
        const globalCh = supabase.channel('global-chat-client-listener')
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
        const channel = supabase.channel(`client-private-attachments-${user.id}-${crypto.randomUUID()}`)
            .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'message_attachments' }, (payload) => {
                const current = activeChannelRef.current;
                if (current) void loadMessages(current);
                const id = payload.new?.message_id;
                if (id) void supabase.from("messages").select("*").eq("id", id).maybeSingle().then(({ data }) => { if (data) incomingMessage.current(data); });
            }).subscribe();
        return () => { supabase.removeChannel(channel); };
    }, [user]);


    useEffect(() => {
        if (!headerMenuOpen) return;
        const close = (event: MouseEvent) => { if (!headerMenuRef.current?.contains(event.target as Node)) setHeaderMenuOpen(false); };
        const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setHeaderMenuOpen(false); };
        document.addEventListener("mousedown", close);
        document.addEventListener("keydown", onKey);
        return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", onKey); };
    }, [headerMenuOpen]);

    const lastMessageId = messages[messages.length - 1]?.id;
    useEffect(() => { messagesEndRef.current?.scrollIntoView({ behavior: "smooth" }); }, [lastMessageId]);

    useEffect(() => {
        const input = messageInputRef.current;
        if (!input) return;
        input.style.height = "0px";
        input.style.height = `${Math.min(128, Math.max(44, input.scrollHeight))}px`;
    }, [content]);

    const loadMessages = async (channel: any) => {
        const ticket = readFence.current.begin(channel);
        if (!ticket) return;
        const field = channel.isProject ? 'project_id' : 'chat_id';
        const { data, error } = await supabase.from('messages').select('*').eq(field, channel.id)
            .order('created_at', { ascending: false }).order('id', { ascending: false }).limit(50);
        if (!readFence.current.current(ticket)) return;
        if (error) { setAttachmentError(`Não foi possível carregar mensagens: ${error.message}`); return; }
        if (data) {
            setHasOlderMessages(data.length === 50);
            setMessages(previous => readFence.current.reconcile(ticket, data.slice().reverse() as Message[], previous, true));
            try {
                const attachmentMap = await loadMessageAttachments(supabase, data);
                if (!readFence.current.current(ticket)) return;
                setMessages(previous => readFence.current.reconcile(ticket, data.slice().reverse().map(message => ({ ...message, attachments: attachmentMap.get(message.id) ?? [] })) as Message[], previous, true));
            } catch (loadError) {
                if (!readFence.current.current(ticket)) return;
                setAttachmentError(loadError instanceof Error ? loadError.message : "Falha ao carregar anexos privados.");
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
            if (readFence.current.sameChannel(ticket)) setAttachmentError(error instanceof Error ? error.message : 'Falha ao carregar mensagens antigas.');
        } finally { if (readFence.current.sameChannel(ticket)) setLoadingOlderMessages(false); }
    };

    const handleSelectChannel = async (channel: any) => {
        activeChannelRef.current = channel;
        readFence.current.activate(channel);
        setLoadingOlderMessages(false);
        setActiveChannel(channel);
        setMessages([]);
        setStagedFiles([]);
        setPreviews([]);

        setUnreadCounts(prev => ({
            ...prev,
            [channel.id]: 0
        }));

        await loadMessages(channel);
    };

    const openParticipantProfile = (profileId?: string | null) => {
        if (!profileId) return;
        // Cliente abrindo um dev vai para a conta profissional do dev;
        // qualquer outro caso (dev abrindo cliente, equipe etc.) abre a conta do membro.
        const targetRole = profilesMapState[profileId]?.role;
        const viewerIsDeveloper = profile?.role === 'developer' || profile?.role === 'admin';
        router.push(targetRole === 'developer' && !viewerIsDeveloper ? `/developers/${profileId}` : `/members/${profileId}`);
    };

    const handleDeleteMessage = async () => {
        if (!messageToDelete) return;
        setDestructiveActionLoading(true);
        const deletedId = messageToDelete.id;
        const { data: { session }, error: sessionError } = await supabase.auth.getSession();
        if (sessionError || !session?.access_token) { setAttachmentError("Sessão expirada; entre novamente para excluir."); setDestructiveActionLoading(false); return; }
        try {
            const response = await fetch("/api/chat/attachments/delete-message", { method: "POST", headers: { authorization: `Bearer ${session.access_token}`, "content-type": "application/json" }, body: JSON.stringify({ message_id: deletedId }) });
            const result = await response.json();
            if (!response.ok) throw new Error(result.error || "Falha ao excluir mensagem.");
            setMessages(prev => prev.filter(message => message.id !== deletedId));
            setMessageToDelete(null);
        } catch (error) {
            setAttachmentError(error instanceof Error ? error.message : "Não foi possível excluir a mensagem.");
        }
        setDestructiveActionLoading(false);
    };

    const handleRemoveConversation = async () => {
        if (!activeChannel || !user) return;
        setDestructiveActionLoading(true);
        const { data: { session }, error: sessionError } = await supabase.auth.getSession();
        if (sessionError || !session?.access_token) { setAttachmentError("Sessão expirada; entre novamente para remover a conversa."); setDestructiveActionLoading(false); return; }
        try {
            const response = await fetch("/api/chat/leave", { method: "POST", headers: { authorization: `Bearer ${session.access_token}`, "content-type": "application/json" }, body: JSON.stringify({ chat_id: activeChannel.id }) });
            const result = await response.json();
            if (!response.ok) throw new Error(result.error || "Falha ao remover conversa.");
            setChannels(prev => prev.filter(channel => channel.id !== activeChannel.id));
            setPinnedChannelIds(prev => prev.filter(channelId => channelId !== activeChannel.id));
            setMessages([]);
            setActiveChannel(null);
            setShowRemoveConversation(false);
            if (result.cleanup_pending) setAttachmentError("Conversa removida; alguns anexos foram enviados para limpeza posterior.");
        } catch (error) {
            setAttachmentError(error instanceof Error ? error.message : "Não foi possível remover a conversa.");
        }
        setDestructiveActionLoading(false);
    };

    const handleUpdateName = async () => {
        if (!newName.trim() || !user) return;
        const { error } = await supabase.from('profiles').update({ name: newName }).eq('id', user.id);
        if (!error) { setProfile((p: any) => ({ ...p, name: newName })); setShowOnboarding(false); }
    };


    const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const files = Array.from(e.target.files || []);
        e.target.value = '';
        if (!files.length || preparingImagesRef.current) return;
        if (stagedFiles.length + files.length > CHAT_ATTACHMENT_MAX_COUNT) {
            setAttachmentError('Até 4 imagens por mensagem.');
            return;
        }
        preparingImagesRef.current = true;
        setPreparingImages(true);
        try {
            const result = await validateChatAttachmentBatch(files);
            const invalidIndex = result.errors.findIndex(Boolean);
            if (!result.valid) {
                setAttachmentError(invalidIndex < 0 ? result.errors[0] ?? 'Anexo inválido.' : `${files[invalidIndex].name}: ${result.errors[invalidIndex]}`);
                return;
            }
            const optimizedFiles = await Promise.all(files.map(compressImageLosslessly));
            setAttachmentError(null);
            setStagedFiles(prev => [...prev, ...optimizedFiles]);
            setPreviews(prev => [...prev, ...optimizedFiles.map(f => URL.createObjectURL(f))]);
        } catch (error) {
            setAttachmentError(error instanceof Error ? error.message : "Não foi possível preparar as imagens.");
        } finally {
            preparingImagesRef.current = false;
            setPreparingImages(false);
        }
    };

    const removeStagedFile = (i: number) => {
        setStagedFiles(prev => prev.filter((_, idx) => idx !== i));
        setPreviews(prev => { if (prev[i] !== 'file') URL.revokeObjectURL(prev[i]); return prev.filter((_, idx) => idx !== i); });
    };

    const handleSend = async (e: React.FormEvent) => {
        e.preventDefault();
        if ((!content.trim() && stagedFiles.length === 0) || !activeChannel || loading || preparingImages || sendingMessage || sendingMessageRef.current) return;

        const msgContent = content;
        const sendTicket = readFence.current.capture();
        const filesToSend = [...stagedFiles];
        setAttachmentError(null);

        if (editingMessage) {
            if (filesToSend.length) { setAttachmentError("Remova os anexos antes de editar uma mensagem."); return; }
            const { data: updatedMessage, error } = await supabase.from('messages').update({ content: msgContent }).eq('id', editingMessage.id).select().single();
            if (error || !updatedMessage) { setAttachmentError(error?.message || "Não foi possível editar a mensagem."); return; }
            setMessages(prev => prev.map(m => m.id === editingMessage.id ? { ...m, ...updatedMessage } : m));
            setContent("");
            setEditingMessage(null);
            return;
        }

        const base = activeChannel.isProject ? { project_id: activeChannel.id } : { chat_id: activeChannel.id };

        sendingMessageRef.current = true;
        uploadAbortRef.current = new AbortController();
        setSendingMessage(true);
        try {
            const { message, attachments } = await createMessageWithPrivateAttachments(supabase, {
                ...base, user_id: user.id, content: msgContent, sender_name: getMyName(),
            }, filesToSend, {
                signal: uploadAbortRef.current.signal,
            });
            if (!readFence.current.sameChannel(sendTicket)) return;
            readFence.current.record(activeChannelRef.current, { ...message, attachments });
            setMessages(prev => mergeChatMessages(prev, [{ ...message, attachments } as Message]));
            previews.forEach((preview) => { if (preview !== "file") URL.revokeObjectURL(preview); });
            setContent(""); setStagedFiles([]); setPreviews([]);
        } catch (sendError) {
            setAttachmentError(sendError instanceof Error ? sendError.message : "Não foi possível enviar a mensagem.");
        } finally {
            sendingMessageRef.current = false;
            uploadAbortRef.current = null;
            setSendingMessage(false);
        }

        // Ao enviar mensagem, fixar a conversa no topo
        if (activeChannel?.id) {
            setPinnedChannelIds(prev => [activeChannel.id, ...prev.filter(id => id !== activeChannel.id)]);
        }
    };

    return (
        <MotionConfig>
        <div className="chat-inbox-shell flex-1 flex overflow-hidden bg-background h-full relative text-foreground">

            <AnimatePresence>
                {messageToDelete && (
                    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 z-[250] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="delete-message-title">
                        <motion.div initial={{ opacity: 0, y: 16, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 12, scale: 0.98 }} className="w-full max-w-sm rounded-3xl bg-surface p-6 shadow-2xl ring-1 ring-red-500/20">
                            <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-2xl bg-red-500/10 text-red-500"><AlertTriangle className="h-6 w-6" /></div>
                            <h2 id="delete-message-title" className="text-xl font-black text-foreground">Excluir esta mensagem?</h2>
                            <p className="mt-2 text-sm leading-relaxed text-foreground/70">Ela será removida desta conversa em tempo real para todos os participantes.</p>
                            <div className="mt-6 flex gap-3">
                                <button type="button" onClick={() => setMessageToDelete(null)} disabled={destructiveActionLoading} className="flex-1 rounded-xl bg-foreground/5 px-4 py-3 text-xs font-black text-foreground/65 hover:bg-foreground/10">Cancelar</button>
                                <button type="button" onClick={handleDeleteMessage} disabled={destructiveActionLoading} className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-red-500 px-4 py-3 text-xs font-black text-white hover:bg-red-600 disabled:opacity-60">
                                    {destructiveActionLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />} Excluir
                                </button>
                            </div>
                        </motion.div>
                    </motion.div>
                )}

                {showRemoveConversation && activeChannel && (
                    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 z-[240] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="remove-chat-title">
                        <motion.div initial={{ opacity: 0, y: 16, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 12, scale: 0.98 }} className="w-full max-w-sm rounded-3xl bg-surface p-6 shadow-2xl ring-1 ring-red-500/20">
                            <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-2xl bg-red-500/10 text-red-500"><Trash2 className="h-6 w-6" /></div>
                            <h2 id="remove-chat-title" className="text-xl font-black text-foreground">Remover conversa?</h2>
                            <p className="mt-2 text-sm leading-relaxed text-foreground/70">{activeChannel.type === 'support' ? 'O histórico deste atendimento será excluído.' : 'Você sairá desta conversa e ela deixará de aparecer na sua lista.'}</p>
                            <div className="mt-6 flex gap-3">
                                <button type="button" onClick={() => setShowRemoveConversation(false)} disabled={destructiveActionLoading} className="flex-1 rounded-xl bg-foreground/5 px-4 py-3 text-xs font-black text-foreground/65 hover:bg-foreground/10">Cancelar</button>
                                <button type="button" onClick={handleRemoveConversation} disabled={destructiveActionLoading} className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-red-500 px-4 py-3 text-xs font-black text-white hover:bg-red-600 disabled:opacity-60">
                                    {destructiveActionLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />} Remover
                                </button>
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>

            <AnimatePresence>
                {showOnboarding && (
                    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                        className="absolute inset-0 z-[200] bg-black/80 backdrop-blur-xl flex items-center justify-center p-6">
                        <div className="bg-surface p-10 rounded-[3rem] border border-surface-border max-w-md w-full shadow-2xl">
                            <div className="w-16 h-16 bg-accent/10 rounded-2xl flex items-center justify-center mb-6">
                                <UserRound className="w-8 h-8 text-accent" />
                            </div>
                            <h2 className="text-3xl font-black mb-2 tracking-tighter">Como podemos te chamar?</h2>
                            <p className="text-sm text-foreground/55 mb-8">Defina seu nome que ficará visível em nossos canais de conversação.</p>
                            <input type="text" value={newName} onChange={e => setNewName(e.target.value)}
                                onKeyDown={e => e.key === 'Enter' && handleUpdateName()}
                                placeholder="Seu nome ou apelido..." autoFocus
                                className="w-full bg-background border border-surface-border p-5 rounded-2xl outline-none mb-6 focus:border-accent transition-colors" />
                            <button onClick={handleUpdateName} className="w-full bg-foreground text-background font-black py-5 rounded-2xl hover:scale-[1.02] active:scale-[0.98] transition-all">
                                SALVAR NOME
                            </button>
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* Sidebar */}
            <aside className={`chat-inbox-sidebar ${activeChannel ? 'hidden md:flex' : 'flex'} h-full w-full shrink-0 flex-col md:w-[320px] md:border-r md:border-surface-border lg:w-[352px]`}>
                <div className="px-4 pb-3 pt-5 sm:px-5">
                    <div className="mb-4 flex items-center justify-between gap-3">
                        <h2 className="text-lg font-semibold tracking-[-0.02em] text-foreground">Mensagens</h2>
                        {realtimeStatus !== "SUBSCRIBED" && (
                            <span role="status" className="flex items-center gap-1.5 text-[11px] text-foreground/60">
                                <span className="h-1.5 w-1.5 rounded-full bg-amber-500" /> Reconectando
                            </span>
                        )}
                    </div>
                    {!activeChannel && attachmentError && <p role="alert" className="mb-3 rounded-lg border border-red-500/20 p-3 text-xs text-red-500">{attachmentError}</p>}
                    {!loading && !channels.some(channel => channel.type === 'support') && <button type="button" disabled={startingConversation} onClick={() => void startConversation('support')} className="mb-3 w-full rounded-lg bg-foreground px-3 py-2.5 text-xs font-semibold text-background transition-opacity hover:opacity-90 disabled:opacity-50">{startingConversation ? 'Iniciando…' : 'Falar com o suporte'}</button>}
                    {!loading && initDevId && !channels.some(channel => ['dm','direct'].includes(channel.type) && channel.participants?.includes(initDevId)) && <button type="button" disabled={startingConversation} onClick={() => void startConversation('dm', initDevId)} className="mb-3 w-full rounded-lg border border-surface-border px-3 py-2.5 text-xs font-semibold disabled:opacity-50">Iniciar conversa com {initDevName || 'desenvolvedor'}</button>}
                    <div className="relative">
                        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-foreground/50" aria-hidden="true" />
                        <input
                            type="search" placeholder="Buscar" aria-label="Buscar conversa"
                            value={searchTerm} onChange={e => setSearchTerm(e.target.value)}
                            className="h-9 w-full rounded-lg bg-foreground/[0.05] pl-9 pr-3 text-sm text-foreground outline-none transition-colors placeholder:text-foreground/50 focus:bg-foreground/[0.08]"
                        />
                    </div>
                </div>
                <div className="chat-inbox-list custom-scrollbar flex-1 overflow-y-auto px-2 pb-4">
                    {loading && channels.length === 0 && (
                        <div className="space-y-1 px-1" aria-hidden="true">
                            {[0, 1, 2, 3].map(i => <div key={i} className="flex items-center gap-3 p-2.5"><Skeleton className="h-10 w-10 rounded-full" /><div className="flex-1 space-y-2"><Skeleton className="h-3 w-2/5 rounded" /><Skeleton className="h-3 w-4/5 rounded" /></div></div>)}
                        </div>
                    )}
                    <ul className="space-y-0.5">
                    <AnimatePresence initial={false}>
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
                        .filter(c => c.name?.toLowerCase().includes(searchTerm.toLowerCase())).map((c, index) => {
                            const unreadCount = unreadCounts[c.id] || 0;
                            const isPinned = pinnedChannelIds.includes(c.id);
                            const isActive = activeChannel?.id === c.id;
                            const preview = lastPreviewMap[c.id];
                            return (
                                <motion.li
                                    key={c.id}
                                    layout="position"
                                    initial={{ opacity: 0, y: 6 }}
                                    animate={{ opacity: 1, y: 0, transition: { delay: Math.min(index, 8) * 0.03, duration: 0.25, ease: [0.22, 1, 0.36, 1] } }}
                                    exit={{ opacity: 0 }}
                                    className="group relative"
                                >
                                    <button
                                        type="button"
                                        onClick={() => handleSelectChannel(c)}
                                        aria-current={isActive ? "true" : undefined}
                                        className="relative flex w-full items-center gap-3 rounded-xl p-2.5 text-left transition-colors hover:bg-foreground/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
                                    >
                                        {isActive && (
                                            <motion.span layoutId="chat-active-row" className="absolute inset-0 rounded-xl bg-foreground/[0.07]" transition={{ type: "spring", stiffness: 500, damping: 40 }} />
                                        )}
                                        <span className="relative flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-foreground/[0.07] text-xs font-semibold uppercase text-foreground/60">
                                            {c.isStaff ? (
                                                (supportAvatar ? <ProgressiveImage src={supportAvatar} alt="Foto de perfil do suporte Susanoo" className="h-full w-full object-cover" /> : <span className="flex h-full w-full items-center justify-center bg-accent text-white"><ShieldAlert className="h-[18px] w-[18px]" /></span>)
                                            ) : c.avatar_url ? (
                                                <ProgressiveImage src={c.avatar_url} alt={`Foto de perfil de ${c.name || "participante"}`} className="h-full w-full object-cover" />
                                            ) : (
                                                c.name?.substring(0, 2)
                                            )}
                                        </span>
                                        <span className="relative flex min-w-0 flex-1 flex-col">
                                            <span className="flex items-baseline justify-between gap-2">
                                                <span className={`truncate text-sm ${unreadCount > 0 ? 'font-semibold text-foreground' : 'font-medium text-foreground/90'}`}>{c.name}</span>
                                                <span className={`shrink-0 text-[11px] tabular-nums ${unreadCount > 0 ? 'font-medium text-accent' : 'text-foreground/55'}`}>{formatListTime(lastActivityMapState[c.id])}</span>
                                            </span>
                                            <span className="mt-0.5 flex items-center justify-between gap-2">
                                                <span className={`truncate text-[13px] ${unreadCount > 0 ? 'text-foreground/75' : 'text-foreground/60'}`}>
                                                    {preview ? <>{preview.mine && <span className="text-foreground/50">Você: </span>}{preview.text}</> : c.sub}
                                                </span>
                                                <span className="flex shrink-0 items-center gap-1.5">
                                                    {isPinned && unreadCount === 0 && <Pin className="h-3 w-3 text-foreground/45" aria-label="Fixada" />}
                                                    <AnimatePresence>
                                                        {unreadCount > 0 && (
                                                            <motion.span
                                                                key="badge"
                                                                initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.4, opacity: 0 }}
                                                                transition={{ type: "spring", stiffness: 600, damping: 26 }}
                                                                className="flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-accent px-1.5 text-[10px] font-semibold tabular-nums text-white"
                                                                aria-label={`${unreadCount} não lidas`}
                                                            >
                                                                {unreadCount > 99 ? '99+' : unreadCount}
                                                            </motion.span>
                                                        )}
                                                    </AnimatePresence>
                                                </span>
                                            </span>
                                        </span>
                                    </button>
                                </motion.li>
                            );
                        })}
                    </AnimatePresence>
                    </ul>
                    {!loading && channels.length > 0 && searchTerm && !channels.some(c => c.name?.toLowerCase().includes(searchTerm.toLowerCase())) && (
                        <p className="px-3 py-8 text-center text-xs text-foreground/55">Nenhuma conversa encontrada.</p>
                    )}
                </div>
            </aside>

            {/* Main */}
            <div className={`chat-inbox-main ${activeChannel ? 'flex' : 'hidden md:flex'} relative h-full min-w-0 flex-1 flex-col`}>
                {activeChannel ? (
                    <>
                        <div className="chat-inbox-header z-50 flex h-16 shrink-0 items-center justify-between gap-3 px-3 sm:px-6">
                            <div className="flex min-w-0 items-center gap-3">
                                <button type="button" onClick={() => setActiveChannel(null)} aria-label="Voltar para conversas" className="-ml-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-foreground/70 hover:bg-foreground/5 md:hidden">
                                    <ArrowLeft className="h-5 w-5" />
                                </button>
                                <span className="relative flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-foreground/[0.07] text-foreground/60">
                                    {activeChannel.isStaff ? (
                                        (supportAvatar ? <ProgressiveImage src={supportAvatar} alt="Foto de perfil do suporte Susanoo" className="h-full w-full object-cover" /> : <span className="flex h-full w-full items-center justify-center bg-accent text-white"><ShieldAlert className="h-4 w-4" /></span>)
                                    ) : activeChannel.avatar_url ? (
                                        <ProgressiveImage src={activeChannel.avatar_url} alt={`Foto de perfil de ${activeChannel.name || "participante"}`} className="h-full w-full object-cover" />
                                    ) : (
                                        <UserRound className="h-4 w-4" />
                                    )}
                                </span>
                                {activeChannel.profileId || activeChannel.isStaff ? (
                                <button type="button" onClick={() => activeChannel.isStaff ? router.push('/members/susanoo') : openParticipantProfile(activeChannel.profileId)} className="group min-w-0 cursor-pointer text-left">
                                    <h1 className="truncate text-sm font-semibold text-foreground transition-colors group-hover:text-accent">{activeChannel.name}{activeChannel.isStaff ? <BadgeCheck className="ml-1 inline h-4 w-4 fill-accent text-background align-[-3px]" aria-label="Conta verificada" /> : null}</h1>
                                    <p className="flex items-center gap-1.5 truncate text-xs text-foreground/60">
                                        {realtimeStatus === "SUBSCRIBED" && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500" aria-hidden="true" />}
                                        {activeChannel.sub}
                                    </p>
                                </button>
                                ) : (
                                <div className="min-w-0">
                                    <h1 className="truncate text-sm font-semibold text-foreground">{activeChannel.name}</h1>
                                    <p className="flex items-center gap-1.5 truncate text-xs text-foreground/60">
                                        {realtimeStatus === "SUBSCRIBED" && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500" aria-hidden="true" />}
                                        {activeChannel.sub}
                                    </p>
                                </div>
                                )}
                            </div>
                            <div className="relative" ref={headerMenuRef}>
                                <button
                                    type="button"
                                    onClick={() => setHeaderMenuOpen(open => !open)}
                                    aria-label="Opções da conversa" aria-haspopup="menu" aria-expanded={headerMenuOpen}
                                    className={`flex h-9 w-9 items-center justify-center rounded-lg text-foreground/70 transition-colors hover:bg-foreground/5 hover:text-foreground ${headerMenuOpen ? 'bg-foreground/5 text-foreground' : ''}`}
                                >
                                    <MoreHorizontal className="h-5 w-5" />
                                </button>
                                <AnimatePresence>
                                    {headerMenuOpen && (
                                        <motion.div
                                            role="menu"
                                            initial={{ opacity: 0, scale: 0.96, y: -4 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.98, y: -2 }}
                                            transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
                                            style={{ transformOrigin: "top right" }}
                                            className="absolute right-0 top-full z-50 mt-1.5 w-56 rounded-xl border border-surface-border bg-background p-1 shadow-[0_16px_40px_-12px_rgba(0,0,0,0.5)]"
                                        >
                                            <button role="menuitem" type="button" onClick={() => { togglePinChannel(activeChannel.id); setHeaderMenuOpen(false); }} className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm text-foreground/80 hover:bg-foreground/5">
                                                <Pin className="h-4 w-4 text-foreground/60" /> {pinnedChannelIds.includes(activeChannel.id) ? 'Desafixar conversa' : 'Fixar conversa'}
                                            </button>
                                            <ChatNotificationSettings variant="menu" />
                                            {activeChannel.type !== 'support' && (<>
                                            <div className="my-1 h-px bg-surface-border" />
                                            <button role="menuitem" type="button" onClick={() => { setHeaderMenuOpen(false); setShowRemoveConversation(true); }} className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm text-red-500 hover:bg-red-500/10">
                                                <Trash2 className="h-4 w-4" /> Sair da conversa
                                            </button>
                                            </>)}
                                        </motion.div>
                                    )}
                                </AnimatePresence>
                            </div>
                        </div>

                        {/* Conversa com a própria equipe não precisa do botão: ela já participa. */}
                        {user && (activeChannel.isProject ? activeChannel.developer_id : activeChannel.type === 'dm' && !isAdminUserId(activeChannel.profileId)) ? (
                            <SupportCallStrip key={activeChannel.id} target={{ id: activeChannel.id, isProject: Boolean(activeChannel.isProject) }} userId={user.id} />
                        ) : null}

                        <div className="chat-inbox-stream custom-scrollbar flex flex-1 flex-col overflow-y-auto px-3 py-4 sm:px-6">
                          <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col">
                            {hasOlderMessages && <button type="button" disabled={loadingOlderMessages} onClick={loadOlderMessages} className="mx-auto mb-4 rounded-full px-3 py-1.5 text-xs text-foreground/65 transition-colors hover:bg-foreground/5 hover:text-foreground/80 disabled:opacity-50">{loadingOlderMessages ? "Carregando…" : "Carregar mensagens anteriores"}</button>}
                            {loading && (
                                <div role="status" aria-label="Carregando conversa" aria-busy="true" className="flex flex-1 flex-col justify-end gap-3 py-6">
                                    <Skeleton className="h-10 w-3/5 rounded-2xl" />
                                    <Skeleton className="ml-auto h-10 w-2/5 rounded-2xl" />
                                    <Skeleton className="h-10 w-1/2 rounded-2xl" />
                                </div>
                            )}

                            {!loading && messages.length === 0 && (
                                <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="flex flex-1 flex-col items-center justify-center gap-3 py-20 text-center">
                                    <span className="flex h-12 w-12 items-center justify-center rounded-full bg-foreground/[0.06] text-foreground/55"><MessageSquare className="h-5 w-5" /></span>
                                    <div>
                                        <p className="text-sm font-medium text-foreground/80">Nenhuma mensagem ainda</p>
                                        <p className="mt-1 text-xs text-foreground/60">Envie a primeira mensagem para {activeChannel.name}.</p>
                                    </div>
                                </motion.div>
                            )}

                            {!loading && <div className="mt-auto" />}
                            {messages.map((msg, index) => {
                                const isMe = msg.user_id === user?.id;
                                const isStaff = isAdminUserId(msg.user_id) || (isMe && isUserAdmin(user));
                                const displayName = msg.sender_name?.replace(/^\[STAFF\]\s*/i, "") || "Desconhecido";
                                const authorAvatar = isMe ? profile?.avatar_url : profilesMapState[msg.user_id]?.avatar_url;
                                const { text, inlineImages } = parseLegacyChatImages(msg.content || "");
                                const directImageUrl = legacyChatImageUrl(msg.content || "");
                                const created = new Date(msg.created_at);
                                const prev = messages[index - 1];
                                const next = messages[index + 1];
                                const newDay = !prev || !isSameDay(new Date(prev.created_at), created);
                                const groupedWithPrev = !newDay && prev?.user_id === msg.user_id && created.getTime() - new Date(prev.created_at).getTime() < GROUP_WINDOW_MS;
                                const groupedWithNext = Boolean(next) && next.user_id === msg.user_id && isSameDay(new Date(next.created_at), created) && new Date(next.created_at).getTime() - created.getTime() < GROUP_WINDOW_MS;
                                const time = created.toLocaleTimeString("pt-BR", { hour: '2-digit', minute: '2-digit' });
                                const hasText = Boolean(text) && !directImageUrl;
                                const imageCount = (msg.attachments?.length ?? 0) + inlineImages.length + (directImageUrl ? 1 : 0);
                                const mediaOnly = imageCount > 0 && !hasText;
                                const corner = isMe
                                    ? `rounded-2xl ${groupedWithPrev ? 'rounded-tr-md' : ''} ${groupedWithNext ? 'rounded-br-md' : ''}`
                                    : `rounded-2xl ${groupedWithPrev ? 'rounded-tl-md' : ''} ${groupedWithNext ? 'rounded-bl-md' : ''}`;
                                const receipt = isMe ? (
                                    messages.some(m => m.user_id !== user?.id && new Date(m.created_at) > created)
                                        ? <CheckCheck className="h-3.5 w-3.5" aria-label="Respondida" />
                                        : <Check className="h-3.5 w-3.5" aria-label="Enviada" />
                                ) : null;

                                return (
                                    <div key={msg.id}>
                                        {newDay && (
                                            <div className="my-5 flex items-center gap-3 text-[11px] font-medium text-foreground/55" role="separator">
                                                <span className="h-px flex-1 bg-surface-border" />
                                                {formatDayLabel(created)}
                                                <span className="h-px flex-1 bg-surface-border" />
                                            </div>
                                        )}
                                        <motion.div
                                            initial={{ opacity: 0, y: 10 }}
                                            animate={{ opacity: 1, y: 0 }}
                                            transition={{ type: "spring", stiffness: 420, damping: 34 }}
                                            className={`group flex w-full items-end gap-2 ${isMe ? 'flex-row-reverse' : 'flex-row'} ${groupedWithPrev ? 'mt-0.5' : 'mt-4'}`}
                                        >
                                            {!isMe && (
                                                <div className="w-8 shrink-0">
                                                    {!groupedWithNext && (isStaff ? (
                                                        (supportAvatar ? <ProgressiveImage src={supportAvatar} alt="Foto de perfil do suporte Susanoo" className="h-8 w-8 rounded-full object-cover" /> : <span className="flex h-8 w-8 items-center justify-center rounded-full bg-accent text-white"><ShieldAlert className="h-3.5 w-3.5" /></span>)
                                                    ) : (
                                                        <button type="button" onClick={() => openParticipantProfile(msg.user_id)} aria-label={`Abrir perfil de ${displayName}`} className="flex h-8 w-8 items-center justify-center overflow-hidden rounded-full bg-foreground/[0.07] text-[11px] font-semibold uppercase text-foreground/70 transition hover:ring-2 hover:ring-accent/40">
                                                            {authorAvatar ? <ProgressiveImage src={authorAvatar} alt={`Foto de perfil de ${displayName}`} className="h-full w-full object-cover" /> : displayName.charAt(0)}
                                                        </button>
                                                    ))}
                                                </div>
                                            )}

                                            <div className={`flex max-w-[78%] flex-col sm:max-w-[68%] ${isMe ? 'items-end' : 'items-start'}`}>
                                                {!isMe && !groupedWithPrev && (
                                                    <span className="mb-1 ml-1 text-xs text-foreground/65">
                                                        {displayName}{isStaff && <span className="ml-1.5 rounded bg-accent/15 px-1 py-px text-[10px] font-medium text-accent">Equipe</span>}
                                                    </span>
                                                )}

                                                <div className={`relative flex items-center gap-1.5 ${isMe ? 'flex-row-reverse' : ''}`}>
                                                    <div className={mediaOnly
                                                        ? `chat-inbox-media relative overflow-hidden ${corner}`
                                                        : `chat-inbox-bubble ${isMe ? 'chat-inbox-bubble--mine' : 'chat-inbox-bubble--theirs'} ${corner} px-3.5 py-2`}
                                                    >
                                                        {imageCount > 0 && (
                                                            <div className={`grid gap-0.5 ${imageCount > 1 ? 'grid-cols-2' : ''} ${mediaOnly ? '' : '-mx-2 -mt-0.5 mb-2 overflow-hidden rounded-xl'}`}>
                                                                {msg.attachments?.map(attachment => (
                                                                    <motion.div key={attachment.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.3 }}>
                                                                        <PrivateAttachmentImage attachment={attachment} onClick={url => window.open(url, "_blank", "noopener,noreferrer")} className="block max-h-80 w-full cursor-zoom-in object-cover transition-[filter] hover:brightness-95" />
                                                                    </motion.div>
                                                                ))}
                                                                {inlineImages.map((img, i) => (
                                                                    <ProgressiveImage key={i} src={img.url} alt={img.name} referrerPolicy="no-referrer" onClick={() => window.open(img.url, "_blank", "noopener,noreferrer")} className="block max-h-80 w-full cursor-zoom-in object-cover transition-[filter] hover:brightness-95" />
                                                                ))}
                                                                {directImageUrl && (
                                                                    <ProgressiveImage src={directImageUrl} alt="Anexo" referrerPolicy="no-referrer" onClick={() => window.open(directImageUrl, "_blank", "noopener,noreferrer")} className="block max-h-80 w-full cursor-zoom-in object-cover transition-[filter] hover:brightness-95" />
                                                                )}
                                                            </div>
                                                        )}

                                                        {hasText && (
                                                            <div className="whitespace-pre-wrap break-words text-[14px] leading-[1.5]">
                                                                <RichText text={text} />
                                                                <span className={`ml-2 inline-flex translate-y-0.5 items-center gap-0.5 align-baseline text-[10px] tabular-nums ${isMe ? 'text-white/65' : 'text-foreground/55'}`}>
                                                                    {time}{receipt}
                                                                </span>
                                                            </div>
                                                        )}

                                                        {mediaOnly && (
                                                            <span className="absolute bottom-1.5 right-1.5 inline-flex items-center gap-0.5 rounded-full bg-black/55 px-1.5 py-0.5 text-[10px] tabular-nums text-white backdrop-blur-sm">
                                                                {time}{receipt}
                                                            </span>
                                                        )}
                                                    </div>

                                                    {/* Mensagens não podem ser apagadas, para nenhuma das partes perder o assunto; editar continua. */}
                                                    {isMe && hasText && (
                                                        <div className="flex shrink-0 gap-0.5 opacity-100 transition-opacity md:opacity-0 md:group-hover:opacity-100 md:focus-within:opacity-100">
                                                            <button type="button" onClick={() => { setEditingMessage(msg); setContent(msg.content || ""); messageInputRef.current?.focus(); }} className="rounded-md px-1.5 py-1 text-[11px] text-foreground/60 hover:bg-foreground/5 hover:text-foreground">Editar</button>
                                                        </div>
                                                    )}
                                                </div>
                                            </div>
                                        </motion.div>
                                    </div>
                                );
                            })}

                            <div ref={messagesEndRef} />
                          </div>
                        </div>

                        <div className="chat-inbox-composer-dock px-3 pb-3 sm:px-6 sm:pb-5">
                            <div className="mx-auto flex max-w-3xl flex-col gap-2">
                                <AnimatePresence>
                                    {editingMessage && (
                                        <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 4 }} className="flex items-center justify-between rounded-lg bg-foreground/[0.05] px-3 py-2 text-xs text-foreground/70">
                                            <span>Editando mensagem</span>
                                            <button type="button" onClick={() => { setEditingMessage(null); setContent(""); }} className="text-foreground/65 hover:text-foreground">Cancelar</button>
                                        </motion.div>
                                    )}
                                </AnimatePresence>
                               <AnimatePresence>
                                   {attachmentError && (
                                       <motion.p key="err" role="alert" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0, x: [0, -4, 4, -2, 0] }} exit={{ opacity: 0 }} transition={{ duration: 0.3 }} className="text-xs text-red-500">
                                           {attachmentError} <span className="text-foreground/55">· Até 4 imagens de 5 MB (JPEG, PNG ou WebP).</span>
                                       </motion.p>
                                   )}
                               </AnimatePresence>
                               <AnimatePresence>
                                   {(preparingImages || (sendingMessage && stagedFiles.length > 0)) && (
                                       <motion.div
                                           initial={{ opacity: 0, y: 6 }}
                                           animate={{ opacity: 1, y: 0 }}
                                           exit={{ opacity: 0, y: 4 }}
                                           className="flex items-center gap-3 rounded-xl bg-foreground/[0.04] px-3 py-2.5"
                                       >
                                           <div role="status" aria-live="polite" aria-busy="true" className="flex min-w-0 flex-1 items-center gap-3">
                                               <Loader2 className="h-4 w-4 shrink-0 animate-spin text-accent motion-reduce:animate-none" aria-hidden="true" />
                                               <div className="min-w-0 flex-1">
                                                   <span className="mb-1.5 block text-xs text-foreground/75">{preparingImages ? "Preparando imagens…" : `Enviando ${stagedFiles.length === 1 ? "imagem" : `${stagedFiles.length} imagens`}…`}</span>
                                                   <div className="h-1 overflow-hidden rounded-full bg-foreground/8" aria-hidden="true">
                                                       <motion.div className="h-full w-2/5 rounded-full bg-accent" animate={{ x: ["-100%", "250%"] }} transition={{ duration: 1.15, ease: "linear", repeat: Infinity }} />
                                                   </div>
                                               </div>
                                           </div>
                                           {!preparingImages && <button type="button" onClick={() => uploadAbortRef.current?.abort()} className="shrink-0 text-xs text-foreground/65 transition-colors hover:text-red-500">Cancelar</button>}
                                       </motion.div>
                                   )}
                               </AnimatePresence>

                                <form onSubmit={handleSend} className="chat-inbox-composer rounded-2xl border border-surface-border bg-background transition-colors focus-within:border-foreground/25">
                                    <AnimatePresence>
                                        {previews.length > 0 && (
                                            <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
                                                <div className="flex flex-wrap gap-2 px-3 pt-3">
                                                    <AnimatePresence>
                                                    {previews.map((p, i) => (
                                                        <motion.div key={p + i} layout initial={{ opacity: 0, scale: 0.85 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.85 }} className="group relative h-16 w-16">
                                                            {p === 'file' ? <div className="flex h-full w-full items-center justify-center rounded-lg bg-background"><FileText className="h-6 w-6 text-foreground/45" /></div> : <ProgressiveImage src={p} alt={`Imagem ${i + 1} para enviar`} className="h-full w-full rounded-lg object-cover" />}
                                                            {sendingMessage && (
                                                                <div className="absolute inset-0 flex items-center justify-center rounded-lg bg-background/60 text-accent" aria-hidden="true"><Loader2 className="h-5 w-5 animate-spin" /></div>
                                                            )}
                                                            <button type="button" disabled={sendingMessage} onClick={() => removeStagedFile(i)} aria-label={`Remover anexo ${i + 1}`} className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-foreground text-background opacity-0 shadow transition-opacity group-hover:opacity-100 focus-visible:opacity-100 disabled:opacity-30"><X className="h-3 w-3" /></button>
                                                        </motion.div>
                                                    ))}
                                                    </AnimatePresence>
                                                </div>
                                            </motion.div>
                                        )}
                                    </AnimatePresence>
                                    <div className="flex items-end gap-1 p-1.5">
                                        <label htmlFor="chat-message" className="sr-only">Escreva sua mensagem</label>
                                        <button
                                            type="button"
                                            onClick={() => fileInputRef.current?.click()}
                                            disabled={sendingMessage || preparingImages || Boolean(editingMessage)}
                                            aria-label="Anexar imagens (até 4, 5 MB cada)"
                                            title="Anexar imagens (até 4, 5 MB cada)"
                                            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-foreground/60 transition-colors hover:bg-foreground/5 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 disabled:cursor-not-allowed disabled:opacity-35"
                                        >
                                            <Paperclip className="h-[18px] w-[18px]" aria-hidden="true" />
                                        </button>
                                        <textarea
                                            id="chat-message"
                                            ref={messageInputRef}
                                            rows={1}
                                            value={content}
                                            onChange={e => setContent(e.target.value)}
                                            onKeyDown={event => {
                                                if (event.key === 'Enter' && !event.shiftKey) {
                                                    event.preventDefault();
                                                    event.currentTarget.form?.requestSubmit();
                                                }
                                            }}
                                            aria-describedby="chat-composer-hint"
                                            placeholder={editingMessage ? "Editar mensagem" : `Mensagem para ${activeChannel.name || 'esta conversa'}`}
                                            className="max-h-36 min-h-9 min-w-0 flex-1 resize-none overflow-y-auto bg-transparent px-1.5 py-2 text-sm leading-5 text-foreground outline-none [field-sizing:content] placeholder:text-foreground/50"
                                        />
                                        <span id="chat-composer-hint" className="sr-only">Enter envia, Shift+Enter quebra a linha. Até 4 imagens de 5 MB, JPEG, PNG ou WebP.</span>
                                        <input type="file" accept="image/jpeg,image/png,image/webp" multiple hidden ref={fileInputRef} disabled={sendingMessage || preparingImages || Boolean(editingMessage)} onChange={handleFileSelect} />
                                        {(() => {
                                            const canSend = !loading && !preparingImages && !sendingMessage && (Boolean(content.trim()) || stagedFiles.length > 0);
                                            return (
                                                <motion.button
                                                    type="submit"
                                                    disabled={!canSend}
                                                    animate={{ scale: canSend ? 1 : 0.92, opacity: canSend || sendingMessage ? 1 : 0.4 }}
                                                    whileTap={canSend ? { scale: 0.88 } : undefined}
                                                    transition={{ type: "spring", stiffness: 600, damping: 30 }}
                                                    aria-label={sendingMessage ? "Enviando mensagem" : "Enviar mensagem"}
                                                    title={sendingMessage ? "Enviando mensagem" : "Enviar (Enter)"}
                                                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:cursor-not-allowed ${canSend || sendingMessage ? 'bg-accent text-white' : 'bg-foreground/10 text-foreground/65'}`}
                                                >
                                                    {sendingMessage ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <ArrowUp className="h-[18px] w-[18px]" aria-hidden="true" />}
                                                </motion.button>
                                            );
                                        })()}
                                    </div>
                                </form>
                            </div>
                        </div>
                    </>
                ) : (
                    <div className="flex flex-1 flex-col items-center justify-center gap-3 text-center">
                        <span className="flex h-12 w-12 items-center justify-center rounded-full bg-foreground/[0.06] text-foreground/55"><MessageSquare className="h-5 w-5" /></span>
                        <div>
                            <p className="text-sm font-medium text-foreground/80">Suas conversas</p>
                            <p className="mt-1 text-xs text-foreground/60">Selecione uma conversa para começar.</p>
                        </div>
                    </div>
                )}
            </div>
        </div>
        </MotionConfig>
    );
}

export default function ChatPage() {
    return (
        <Suspense fallback={<PageSkeleton variant="chat" />}>
            <ChatPageContent />
        </Suspense>
    );
}
