"use client";
import { ProgressiveImage } from "@/components/ui/progressive-image";
import { useState, useEffect, useRef } from "react";
import { Camera, MapPin, Code2, X, Heart, ExternalLink, Building, Lock, Trash2, ShoppingBag, AlertTriangle, Check, Loader2, Circle, CheckCircle2, MessageSquare, FolderKanban, CalendarDays, ArrowRight } from "lucide-react";
import { motion, AnimatePresence, MotionConfig } from "framer-motion";
import { supabase } from "@/lib/supabase";
import { PageSkeleton } from "@/components/ui/skeleton";
import { getAccountStorageKey } from "@/lib/account";
import { getProfileAccountType } from "@/lib/commerce/account-role";
import { favoriteIdentity, loadLikedProjects, setProjectLike } from "@/lib/profile-social.mjs";
import { persistOwnProfile } from "@/lib/profile-persistence.mjs";
import { compressImageLosslessly } from "@/lib/images/compress-losslessly";
import { emptyTaskProgress, loadTaskProgress, WORK_ITEMS_READ_ENABLED } from "@/lib/work-items/progress.mjs";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { SelectMenu } from "@/components/ui/select-menu";
import { ProductQuickView, type QuickViewTarget } from "@/components/marketplace/ProductQuickView";
import { DeveloperSitesGallery } from "@/components/marketplace/DeveloperSitesGallery";
import { BR_STATES, SOCIAL_KEYS, SOCIAL_META, normalizeSocialLink, readSocialLinks, type SocialKey } from "@/lib/profile/social-links";

const DEFAULT_BIOS = ["Desenvolvedor de soluções na Susanoo.", "Comerciante inovando com a Susanoo."];
const PROFILE_MEDIA_BUCKET = "avatars";

const digits = (value: string) => value.replace(/\D/g, "");
const maskCep = (v: string) => digits(v).slice(0, 8).replace(/^(\d{5})(\d)/, "$1-$2");
const maskCnpj = (v: string) => digits(v).slice(0, 14)
    .replace(/^(\d{2})(\d)/, "$1.$2")
    .replace(/^(\d{2})\.(\d{3})(\d)/, "$1.$2.$3")
    .replace(/\.(\d{3})(\d)/, ".$1/$2")
    .replace(/(\d{4})(\d)/, "$1-$2");
const maskPhone = (v: string) => {
    const d = digits(v).slice(0, 11);
    if (d.length <= 10) return d.replace(/^(\d{2})(\d)/, "($1) $2").replace(/(\d{4})(\d)/, "$1-$2");
    return d.replace(/^(\d{2})(\d)/, "($1) $2").replace(/(\d{5})(\d)/, "$1-$2");
};

type FieldProps = {
    label: string;
    value: string;
    onChange: (value: string) => void;
    placeholder?: string;
    hint?: string;
    optional?: boolean;
    textarea?: boolean;
    type?: string;
    inputMode?: React.HTMLAttributes<HTMLInputElement>["inputMode"];
    autoComplete?: string;
    maxLength?: number;
    className?: string;
    trailing?: React.ReactNode;
    readOnly?: boolean;
};

const fieldClass = "w-full rounded-lg border border-surface-border bg-background px-3 text-sm text-foreground outline-none transition-colors placeholder:text-foreground/25 hover:border-foreground/20 focus:border-foreground/40 focus:ring-4 focus:ring-foreground/[0.04]";

const autoGrow = (el: HTMLTextAreaElement | null) => {
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight + 2}px`;
};

const Field = ({ label, value, onChange, placeholder, hint, optional, textarea, type = "text", inputMode, autoComplete, maxLength, className = "", trailing, readOnly }: FieldProps) => (
    <label className={`block ${className}`}>
        <span className="mb-1.5 flex items-baseline justify-between gap-2 text-[13px] font-medium text-foreground/70">
            <span>{label}{optional && <span className="ml-1 font-normal text-foreground/50">· opcional</span>}</span>
            {textarea && maxLength ? <span className="text-[11px] font-normal tabular-nums text-foreground/45">{value.length}/{maxLength}</span> : null}
        </span>
        <span className="relative block">
            {textarea ? (
                <textarea ref={autoGrow} onInput={e => autoGrow(e.currentTarget)} value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder} maxLength={maxLength} rows={3} className={`${fieldClass} min-h-[84px] resize-none py-2 leading-relaxed [field-sizing:content]`} />
            ) : (
                <input type={type} value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder} inputMode={inputMode} autoComplete={autoComplete} maxLength={maxLength} readOnly={readOnly} className={`${fieldClass} h-9 ${trailing ? "pr-9" : ""} ${readOnly ? "cursor-not-allowed text-foreground/65" : ""}`} />
            )}
            {trailing && <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2">{trailing}</span>}
        </span>
        {hint && <span className="mt-1.5 block text-xs text-foreground/55">{hint}</span>}
    </label>
);

const Section = ({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) => (
    <section className="grid gap-x-10 gap-y-5 border-b border-surface-border py-8 first:pt-0 last:border-b-0 md:grid-cols-[220px_1fr]">
        <div>
            <h2 className="text-sm font-semibold text-foreground">{title}</h2>
            {description && <p className="mt-1 text-[13px] leading-relaxed text-foreground/60">{description}</p>}
        </div>
        <div className="space-y-4">{children}</div>
    </section>
);

// Gera uma versão leve para o avatar. Banners preservam formato e resolução originais.
const processImageFile = (file: File, maxWidth: number, maxHeight: number, quality = 0.85): Promise<string> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (readerEvent) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        let width = img.width;
        let height = img.height;

        if (width > maxWidth || height > maxHeight) {
          const ratio = Math.min(maxWidth / width, maxHeight / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }

        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(readerEvent.target?.result as string);
          return;
        }

        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL("image/jpeg", quality);
        resolve(dataUrl);
      };
      img.onerror = () => reject(new Error("Erro ao carregar imagem para processamento."));
      img.src = readerEvent.target?.result as string;
    };
    reader.onerror = () => reject(new Error("Erro ao ler arquivo."));
    reader.readAsDataURL(file);
  });
};

export default function ProfilePage() {
    const router = useRouter();
    const [loading, setLoading] = useState(false);
    const [initialLoading, setInitialLoading] = useState(true);
    const userManuallyTypedCep = useRef(false);
    const [cepLoading, setCepLoading] = useState(false);
    const [profileType, setProfileType] = useState<"Comércio" | "Desenvolvedor">("Comércio");
    const [activeTab, setActiveTab] = useState<"Informações" | "Curtidos" | "Minhas Compras">("Informações");
    const [toastMessage, setToastMessage] = useState<string | null>(null);
    useEffect(() => {
        const tab = new URLSearchParams(window.location.search).get("tab");
        if (tab === "curtidos") setActiveTab("Curtidos");
        else if (tab === "compras") setActiveTab("Minhas Compras");
    }, []);
    const [showUnsavedModal, setShowUnsavedModal] = useState(false);
    const [pendingUrl, setPendingUrl] = useState<string | null>(null);
    const [isSavingAndNavigating, setIsSavingAndNavigating] = useState(false);
    const [originalData, setOriginalData] = useState<string | null>(null);
    const [likesPrivate, setLikesPrivate] = useState(false);
    const [myProjects, setMyProjects] = useState<any[]>([]);
    const [projectProgress, setProjectProgress] = useState<Map<string, ReturnType<typeof emptyTaskProgress>>>(new Map());
    const [projectProgressError, setProjectProgressError] = useState(false);
    const [memberSince, setMemberSince] = useState<string | null>(null);

    const [formData, setFormData] = useState({
        name: "",
        bio: "",
        location: "",
        github: "",
        instagram: "",
        facebook: "",
        tiktok: "",
        youtube: "",
        phone: "",
        email: "",
        avatar_url: "",
        banner_url: "",
        // Client specific fields
        cnpj: "",
        storeName: "",
        segment: "",
        cep: "",
        address: "",
        number: "",
        complement: "",
        neighborhood: "",
        city: "",
        state: "",
        // Developer specific fields
        linkedin: "",
        portfolio: "",
        experience: "",
    });

    const [skills, setSkills] = useState<string[]>([]);
    const [newSkill, setNewSkill] = useState("");
    const [likedProjects, setLikedProjects] = useState<any[]>([]);
    const [quickView, setQuickView] = useState<QuickViewTarget | null>(null);
    const [ownUserId, setOwnUserId] = useState<string | null>(null);
    const [likesError, setLikesError] = useState<string | null>(null);

    const avatarInputRef = useRef<HTMLInputElement>(null);
    const bannerInputRef = useRef<HTMLInputElement>(null);

    const unlike = async (proj: { id: string; catalog_source?: string }) => {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return;
        const key = favoriteIdentity(proj);
        const before = likedProjects;
        setLikedProjects((list) => list.filter((item) => favoriteIdentity(item) !== key));
        try {
            await setProjectLike(supabase, user.id, proj.id, true, proj.catalog_source === "marketplace_templates" ? "marketplace_template" : "project");
        } catch {
            setLikedProjects(before);
            showToast("Não foi possível descurtir. Tente de novo.");
        }
    };

    const showToast = (msg: string) => {
        setToastMessage(msg);
        setTimeout(() => setToastMessage(null), 3000);
    };

    // Load initial profile data from Supabase Auth Metadata, Database Profiles, and LocalStorage
    const loadProfile = async () => {
        setLoading(true);
        let accountType: "Comércio" | "Desenvolvedor" = "Comércio";
        try {
            const { data: { session } } = await supabase.auth.getSession();
            const user = session?.user;
            if (user) {
                accountType = await getProfileAccountType(user.id) ?? "Comércio";
                setProfileType(accountType);
                setMemberSince(user.created_at ?? null);
                setOwnUserId(user.id);
            }
            const meta = user?.user_metadata || {};

            // 1. Busca dados da tabela profiles no banco
            let dbProfile: any = null;
            if (user?.id) {
                const { data } = await supabase
                    .from('profiles')
                    .select('*')
                    .eq('id', user.id)
                    .single();
                dbProfile = data;
            }

            // 2. Busca cache local
            const storageKey = accountType === "Desenvolvedor" ? "dev-profile" : "client-profile";
            const localDataStr = localStorage.getItem(await getAccountStorageKey(storageKey));
            const localData = localDataStr ? JSON.parse(localDataStr) : {};

            // 3. Mesclagem inteligente com prioridade persistente
            const mergedName = dbProfile?.name || meta.name || meta.full_name || localData.name || user?.email?.split('@')[0] || "";
            const mergedEmail = dbProfile?.email || user?.email || meta.email || localData.email || "";
            const mergedAvatar = dbProfile?.avatar_url || meta.avatar_url || localData.avatar_url || "";
            const mergedBanner = dbProfile?.banner_url || meta.banner_url || localData.banner_url || "";
            const rawBio = dbProfile?.bio || meta.bio || localData.bio || "";
            // Bios geradas automaticamente no passado não contam como conteúdo do usuário.
            const mergedBio = DEFAULT_BIOS.includes(rawBio) ? "" : rawBio;
            const mergedLocation = dbProfile?.location || meta.location || localData.location || (meta.city && meta.state ? `${meta.city}, ${meta.state}` : (localData.city && localData.state ? `${localData.city}, ${localData.state}` : ""));
            const mergedSkills = dbProfile?.skills || meta.skills || localData.specialties || localData.skills || [];

            const dbSocial = readSocialLinks(dbProfile?.social_links);
            const initialFormData = {
                name: mergedName,
                email: mergedEmail,
                avatar_url: mergedAvatar,
                banner_url: mergedBanner,
                bio: mergedBio,
                location: mergedLocation,
                github: dbSocial.github || meta.github || localData.github || "",
                instagram: dbSocial.instagram || meta.instagram || localData.instagram || "",
                facebook: dbSocial.facebook || meta.facebook || localData.facebook || "",
                tiktok: dbSocial.tiktok || meta.tiktok || localData.tiktok || "",
                youtube: dbSocial.youtube || meta.youtube || localData.youtube || "",
                phone: meta.phone || localData.phone || "",
                cnpj: meta.cnpj || localData.cnpj || "",
                storeName: meta.storeName || localData.storeName || "",
                segment: meta.segment || localData.segment || "",
                cep: meta.cep || localData.cep || "",
                address: meta.address || localData.address || "",
                number: meta.number || localData.number || "",
                complement: meta.complement || localData.complement || "",
                neighborhood: meta.neighborhood || localData.neighborhood || "",
                city: meta.city || localData.city || "",
                state: meta.state || localData.state || "",
                linkedin: dbSocial.linkedin || meta.linkedin || localData.linkedin || "",
                // O antigo campo "Site" passou a ser o portfólio.
                portfolio: dbSocial.portfolio || meta.portfolio || meta.website || localData.portfolio || localData.website || "",
                experience: meta.experience || localData.experience || ""
            };

            setFormData(initialFormData);

            const initialSkills = (mergedSkills && mergedSkills.length > 0) ? mergedSkills : [];
            setSkills(initialSkills);
            setOriginalData(JSON.stringify({ formData: initialFormData, skills: initialSkills }));

            if (dbProfile) {
                setLikesPrivate(dbProfile.likes_private || false);
            }

            // Buscar projetos e curtidas
            if (user?.id) {
                const { data: projs, error: projectsError } = await supabase.from('projects').select('*').eq('client_id', user.id);
                if (projectsError) {
                    setMyProjects([]);
                    setProjectProgressError(true);
                } else {
                    const ownedProjects = projs ?? [];
                    setMyProjects(ownedProjects);
                    if (WORK_ITEMS_READ_ENABLED) {
                        try {
                            setProjectProgress(await loadTaskProgress(supabase, ownedProjects.map((project) => project.id)));
                            setProjectProgressError(false);
                        } catch {
                            setProjectProgress(new Map());
                            setProjectProgressError(true);
                        }
                    }
                }

                try {
                    setLikedProjects(await loadLikedProjects(supabase, user.id));
                    setLikesError(null);
                } catch (error) {
                    console.error("Erro ao carregar projetos favoritados:", error);
                    setLikedProjects([]);
                    setLikesError("Não foi possível carregar seus projetos favoritados. Tente novamente mais tarde.");
                }
            }
        } catch (err) {
            console.error("Erro ao carregar perfil:", err);
        } finally {
            setLoading(false);
            setInitialLoading(false);
        }
    };

    useEffect(() => {
        loadProfile();
    }, []);

    const isDirty = originalData !== null && JSON.stringify({ formData, skills }) !== originalData;

    // Intercepta navegação interna por links para exibir o modal de confirmação elegante da Susanoo
    useEffect(() => {
        const handleLinkClick = (e: MouseEvent) => {
            if (!isDirty) return;
            const target = (e.target as HTMLElement).closest("a");
            if (target && target.href) {
                try {
                    const url = new URL(target.href, window.location.href);
                    if (url.origin === window.location.origin && url.pathname !== window.location.pathname) {
                        e.preventDefault();
                        e.stopPropagation();
                        setPendingUrl(target.href);
                        setShowUnsavedModal(true);
                    }
                } catch (err) {
                    // Ignora URLs inválidas
                }
            }
        };
        document.addEventListener("click", handleLinkClick, true);
        return () => document.removeEventListener("click", handleLinkClick, true);
    }, [isDirty]);

    // ViaCEP fetch API - Somente executa se o usuário tiver digitado o CEP manualmente na tela
    useEffect(() => {
        if (!userManuallyTypedCep.current) return;
        const cleanCep = formData.cep.replace(/\D/g, "");
        if (cleanCep.length === 8) {
            const fetchAddress = async () => {
                setCepLoading(true);
                try {
                    const res = await fetch(`https://viacep.com.br/ws/${cleanCep}/json/`);
                    const data = await res.json();
                    if (!data.erro) {
                        setFormData(prev => ({
                            ...prev,
                            address: data.logradouro || "",
                            neighborhood: data.bairro || "",
                            city: data.localidade || "",
                            state: data.uf || "",
                            location: `${data.localidade}, ${data.uf}`
                        }));
                        showToast("Endereço encontrado. Confira o número.");
                    } else {
                        showToast("CEP não encontrado.");
                    }
                } catch (error) {
                    showToast("Erro ao buscar CEP.");
                } finally {
                    setCepLoading(false);
                    userManuallyTypedCep.current = false;
                }
            };
            fetchAddress();
        }
    }, [formData.cep]);

    const handleAddSkill = (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'Enter' && newSkill.trim() !== '') {
            e.preventDefault();
            if (!skills.includes(newSkill.trim())) {
                setSkills([...skills, newSkill.trim()]);
            }
            setNewSkill("");
        }
    };

    const removeSkill = (sk: string) => {
        setSkills(skills.filter(s => s !== sk));
    };

    const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>, type: 'avatar' | 'banner') => {
        const file = e.target.files?.[0];
        if (!file) return;
        if (!/^image\/(jpeg|png|webp|avif)$/.test(file.type) || file.size > 5 * 1024 * 1024) {
            showToast('Selecione uma imagem JPG, PNG, WebP ou AVIF de até 5 MB.');
            return;
        }
        const fieldKey = type === 'avatar' ? 'avatar_url' : 'banner_url';
        const previousValue = formData[fieldKey];
        const instantPreviewUrl = URL.createObjectURL(file);
        setFormData(prev => ({ ...prev, [fieldKey]: instantPreviewUrl }));
        setLoading(true);
        try {
            let uploadImage: Blob;
            let contentType: string;

            if (type === 'avatar') {
                const processedDataUrl = await processImageFile(file, 400, 400, 0.85);
                const binary = atob(processedDataUrl.split(',')[1]);
                const imageBytes = Uint8Array.from(binary, char => char.charCodeAt(0));
                uploadImage = new Blob([imageBytes], { type: 'image/jpeg' });
                contentType = 'image/jpeg';
            } else {
                // A compressão PNG mantém os pixels idênticos; outros formatos são enviados sem recodificação.
                uploadImage = await compressImageLosslessly(file);
                contentType = file.type;
            }

            const { data: { session }, error: sessionError } = await supabase.auth.getSession();
            if (sessionError || !session?.user.id) throw new Error("Sessão expirada. Entre novamente.");
            const assetNamespace = type === 'avatar' ? 'avatars' : 'banners';
            const fileExtension = contentType === 'image/jpeg' ? 'jpg' : contentType.slice('image/'.length);
            const filePath = `${session.user.id}/${assetNamespace}/${crypto.randomUUID()}.${fileExtension}`;
            const profileMediaStorage = supabase.storage.from(PROFILE_MEDIA_BUCKET);
            const { error: uploadError } = await profileMediaStorage
                .upload(filePath, uploadImage, { contentType });
            if (uploadError) {
                console.error("Falha no Storage ao enviar imagem do perfil:", uploadError);
                throw new Error("Não foi possível enviar a imagem. Tente novamente.");
            }
            const { data: { publicUrl: finalUrl } } = profileMediaStorage.getPublicUrl(filePath);
            if (!finalUrl) throw new Error('O Storage não retornou uma URL para a imagem.');

            setFormData(prev => ({
                ...prev,
                [fieldKey]: finalUrl
            }));

            // Auto-salva permanentemente na conta e na tabela profiles
            await persistOwnProfile(supabase, session?.user?.id, { [fieldKey]: finalUrl }, { [fieldKey]: finalUrl });

            showToast(`${type === 'avatar' ? 'Foto de perfil' : 'Banner'} atualizado com sucesso!`);
        } catch (error) {
            console.error("Erro no processamento da imagem:", error);
            setFormData(prev => ({ ...prev, [fieldKey]: previousValue }));
            showToast(error instanceof Error ? error.message : "Erro ao processar imagem.");
        } finally {
            URL.revokeObjectURL(instantPreviewUrl);
            setLoading(false);
        }
    };

    const handleRemoveBanner = async (e: React.MouseEvent) => {
        e.stopPropagation();
        try {
            const { data: { session } } = await supabase.auth.getSession();
            await persistOwnProfile(supabase, session?.user?.id, { banner_url: "" }, { banner_url: null });
            setFormData(prev => ({ ...prev, banner_url: "" }));
            showToast("Banner restaurado para o padrão.");
        } catch (error) { showToast(error instanceof Error ? error.message : 'Não foi possível restaurar o banner.'); }
    };

    const handleSaveProfile = async () => {
        setLoading(true);
        try {
            const { data: { session } } = await supabase.auth.getSession();
            const userId = session?.user?.id;

            const isClient = profileType !== "Desenvolvedor";
            const isComplete = isClient
                ? !!(formData.name && formData.storeName && formData.cep && formData.address && formData.city)
                : !!(formData.name && formData.bio);

            const socialLinks: Partial<Record<SocialKey, string>> = {};
            for (const key of SOCIAL_KEYS) {
                const raw = formData[key];
                if (!raw?.trim()) continue;
                const normalized = normalizeSocialLink(key, raw);
                if (!normalized) { showToast(`O link de ${SOCIAL_META[key].label} não é válido.`); setLoading(false); return; }
                socialLinks[key] = normalized;
            }
            const profilePayload = {
                name: formData.name,
                email: formData.email,
                avatar_url: formData.avatar_url,
                banner_url: formData.banner_url,
                bio: formData.bio,
                location: formData.location,
                phone: formData.phone,
                website: null,
                twitter: null,
                github: formData.github,
                instagram: formData.instagram,
                facebook: formData.facebook,
                tiktok: formData.tiktok,
                youtube: formData.youtube,
                cnpj: formData.cnpj,
                storeName: formData.storeName,
                segment: formData.segment,
                cep: formData.cep,
                address: formData.address,
                number: formData.number,
                complement: formData.complement,
                neighborhood: formData.neighborhood,
                city: formData.city,
                state: formData.state,
                linkedin: formData.linkedin,
                portfolio: formData.portfolio,
                experience: formData.experience,
                skills,
                completed: isComplete,
                likes_private: likesPrivate
            };

            // 1. Salva nos metadados permanentes da conta no Supabase Auth
            await persistOwnProfile(supabase, userId, profilePayload, {
                        name: formData.name || null,
                        bio: formData.bio || null,
                        location: formData.location || null,
                        avatar_url: formData.avatar_url || null,
                        skills: skills || [],
                        social_links: socialLinks,
                        likes_private: likesPrivate
                    });

            // 3. Salva no localStorage como cache local
            if (profileType === "Desenvolvedor") {
                localStorage.setItem(await getAccountStorageKey("dev-profile"), JSON.stringify(profilePayload));
            } else {
                localStorage.setItem(await getAccountStorageKey("client-profile"), JSON.stringify(profilePayload));
                localStorage.setItem("susanoo_store_profile_completed", isComplete ? "true" : "false");
                localStorage.setItem(await getAccountStorageKey("store-profile-completed"), isComplete ? "true" : "false");
                window.dispatchEvent(new Event("profileCompletedChanged"));
            }

            window.dispatchEvent(new Event("accountIdentityChanged"));
            showToast("Mudanças salvas com sucesso!");
            setOriginalData(JSON.stringify({ formData, skills }));
        } catch (error: any) {
            console.error("Erro ao salvar perfil:", error);
            showToast("Erro ao salvar o perfil.");
        } finally {
            setLoading(false);
        }
    };

    const navigateToPending = (targetUrl: string) => {
        try {
            const url = new URL(targetUrl, window.location.href);
            if (url.origin === window.location.origin) {
                router.push(url.pathname + url.search);
                return;
            }
        } catch (e) {}
        window.location.href = targetUrl;
    };

    const handleSaveAndNavigate = async () => {
        setIsSavingAndNavigating(true);
        await handleSaveProfile();
        sessionStorage.setItem("susanoo_flash_toast", "Mudanças salvas com sucesso!");
        setIsSavingAndNavigating(false);
        setShowUnsavedModal(false);
        if (pendingUrl) {
            navigateToPending(pendingUrl);
        }
    };

    const handleDiscardAndNavigate = () => {
        if (originalData) {
            try {
                const parsed = JSON.parse(originalData);
                if (parsed.formData) setFormData(parsed.formData);
                if (parsed.skills) setSkills(parsed.skills);
            } catch (e) {}
        }
        setShowUnsavedModal(false);
        if (pendingUrl) {
            navigateToPending(pendingUrl);
        }
    };

    if (initialLoading) return <PageSkeleton variant="profile" />;

    const isClient = profileType !== "Desenvolvedor";
    const update = (key: keyof typeof formData) => (value: string) => setFormData(prev => ({ ...prev, [key]: value }));
    const displayName = (isClient && formData.storeName) || formData.name || "Seu perfil";
    const subtitle = isClient
        ? [formData.storeName && formData.name !== formData.storeName ? formData.name : null, formData.segment].filter(Boolean).join(" · ")
        : skills.slice(0, 3).join(" · ");

    const checklist = isClient
        ? [
            { label: "Foto de perfil", done: Boolean(formData.avatar_url) },
            { label: "Nome da loja", done: Boolean(formData.storeName) },
            { label: "Segmento", done: Boolean(formData.segment) },
            { label: "Descrição", done: Boolean(formData.bio) },
            { label: "Telefone", done: digits(formData.phone).length >= 10 },
            { label: "Endereço completo", done: Boolean(formData.cep && formData.address && formData.number && formData.city) },
        ]
        : [
            { label: "Foto de perfil", done: Boolean(formData.avatar_url) },
            { label: "Nome completo", done: Boolean(formData.name) },
            { label: "Bio", done: Boolean(formData.bio) },
            { label: "Especialidades", done: skills.length > 0 },
            { label: "GitHub ou LinkedIn", done: Boolean(formData.github || formData.linkedin) },
            { label: "Telefone", done: digits(formData.phone).length >= 10 },
        ];
    const completed = checklist.filter(item => item.done).length;
    const completion = Math.round((completed / checklist.length) * 100);

    const tabs: { key: typeof activeTab; label: string; count?: number }[] = [
        { key: "Informações", label: "Informações" },
        { key: "Curtidos", label: "Curtidos", count: likedProjects.length },
        { key: "Minhas Compras", label: isClient ? "Meus projetos" : "Projetos", count: myProjects.length },
    ];

    const stats = [
        { icon: <FolderKanban className="h-3.5 w-3.5" />, label: myProjects.length === 1 ? "1 projeto" : `${myProjects.length} projetos` },
        { icon: <Heart className="h-3.5 w-3.5" />, label: likedProjects.length === 1 ? "1 curtido" : `${likedProjects.length} curtidos` },
        memberSince ? { icon: <CalendarDays className="h-3.5 w-3.5" />, label: `Desde ${new Date(memberSince).toLocaleDateString("pt-BR", { month: "short", year: "numeric" }).replace(".", "")}` } : null,
    ].filter(Boolean) as { icon: React.ReactNode; label: string }[];

    return (
        <MotionConfig>
        <div className="w-full flex-1 overflow-y-auto bg-background pb-28 text-foreground">
            {/* Banner */}
            <div className="group relative h-40 w-full overflow-hidden border-b border-surface-border sm:h-48">
                {formData.banner_url ? (
                    <ProgressiveImage src={formData.banner_url} alt={`Banner do perfil de ${formData.name || "usuário"}`} loading="eager" className="h-full w-full object-cover" />
                ) : (
                    <div className="h-full w-full bg-[radial-gradient(80%_120%_at_100%_0%,color-mix(in_srgb,var(--accent)_28%,transparent),transparent_60%),linear-gradient(180deg,color-mix(in_srgb,var(--foreground)_6%,var(--background)),var(--background))]" />
                )}
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent" />
                <input type="file" ref={bannerInputRef} hidden accept="image/jpeg,image/png,image/webp,image/avif" onChange={(e) => handleImageUpload(e, 'banner')} />
                <div className="absolute right-4 top-4 flex gap-2 opacity-100 transition-opacity sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100">
                    {formData.banner_url && (
                        <button type="button" onClick={handleRemoveBanner} className="flex h-8 items-center gap-1.5 rounded-lg bg-black/55 px-3 text-xs font-medium text-white/85 backdrop-blur-md transition-colors hover:bg-black/70 hover:text-white">
                            <Trash2 className="h-3.5 w-3.5" /> Remover
                        </button>
                    )}
                    <button type="button" onClick={() => bannerInputRef.current?.click()} className="flex h-8 items-center gap-1.5 rounded-lg bg-black/55 px-3 text-xs font-medium text-white backdrop-blur-md transition-colors hover:bg-black/70">
                        <Camera className="h-3.5 w-3.5" /> {formData.banner_url ? "Trocar capa" : "Adicionar capa"}
                    </button>
                </div>
            </div>

            <div className="mx-auto w-full max-w-5xl px-4 sm:px-6">
                {/* Identidade */}
                <div className="flex flex-col gap-4 sm:flex-row sm:items-end">
                    <div className="relative -mt-12 shrink-0 sm:-mt-14">
                        <input type="file" ref={avatarInputRef} hidden accept="image/jpeg,image/png,image/webp,image/avif" onChange={(e) => handleImageUpload(e, 'avatar')} />
                        <button type="button" onClick={() => avatarInputRef.current?.click()} aria-label="Trocar foto de perfil" className="group relative flex h-24 w-24 items-center justify-center overflow-hidden rounded-full bg-surface text-2xl font-semibold uppercase text-foreground/55 ring-4 ring-background sm:h-28 sm:w-28">
                            {formData.avatar_url ? (
                                <ProgressiveImage src={formData.avatar_url} alt={`Foto de perfil de ${formData.name || "usuário"}`} loading="eager" decoding="async" className="h-full w-full object-cover" />
                            ) : (
                                (formData.name || "?").slice(0, 2)
                            )}
                            <span className="absolute inset-0 flex items-center justify-center bg-black/55 text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
                                <Camera className="h-5 w-5" />
                            </span>
                        </button>
                    </div>
                    <div className="min-w-0 flex-1 pb-1">
                        <h1 className="truncate text-2xl font-semibold tracking-[-0.02em]">{displayName}</h1>
                        {subtitle && <p className="mt-0.5 truncate text-sm text-foreground/70">{subtitle}</p>}
                        <ul className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-foreground/60">
                            {formData.location && <li className="flex items-center gap-1.5"><MapPin className="h-3.5 w-3.5" /> {formData.location}</li>}
                            {stats.map(stat => <li key={stat.label} className="flex items-center gap-1.5">{stat.icon} {stat.label}</li>)}
                        </ul>
                    </div>
                </div>

                {/* Abas */}
                <div role="tablist" aria-label="Seções do perfil" className="mt-8 flex gap-1 border-b border-surface-border">
                    {tabs.map(tab => {
                        const active = activeTab === tab.key;
                        return (
                            <button
                                key={tab.key}
                                role="tab"
                                aria-selected={active}
                                type="button"
                                onClick={() => setActiveTab(tab.key)}
                                className={`relative flex h-10 items-center gap-2 px-3 text-sm transition-colors ${active ? "text-foreground" : "text-foreground/60 hover:text-foreground/80"}`}
                            >
                                {tab.label}
                                {tab.count !== undefined && tab.count > 0 && <span className="rounded-full bg-foreground/[0.07] px-1.5 text-[11px] tabular-nums text-foreground/70">{tab.count}</span>}
                                {active && <motion.span layoutId="profile-tab-indicator" className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-foreground" transition={{ type: "spring", stiffness: 500, damping: 40 }} />}
                            </button>
                        );
                    })}
                </div>

                <AnimatePresence mode="wait">
                    {activeTab === "Informações" && (
                        <motion.div key="informacoes" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.18 }} className="grid gap-10 pt-8 lg:grid-cols-[1fr_280px]">
                            <div>
                                <Section
                                    title={isClient ? "Empresa" : "Sobre você"}
                                    description={isClient ? "Usado em contratos, notas e na identificação dos seus projetos." : "Como você aparece para clientes e para a equipe."}
                                >
                                    <Field label={isClient ? "Razão social ou nome" : "Nome completo"} value={formData.name} onChange={update("name")} autoComplete={isClient ? "organization" : "name"} maxLength={120} />
                                    {isClient && (
                                        <>
                                            <div className="grid gap-4 sm:grid-cols-2">
                                                <Field label="Nome da loja" value={formData.storeName} onChange={update("storeName")} placeholder="Como seus clientes conhecem você" maxLength={80} />
                                                <Field label="CNPJ" optional value={formData.cnpj} onChange={value => setFormData(prev => ({ ...prev, cnpj: maskCnpj(value) }))} placeholder="00.000.000/0000-00" inputMode="numeric" />
                                            </div>
                                            <Field label="Segmento" value={formData.segment} onChange={update("segment")} placeholder="Ex.: moda, alimentação, serviços" maxLength={60} />
                                        </>
                                    )}
                                    <Field label={isClient ? "Descrição" : "Bio"} textarea maxLength={280} value={formData.bio} onChange={update("bio")} placeholder={isClient ? "O que sua empresa faz, em uma ou duas frases" : "Sua experiência e o tipo de projeto que você faz"} />
                                </Section>

                                {isClient && (
                                    <Section title="Endereço" description="Digite o CEP e preenchemos o resto para você.">
                                        <div className="grid gap-4 sm:grid-cols-[160px_1fr]">
                                            <Field
                                                label="CEP"
                                                value={formData.cep}
                                                onChange={value => { userManuallyTypedCep.current = true; setFormData(prev => ({ ...prev, cep: maskCep(value) })); }}
                                                placeholder="00000-000"
                                                inputMode="numeric"
                                                autoComplete="postal-code"
                                                trailing={cepLoading ? <Loader2 className="h-4 w-4 animate-spin text-foreground/55" /> : null}
                                            />
                                            <Field label="Logradouro" value={formData.address} onChange={update("address")} placeholder="Rua, avenida…" autoComplete="address-line1" />
                                        </div>
                                        <div className="grid gap-4 sm:grid-cols-[120px_1fr]">
                                            <Field label="Número" value={formData.number} onChange={update("number")} inputMode="numeric" maxLength={10} />
                                            <Field label="Complemento" optional value={formData.complement} onChange={update("complement")} placeholder="Sala, andar, bloco" autoComplete="address-line2" />
                                        </div>
                                        <div className="grid gap-4 sm:grid-cols-[1fr_1fr_1fr]">
                                            <Field label="Bairro" value={formData.neighborhood} onChange={update("neighborhood")} />
                                            <Field label="Cidade" value={formData.city} onChange={raw => { const value = raw.replace(/[0-9]/g, ""); setFormData(prev => ({ ...prev, city: value, location: value && prev.state ? `${value}, ${prev.state}` : prev.location })); }} autoComplete="address-level2" />
                                            <div className="block">
                                                <span className="mb-1.5 block text-[13px] font-medium text-foreground/70">Estado</span>
                                                <SelectMenu searchable value={formData.state} placeholder="Selecione" options={BR_STATES.map(st => ({ value: st.uf, label: st.name, hint: st.uf }))} onChange={uf => setFormData(prev => ({ ...prev, state: uf, location: prev.city && uf ? `${prev.city}, ${uf}` : prev.location }))} />
                                            </div>
                                        </div>
                                    </Section>
                                )}

                                {!isClient && (
                                    <Section title="Especialidades" description="Tecnologias e áreas em que você trabalha.">
                                        {skills.length > 0 && (
                                            <div className="flex flex-wrap gap-1.5">
                                                <AnimatePresence initial={false}>
                                                    {skills.map(sk => (
                                                        <motion.span key={sk} layout initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.9 }} className="flex items-center gap-1 rounded-md border border-surface-border px-2 py-1 text-xs">
                                                            {sk}
                                                            <button type="button" onClick={() => removeSkill(sk)} aria-label={`Remover ${sk}`} className="text-foreground/55 hover:text-foreground"><X className="h-3 w-3" /></button>
                                                        </motion.span>
                                                    ))}
                                                </AnimatePresence>
                                            </div>
                                        )}
                                        <label className="block">
                                            <span className="sr-only">Adicionar especialidade</span>
                                            <input value={newSkill} onChange={e => setNewSkill(e.target.value)} onKeyDown={handleAddSkill} placeholder="Digite e pressione Enter" className={`${fieldClass} h-9`} />
                                        </label>
                                    </Section>
                                )}

                                <Section title="Contato" description={isClient ? "Como a equipe fala com você sobre os seus projetos." : "Visível para clientes com quem você trabalha."}>
                                    <div className="grid gap-4 sm:grid-cols-2">
                                        <Field label="E-mail" type="email" value={formData.email} onChange={update("email")} autoComplete="email" />
                                        <Field label="Telefone ou WhatsApp" value={formData.phone} onChange={value => setFormData(prev => ({ ...prev, phone: maskPhone(value) }))} placeholder="(11) 90000-0000" inputMode="tel" autoComplete="tel" />
                                    </div>
                                </Section>

                                {!isClient && ownUserId && (
                                    <Section title="Meus sites publicados" description="Sites seus aprovados no marketplace e na vitrine. Aparecem no seu perfil público.">
                                        <DeveloperSitesGallery developerId={ownUserId} emptyText="Você ainda não publicou nenhum site." />
                                    </Section>
                                )}

                                <Section title="Redes sociais" description="Opcional. Aparecem no seu perfil público.">
                                    <div className="grid gap-4 sm:grid-cols-2">
                                        {SOCIAL_KEYS.map(key => (
                                            <Field key={key} label={SOCIAL_META[key].label} value={formData[key]} onChange={update(key)} placeholder={SOCIAL_META[key].placeholder} autoComplete="off" />
                                        ))}
                                    </div>
                                </Section>
                            </div>

                            {/* Lateral */}
                            <aside className="space-y-4 lg:sticky lg:top-6 lg:self-start">
                                <div className="rounded-xl border border-surface-border p-4">
                                    <div className="flex items-baseline justify-between">
                                        <h3 className="text-sm font-semibold">{completion === 100 ? "Perfil completo" : "Complete seu perfil"}</h3>
                                        <span className="text-xs tabular-nums text-foreground/60">{completed}/{checklist.length}</span>
                                    </div>
                                    <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-foreground/[0.07]" role="progressbar" aria-valuenow={completion} aria-valuemin={0} aria-valuemax={100} aria-label="Perfil preenchido">
                                        <motion.div className={`h-full rounded-full ${completion === 100 ? "bg-emerald-500" : "bg-accent"}`} initial={false} animate={{ width: `${completion}%` }} transition={{ type: "spring", stiffness: 120, damping: 20 }} />
                                    </div>
                                    <ul className="mt-3 space-y-1.5">
                                        {checklist.map(item => (
                                            <li key={item.label} className={`flex items-center gap-2 text-[13px] ${item.done ? "text-foreground/55" : "text-foreground/75"}`}>
                                                <AnimatePresence mode="wait" initial={false}>
                                                    {item.done ? (
                                                        <motion.span key="done" initial={{ scale: 0.5, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.5, opacity: 0 }} className="flex"><CheckCircle2 className="h-4 w-4 text-emerald-500" /></motion.span>
                                                    ) : (
                                                        <motion.span key="todo" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex"><Circle className="h-4 w-4 text-foreground/25" /></motion.span>
                                                    )}
                                                </AnimatePresence>
                                                <span className={item.done ? "line-through decoration-foreground/20" : ""}>{item.label}</span>
                                            </li>
                                        ))}
                                    </ul>
                                </div>

                                <nav aria-label="Atalhos" className="overflow-hidden rounded-xl border border-surface-border">
                                    <Link href="/projects" className="flex items-center gap-3 px-4 py-3 text-[13px] text-foreground/75 transition-colors hover:bg-foreground/[0.04] hover:text-foreground">
                                        <FolderKanban className="h-4 w-4 text-foreground/55" /> <span className="flex-1">Meus projetos</span> <ArrowRight className="h-3.5 w-3.5 text-foreground/45" />
                                    </Link>
                                    <Link href="/chat" className="flex items-center gap-3 border-t border-surface-border px-4 py-3 text-[13px] text-foreground/75 transition-colors hover:bg-foreground/[0.04] hover:text-foreground">
                                        <MessageSquare className="h-4 w-4 text-foreground/55" /> <span className="flex-1">Falar com o suporte</span> <ArrowRight className="h-3.5 w-3.5 text-foreground/45" />
                                    </Link>
                                </nav>
                            </aside>
                        </motion.div>
                    )}

                    {activeTab === "Curtidos" && (
                        <motion.div key="curtidos" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.18 }} className="pt-8">
                            <label className="mb-6 flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-surface-border px-4 py-3">
                                <span className="flex items-center gap-3">
                                    <Lock className="h-4 w-4 text-foreground/55" />
                                    <span>
                                        <span className="block text-sm">Curtidas privadas</span>
                                        <span className="block text-xs text-foreground/60">Outras pessoas não verão o que você curtiu.</span>
                                    </span>
                                </span>
                                <input
                                    type="checkbox"
                                    role="switch"
                                    checked={likesPrivate}
                                    onChange={async (e) => {
                                        const previousValue = likesPrivate;
                                        const nextValue = e.target.checked;
                                        setLikesPrivate(nextValue);
                                        const { data: { session }, error: sessionError } = await supabase.auth.getSession();
                                        if (sessionError || !session?.user?.id) {
                                            setLikesPrivate(previousValue);
                                            showToast("Não foi possível confirmar sua sessão. A privacidade não foi alterada.");
                                            return;
                                        }
                                        const { error } = await supabase.from('profiles').update({ likes_private: nextValue }).eq('id', session.user.id);
                                        if (error) {
                                            setLikesPrivate(previousValue);
                                            showToast("Não foi possível salvar a privacidade das curtidas.");
                                            return;
                                        }
                                        showToast(nextValue ? "Curtidas agora são privadas." : "Curtidas agora são públicas.");
                                    }}
                                    className="peer sr-only"
                                />
                                <span aria-hidden="true" className="relative h-5 w-9 shrink-0 rounded-full bg-foreground/15 transition-colors peer-checked:bg-accent peer-focus-visible:ring-2 peer-focus-visible:ring-accent/50 after:absolute after:left-0.5 after:top-0.5 after:h-4 after:w-4 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:after:translate-x-4" />
                            </label>

                            {likesError ? (
                                <div role="alert" className="rounded-xl border border-red-500/20 p-4 text-sm text-red-500">{likesError}</div>
                            ) : likedProjects.length > 0 ? (
                                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                                    {likedProjects.map((proj, index) => (
                                        <motion.div key={favoriteIdentity(proj)} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0, transition: { delay: Math.min(index, 8) * 0.03 } }} className="group relative">
                                            {<button type="button" onClick={() => void unlike(proj)} aria-label={`Descurtir ${proj.name}`} title="Descurtir" className="absolute right-2 top-2 z-10 flex h-8 w-8 items-center justify-center rounded-full bg-black/60 text-red-500 transition-transform active:scale-90"><Heart className="h-4 w-4 fill-current" /></button>}
                                            <button type="button" onClick={() => setQuickView({ id: proj.id, source: proj.catalog_source === "marketplace_templates" ? "marketplace_template" : "project" })} className="block w-full cursor-pointer text-left">
                                            <div className="aspect-[16/10] overflow-hidden rounded-xl border border-surface-border bg-foreground/[0.03] transition-colors group-hover:border-foreground/25">
                                                {proj.cover_url ? (
                                                    <ProgressiveImage src={proj.cover_url} alt={proj.name} className="h-full w-full object-contain" />
                                                ) : (
                                                    <div className="flex h-full items-center justify-center text-2xl font-semibold uppercase text-foreground/10">{proj.name.substring(0, 2)}</div>
                                                )}
                                            </div>
                                            <h4 className="mt-2.5 truncate text-sm font-medium transition-colors group-hover:text-accent">{proj.name}</h4>
                                            </button>
                                        </motion.div>
                                    ))}
                                </div>
                            ) : (
                                <EmptyState icon={<Heart className="h-5 w-5" />} title="Nenhum projeto curtido" description="Curta sites no Marketplace para encontrá-los aqui depois." action={{ label: "Explorar Marketplace", href: "/marketplace" }} />
                            )}
                        </motion.div>
                    )}

                    {activeTab === "Minhas Compras" && (
                        <motion.div key="minhas-compras" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.18 }} className="space-y-5 pt-8">
                            {projectProgressError && <p role="alert" className="rounded-xl border border-red-500/20 p-4 text-sm text-red-500">Não foi possível carregar o progresso dos projetos. <button type="button" onClick={() => void loadProfile()} className="ml-1 underline">Tentar novamente</button></p>}
                            {!WORK_ITEMS_READ_ENABLED && <p role="status" className="rounded-xl border border-amber-500/20 p-4 text-sm text-amber-600">O progresso ficará disponível após a verificação do acesso protegido às tarefas.</p>}

                            {myProjects.length > 0 ? (
                                <>
                                    <div className="flex items-center justify-between">
                                        <p className="text-sm text-foreground/65">Sites e templates adquiridos por você.</p>
                                        <Link href="/projects" className="flex items-center gap-1 text-[13px] text-foreground/60 transition-colors hover:text-foreground">Abrir painel <ExternalLink className="h-3.5 w-3.5" /></Link>
                                    </div>
                                    <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                                        {myProjects.map((proj, index) => {
                                            const progress = projectProgress.get(proj.id) ?? emptyTaskProgress();
                                            const showProgress = WORK_ITEMS_READ_ENABLED && !projectProgressError && progress.hasTasks;
                                            return (
                                                <motion.button
                                                    type="button"
                                                    key={proj.id}
                                                    onClick={() => router.push(`/timeline?project=${proj.id}`)}
                                                    initial={{ opacity: 0, y: 8 }}
                                                    animate={{ opacity: 1, y: 0, transition: { delay: Math.min(index, 8) * 0.03 } }}
                                                    className="group text-left"
                                                >
                                                    <div className="aspect-[16/10] overflow-hidden rounded-xl border border-surface-border bg-foreground/[0.03] transition-colors group-hover:border-foreground/25">
                                                        {proj.cover_url ? (
                                                            <ProgressiveImage src={proj.cover_url} alt={proj.name} className="h-full w-full object-contain" />
                                                        ) : (
                                                            <div className="flex h-full items-center justify-center text-2xl font-semibold uppercase text-foreground/10">{proj.name.substring(0, 2)}</div>
                                                        )}
                                                    </div>
                                                    <div className="mt-2.5 flex items-center justify-between gap-3">
                                                        <h4 className="truncate text-sm font-medium">{proj.name}</h4>
                                                        <span className="shrink-0 text-xs tabular-nums text-foreground/60">{showProgress ? `${progress.progressPercent ?? 0}%` : "Sem tarefas"}</span>
                                                    </div>
                                                    {showProgress && (
                                                        <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-foreground/[0.07]">
                                                            <motion.div className="h-full rounded-full bg-accent" initial={{ width: 0 }} animate={{ width: `${progress.progressPercent ?? 0}%` }} transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1], delay: 0.1 }} />
                                                        </div>
                                                    )}
                                                </motion.button>
                                            );
                                        })}
                                    </div>
                                </>
                            ) : (
                                <EmptyState icon={<ShoppingBag className="h-5 w-5" />} title="Nenhum projeto ainda" description="Quando você adquirir um site ou template, ele aparece aqui com o progresso." action={{ label: "Ver Marketplace", href: "/marketplace" }} />
                            )}
                        </motion.div>
                    )}
                </AnimatePresence>
            </div>

            {/* Barra de alterações não salvas */}
            <AnimatePresence>
                {isDirty && !showUnsavedModal && (
                    <motion.div
                        initial={{ opacity: 0, y: 24 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: 24 }}
                        transition={{ type: "spring", stiffness: 420, damping: 34 }}
                        role="region"
                        aria-label="Alterações não salvas"
                        className="fixed inset-x-0 bottom-5 z-[9990] mx-auto flex w-[min(560px,calc(100%-2rem))] items-center gap-3 rounded-xl border border-surface-border bg-background/95 py-2 pl-4 pr-2 shadow-[0_16px_40px_-12px_rgba(0,0,0,0.6)] backdrop-blur-md"
                    >
                        <span className="h-2 w-2 shrink-0 rounded-full bg-amber-500" aria-hidden="true" />
                        <p className="min-w-0 flex-1 truncate text-sm text-foreground/80">Você tem alterações não salvas</p>
                        <button type="button" onClick={handleDiscardAndNavigate} className="h-8 rounded-lg px-3 text-[13px] text-foreground/70 transition-colors hover:bg-foreground/5 hover:text-foreground">Descartar</button>
                        <button type="button" onClick={handleSaveProfile} disabled={loading} className="flex h-8 items-center gap-1.5 rounded-lg bg-foreground px-3.5 text-[13px] font-medium text-background transition-opacity hover:opacity-90 disabled:opacity-50">
                            {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Salvar
                        </button>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* Confirmação ao sair com alterações */}
            <AnimatePresence>
                {showUnsavedModal && (
                    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[99999] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="unsaved-title">
                        <motion.div initial={{ scale: 0.96, opacity: 0, y: 8 }} animate={{ scale: 1, opacity: 1, y: 0 }} exit={{ scale: 0.98, opacity: 0 }} className="relative w-full max-w-sm rounded-2xl border border-surface-border bg-background p-6 shadow-2xl">
                            <button type="button" onClick={() => setShowUnsavedModal(false)} aria-label="Fechar" className="absolute right-3 top-3 rounded-lg p-1.5 text-foreground/55 hover:bg-foreground/5 hover:text-foreground"><X className="h-4 w-4" /></button>
                            <span className="mb-4 flex h-10 w-10 items-center justify-center rounded-full bg-amber-500/10 text-amber-500"><AlertTriangle className="h-5 w-5" /></span>
                            <h3 id="unsaved-title" className="text-base font-semibold">Sair sem salvar?</h3>
                            <p className="mt-1.5 text-sm leading-relaxed text-foreground/70">Suas alterações no perfil serão perdidas.</p>
                            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                                <button type="button" onClick={handleDiscardAndNavigate} className="h-9 rounded-lg px-3.5 text-sm text-foreground/60 hover:bg-red-500/10 hover:text-red-500">Descartar</button>
                                <button type="button" onClick={handleSaveAndNavigate} disabled={isSavingAndNavigating || loading} className="flex h-9 items-center justify-center gap-2 rounded-lg bg-foreground px-4 text-sm font-medium text-background hover:opacity-90 disabled:opacity-60">
                                    {isSavingAndNavigating && <Loader2 className="h-4 w-4 animate-spin" />} Salvar e sair
                                </button>
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* Toast */}
            <AnimatePresence>
                {toastMessage && (
                    <motion.div
                        role="status"
                        initial={{ opacity: 0, y: 12, scale: 0.98 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 8 }}
                        className={`fixed right-5 z-[9999] flex max-w-sm items-center gap-2 rounded-lg border border-surface-border bg-background px-3.5 py-2.5 text-sm shadow-xl ${isDirty ? "bottom-20" : "bottom-5"}`}
                    >
                        <Check className="h-4 w-4 shrink-0 text-emerald-500" /> {toastMessage}
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
        <ProductQuickView target={quickView} onClose={() => setQuickView(null)} />
        </MotionConfig>
    );
}

function EmptyState({ icon, title, description, action }: { icon: React.ReactNode; title: string; description: string; action?: { label: string; href: string } }) {
    return (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-surface-border px-6 py-16 text-center">
            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-foreground/[0.06] text-foreground/55">{icon}</span>
            <h3 className="mt-4 text-sm font-semibold">{title}</h3>
            <p className="mt-1 max-w-xs text-[13px] text-foreground/60">{description}</p>
            {action && (
                <Link href={action.href} className="mt-5 inline-flex h-9 items-center gap-1.5 rounded-lg border border-surface-border px-3.5 text-[13px] font-medium transition-colors hover:bg-foreground/5">
                    {action.label} <ArrowRight className="h-3.5 w-3.5" />
                </Link>
            )}
        </div>
    );
}
