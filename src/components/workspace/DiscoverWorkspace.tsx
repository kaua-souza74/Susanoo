"use client";
import { isProjectCancelled } from "@/lib/project-stage";
import Link from "next/link";
import { ProgressiveImage } from "@/components/ui/progressive-image";
import { PageSkeleton } from "@/components/ui/skeleton";
import { MarketplaceCatalogSkeleton, MarketplacePageSkeleton } from "@/components/marketplace/MarketplaceLoadingSkeleton";
import CommandButton from "@/components/ui/command-button";
import { useEffect, useState, useRef, useMemo, Suspense } from "react";
import {
  Search,
  ExternalLink,
  ShoppingCart,
  Check,
  Heart,
  ShoppingBag,
  ArrowLeft,
  User,
  CheckCircle2,
  Plus,
  ChevronDown,
  WandSparkles,
  ArrowRight,
  ArrowUpRight,
  Eye,
  Download,
  LoaderCircle,
} from "lucide-react";
import { motion, AnimatePresence, MotionConfig } from "framer-motion";
import { rememberPostAuthPath } from "@/lib/post-auth";
import { supabase } from "@/lib/supabase";
import { useCart } from "@/components/CartContext";
import { ALL_COMMERCE_TYPES, matchProjectCommerceType } from "@/lib/commerceCategories";
import { ClientInterestSurveyModal } from "@/components/ClientInterestSurveyModal";
import { useRouter, useSearchParams } from "next/navigation";
import { getAccountStorageKey } from "@/lib/account";
import { setProjectLike, loadLikedProjects, favoriteIdentity } from "@/lib/profile-social.mjs";
import { ReviewsSection } from "@/components/ReviewsSection";
import { DashboardHeaderActions } from "@/components/DashboardHeaderActions";
import { CustomSiteRequestModal } from "@/components/CustomSiteRequestModal";
import { getPublicSiteUrl, isMarketplaceSimulationEnabled } from "@/lib/commerce/marketplace-simulation.mjs";
import { loadApprovedTemplates } from "@/lib/commerce/catalog-contract.mjs";
import DeveloperHome from "@/components/workspace/DeveloperHome";
import { ProductGallery } from "@/components/workspace/ProductGallery";

const DEVELOPMENT_SIMULATION = isMarketplaceSimulationEnabled(process.env.NODE_ENV, process.env.NEXT_PUBLIC_SUSANOO_DEV_BUSINESS_WRITES);

const normalizeSearchValue = (value: unknown) =>
  String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

const getProjectPrice = (value: unknown) => {
  const price = Number(value);
  return Number.isFinite(price) ? price : 0;
};
const formatCatalogPrice = (value: unknown) => {
  if (value === null || value === undefined || value === "" || !Number.isFinite(Number(value))) return "Sob consulta";
  return `R$ ${Number(value).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

type DiscoverMode = "marketplace" | "developer-dashboard";
type MarketplaceTemplateRow = {
  id: string;
  dev_id: string;
  name: string;
  description: string | null;
  category: string | null;
  demo_url: string | null;
  delivery_type: string | null;
  price: number | string | null;
  tags: string[] | null;
  cover_images: string[] | null;
  status: string;
  created_at: string;
  updated_at: string | null;
  specifications?: { label: string; val: string }[];
  installments?: number | null;
};

function DiscoverHomeContent({ mode }: { mode: DiscoverMode }) {
   const router = useRouter();
   const searchParams = useSearchParams();
   const [selectedType, setSelectedType] = useState<string>("all");
   const [selectedOrigin, setSelectedOrigin] = useState<string>("all");
   const [isTypeMenuOpen, setIsTypeMenuOpen] = useState(false);
   const [typeSearch, setTypeSearch] = useState("");
   const typeMenuRef = useRef<HTMLDivElement>(null);
   const [search, setSearch] = useState("");
   const [projects, setProjects] = useState<any[]>([]);
   const [productViewsCount, setProductViewsCount] = useState(0);
   const [loading, setLoading] = useState(true);
   const [catalogError, setCatalogError] = useState<string | null>(null);
   const [catalogRetry, setCatalogRetry] = useState(0);
   const [toastMsg, setToastMsg] = useState<string | null>(null);
   const [toastShowLikesLink, setToastShowLikesLink] = useState(false);
   const [activeProduct, setActiveProduct] = useState<any | null>(null);
   const [activeTab, setActiveTab] = useState<"detalhes" | "especificacoes" | "comentarios">("detalhes");
   const [likedProjectIds, setLikedProjectIds] = useState<string[]>([]);
    const [persistedLikedProjectIds, setPersistedLikedProjectIds] = useState<string[]>([]);
    const [likesLoadError, setLikesLoadError] = useState(false);
   const [purchasedProjects, setPurchasedProjects] = useState<any[]>([]);
   const [purchasedTemplateIds, setPurchasedTemplateIds] = useState<string[]>([]);
   const [completedTemplatePurchaseIds, setCompletedTemplatePurchaseIds] = useState<string[]>([]);
   const [downloadPendingId, setDownloadPendingId] = useState<string | null>(null);
   const [downloadError, setDownloadError] = useState<string | null>(null);
   const [customRequestOpen, setCustomRequestOpen] = useState(() => searchParams.get("customRequest") === "1");
   // Desenvolvedores também compram; só não podem comprar o que eles mesmos publicaram.
   const [viewerId, setViewerId] = useState<string | null>(null);
   const [isGuest, setIsGuest] = useState(false);
   const isOwnListing = (p: any) => Boolean(viewerId && p?.developer_id === viewerId);

   const { addToCart, items } = useCart();
  const activeSpecifications = useMemo(() => {
    const raw: unknown = activeProduct?.specifications;
    if (Array.isArray(raw)) return raw.map((entry) => ({ label: String(entry?.label ?? ""), val: String(entry?.val ?? "") }));
    if (raw && typeof raw === "object") return Object.entries(raw as Record<string, unknown>).map(([label, val]) => ({ label, val: String(val ?? "") }));
    return [];
  }, [activeProduct]);
  const activeSiteUrl = getPublicSiteUrl(activeProduct);

   const isPurchased = (proj: any) => {
     if (!proj) return false;
     if (proj.catalog_source === "marketplace_templates") {
       return purchasedTemplateIds.includes(String(proj.id ?? "").toLowerCase());
     }
     if (proj.catalog_source === "projects_gallery") {
       return purchasedProjects.some((purchase) => purchase.id === proj.id);
     }
     return purchasedProjects.some((purchase) =>
       purchase.id === proj.id ||
       (purchase.name && proj.name && purchase.name.trim().toLowerCase() === proj.name.trim().toLowerCase())
     );
   };

   useEffect(() => {
     const loadAccount = async () => {
       try {
         const { data: { session } } = await supabase.auth.getSession();
         const userId = session?.user?.id;
         setIsGuest(!userId);

         let userPurchasesList: any[] = [];
         if (userId) {
           setViewerId(userId);
           const [projectsResult, marketplacePurchasesResult] = await Promise.all([
             supabase.from("projects").select("id,name,description,status").eq("client_id", userId),
             supabase.from("marketplace_purchases").select("template_id,status").eq("buyer_id", userId),
           ]);
           if (projectsResult.error) {
             console.error("Erro ao carregar compras do usuário:", projectsResult.error);
           } else {
             // Compra estornada não conta: a pessoa pode comprar o modelo de novo.
             userPurchasesList = (projectsResult.data ?? []).filter((project) => !isProjectCancelled(project));
           }
           setPurchasedProjects(userPurchasesList);

           const templateIdsFromProjects = userPurchasesList.flatMap((project) => {
             const source = /Origem: marketplace_template:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\./i.exec(project.description ?? "");
             return source?.[1] ? [source[1].toLowerCase()] : [];
           });
           const templateIdsFromPurchases = marketplacePurchasesResult.error
             ? []
             : (marketplacePurchasesResult.data ?? []).flatMap((purchase) => purchase.status !== "refunded" && typeof purchase.template_id === "string" ? [purchase.template_id.toLowerCase()] : []);
           setPurchasedTemplateIds([...new Set([...templateIdsFromProjects, ...templateIdsFromPurchases])]);
           const completedTemplateIds = marketplacePurchasesResult.error
             ? []
             : (marketplacePurchasesResult.data ?? []).flatMap((purchase) =>
                 purchase.status === "completed" && typeof purchase.template_id === "string"
                   ? [purchase.template_id.toLowerCase()]
                   : [],
               );
           setCompletedTemplatePurchaseIds([...new Set(completedTemplateIds)]);
         } else {
           setPurchasedProjects([]);
           setPurchasedTemplateIds([]);
           setCompletedTemplatePurchaseIds([]);
         }

          const likeKey = await getAccountStorageKey("liked_projects");

         if (userId) {
            const likesResult = await loadLikedProjects(supabase, userId).then(data => ({ data, error: null })).catch(error => ({ data: null, error }));
            const { data: dbLikes, error: likesError } = likesResult;
            if (likesError) {
              console.error("Erro ao carregar curtidas do banco:", likesError.message);
              setLikesLoadError(true);
              const storedLikes = JSON.parse(localStorage.getItem(likeKey) || '[]');
              setLikedProjectIds(storedLikes.map(favoriteIdentity));
              return;
           }

            const databaseLikeIds = (dbLikes ?? []).map(favoriteIdentity);
            setPersistedLikedProjectIds(databaseLikeIds);
            setLikesLoadError(false);
            if (databaseLikeIds.length > 0) {
              setLikedProjectIds(databaseLikeIds);
              return;
            }
         }

         // Curtidas vinculadas por conta — chave única por user.id
         const storedLikes = JSON.parse(localStorage.getItem(likeKey) || '[]');
         setLikedProjectIds(storedLikes.map(favoriteIdentity));
        } catch (error) {
          console.error("Erro ao carregar a conta:", error);
        }
     };
     loadAccount();

     const fetchProjects = async () => {
          try {
            if (mode === "marketplace") {
              const [templateResult, galleryResult] = await Promise.all([
                loadApprovedTemplates(supabase),
                supabase
                  .from("projects")
                  .select("id,name,description,show_in_gallery,created_at,cover_url,deploy_url,domain_url,product_type,video_url")
                  .eq("show_in_gallery", true)
                  .order("created_at", { ascending: false }),
              ]);
              const { data: templates, error: templateError } = templateResult;
              const { data: galleryProjects, error: galleryError } = galleryResult;
              if (templateError || galleryError) {
                setProjects([]);
                setCatalogError(templateError
                  ? "Não foi possível carregar os anúncios aprovados do marketplace."
                  : "Não foi possível carregar os projetos públicos da vitrine.");
                return;
              }
              const templateRows = templates ?? [];
              const seenTemplateIds = new Set<string>();
              const hasInvalidTemplateIdentity = templateRows.some((template: MarketplaceTemplateRow) => {
                const id = typeof template.id === "string" ? template.id.trim() : "";
                if (!id || seenTemplateIds.has(id)) return true;
                seenTemplateIds.add(id);
                return false;
              });
              if (hasInvalidTemplateIdentity) {
                setProjects([]);
                setCatalogError("O catálogo retornou produtos sem identificador único. Atualize a página; se o problema continuar, contate o suporte.");
                return;
              }
              const commercialProducts = templateRows.map((template: MarketplaceTemplateRow) => {
                const coverImages = Array.isArray(template.cover_images) ? template.cover_images.filter((url: unknown): url is string => typeof url === "string") : [];
                return {
                  ...template,
                  catalog_source: "marketplace_templates",
                  developer_id: template.dev_id,
                  product_type: template.delivery_type,
                  deploy_url: template.demo_url,
                  cover_url: coverImages[0] ?? null,
                  photos: coverImages,
                  technologies: Array.isArray(template.tags) ? template.tags : [],
                };
              });
              const galleryRows = galleryProjects ?? [];
              const seenGalleryIds = new Set<string>();
              const hasInvalidGalleryIdentity = galleryRows.some((project: { id?: unknown }) => {
                const id = typeof project.id === "string" ? project.id.trim() : "";
                if (!id || seenGalleryIds.has(id)) return true;
                seenGalleryIds.add(id);
                return false;
              });
              if (hasInvalidGalleryIdentity) {
                setProjects([]);
                setCatalogError("A vitrine retornou projetos sem identificador único. Atualize a página; se o problema continuar, contate o suporte.");
                return;
              }
              const publicPortfolioProjects = galleryRows.map((project: {
                id: string;
                name: string;
                description: string | null;
                cover_url: string | null;
                deploy_url: string | null;
                domain_url: string | null;
                product_type: string | null;
                video_url: string | null;
              }) => ({
                id: project.id,
                name: project.name,
                description: project.description,
                category: "Vitrine",
                catalog_source: "projects_gallery",
                cover_url: project.cover_url,
                deploy_url: project.deploy_url,
                domain_url: project.domain_url,
                product_type: project.product_type,
                video_url: project.video_url,
                price: null,
                tags: [],
                technologies: [],
              }));
              // Modelos de quem tem selo (Verificado ou Equipe Susanoo) aparecem primeiro, sem mudar a ordem entre os demais.
              const sellerIds = [...new Set(commercialProducts.map((product: { dev_id?: string | null }) => product.dev_id).filter(Boolean))] as string[];
              const boosted = new Set<string>();
              if (sellerIds.length) {
                const { data: sellerRows } = await supabase.from("public_profiles").select("id,verified,team_member").in("id", sellerIds);
                for (const row of sellerRows ?? []) if (row.verified || row.team_member) boosted.add(String(row.id));
              }
              const rank = (product: { dev_id?: string | null }) => (product.dev_id && boosted.has(product.dev_id) ? 0 : 1);
              const orderedProducts = commercialProducts.map((product, index) => ({ product, index })).sort((a, b) => rank(a.product) - rank(b.product) || a.index - b.index).map(({ product }) => product);
              setProjects([...orderedProducts, ...publicPortfolioProjects]);
              setCatalogError(null);
              return;
            }

            // O painel do desenvolvedor (DeveloperHome) carrega os próprios dados.
         } catch (err) {
           console.error("Erro ao buscar dados do Supabase:", err);
         } finally {
           setLoading(false);
         }
     };
     fetchProjects();

    // Projects and marketplace_templates are separate contracts; refresh is explicit per view.

      return () => {
        // No channel is opened here because the template publication is not guaranteed in Realtime.
      };
   }, [mode, catalogRetry]);

   const [responsible, setResponsible] = useState<{ id: string; name: string | null; avatar_url: string | null } | null>(null);
   const activeDeveloperId: string | null = typeof activeProduct?.developer_id === "string" ? activeProduct.developer_id : null;
   useEffect(() => {
     setResponsible(null);
     if (!activeDeveloperId) return;
     let cancelled = false;
     supabase
       .from("public_profiles")
       .select("id,name,avatar_url")
       .eq("id", activeDeveloperId)
       .maybeSingle()
       .then(({ data }) => { if (!cancelled && data) setResponsible(data); });
     return () => { cancelled = true; };
   }, [activeDeveloperId]);

   const openProduct = (proj: any) => {
     setActiveProduct(proj);
     setDownloadError(null);
     setProductViewsCount(prev => prev + 1);
     setActiveTab("detalhes");
   };

   const handleDownloadTemplate = async (templateId: string) => {
     const normalizedId = templateId.toLowerCase();
     if (!completedTemplatePurchaseIds.includes(normalizedId) || downloadPendingId) return;

     setDownloadError(null);
     setDownloadPendingId(normalizedId);
     try {
       const { data: { session }, error: sessionError } = await supabase.auth.getSession();
       if (sessionError || !session?.access_token || session.user.is_anonymous) {
         throw new Error("Entre na sua conta para baixar o arquivo.");
       }

       const response = await fetch(`/api/marketplace/templates/${encodeURIComponent(normalizedId)}/download`, {
         method: "GET",
         headers: { Authorization: `Bearer ${session.access_token}` },
         cache: "no-store",
       });
       const payload = await response.json().catch(() => null);
       if (!response.ok || typeof payload?.url !== "string") {
         throw new Error(typeof payload?.error === "string" ? payload.error : "Não foi possível preparar o download.");
       }

       const signedUrl = new URL(payload.url);
       if (signedUrl.protocol !== "https:" && signedUrl.protocol !== "http:") {
         throw new Error("O link de download recebido é inválido.");
       }
       window.location.assign(signedUrl.toString());
     } catch (error) {
       setDownloadError(error instanceof Error ? error.message : "Não foi possível preparar o download.");
     } finally {
       setDownloadPendingId(null);
     }
   };

   const handleAddToCart = async (proj: any, e?: React.MouseEvent) => {
     e?.stopPropagation();
     if (isOwnListing(proj)) {
       setToastMsg("Este site é seu. Você não pode comprar o próprio anúncio.");
       setTimeout(() => setToastMsg(null), 3000);
       return;
     }
     if (isPurchased(proj)) {
       setToastMsg("Este site já está em Minhas Compras.");
       setTimeout(() => setToastMsg(null), 3000);
       return;
     }
      if (proj.catalog_source === "projects_gallery") {
        if (DEVELOPMENT_SIMULATION) {
          await addToCart({ id: proj.id, name: proj.name, price: null, cover_url: proj.cover_url, source: "project" });
        } else {
          setToastMsg("Este site ainda não possui anúncio comercial com preço cadastrado.");
          setTimeout(() => setToastMsg(null), 3000);
        }
        return;
      }
     if (proj.price === null || proj.price === undefined || !Number.isFinite(Number(proj.price))) {
       setToastMsg("Este item ainda não tem preço válido no catálogo.");
       setTimeout(() => setToastMsg(null), 3000);
       return;
     }

     await addToCart({ id: proj.id, name: proj.name, price: getProjectPrice(proj.price), cover_url: proj.cover_url, source: "marketplace_template" });
   };

   const getCartSource = (proj: any) => proj.catalog_source === "projects_gallery" ? "project" : "marketplace_template";
   const isInCart = (proj: any) => items.some(item => item.id === proj.id && item.source === getCartSource(proj));
   const canAddToCart = (proj: any) => proj.catalog_source === "projects_gallery"
     ? DEVELOPMENT_SIMULATION
     : proj.price !== null && proj.price !== undefined && proj.price !== "" && Number.isFinite(Number(proj.price));

   const toggleFavorite = async (project: any) => {
       const { data: { session }, error: sessionError } = await supabase.auth.getSession();
      const userId = session?.user?.id;

        if (sessionError) {
          setToastMsg("Não foi possível validar sua sessão. Tente novamente.");
          setTimeout(() => setToastMsg(null), 3000);
          return;
        }
        if (!userId) {
        setToastMsg("Entre na sua conta para salvar favoritos.");
        setTimeout(() => setToastMsg(null), 3000);
        return;
      }

       if (likesLoadError) {
         setToastMsg("Não foi possível confirmar seus favoritos. Atualize a página e tente novamente.");
         setTimeout(() => setToastMsg(null), 3000);
         return;
       }

      const likeKey = await getAccountStorageKey("liked_projects");
      const stored = JSON.parse(localStorage.getItem(likeKey) || '[]');
       const identity = favoriteIdentity(project);
       const source = project.catalog_source === "marketplace_templates" ? "marketplace_template" : "project";
       const exists = likedProjectIds.includes(identity);
       const existsInDatabase = persistedLikedProjectIds.includes(identity);

      try {
         if (exists && existsInDatabase) {
             await setProjectLike(supabase, userId, project.id, true, source);
             setPersistedLikedProjectIds((current) => current.filter((id) => id !== identity));
         } else if (exists) {
             // Legacy local-only favorites are removed locally without pretending
             // that a database DELETE took place.
        } else {
             await setProjectLike(supabase, userId, project.id, false, source);
             setPersistedLikedProjectIds((current) => [...new Set([...current, identity])]);
        }

         const nextLikedProjects = exists
           ? likedProjectIds.filter((id) => id !== identity)
           : [...likedProjectIds, identity];
         setLikedProjectIds(nextLikedProjects);
         const nextStored = exists
           ? stored.filter((p: any) => favoriteIdentity(p) !== identity)
           : [...stored.filter((p: any) => favoriteIdentity(p) !== identity), { id: project.id, name: project.name, cover_url: project.cover_url, deploy_url: project.deploy_url, catalog_source: project.catalog_source }];
         try { localStorage.setItem(likeKey, JSON.stringify(nextStored)); } catch { /* Database state remains authoritative. */ }
         setToastShowLikesLink(!exists);
         setToastMsg(exists ? `"${project.name}" removido dos favoritos.` : `"${project.name}" adicionado aos favoritos!`);
      } catch (err) {
        if (!(err && typeof err === "object" && "code" in err && err.code === "SUSANOO_DEV_READ_ONLY")) console.error("Erro ao favoritar:", err);
         setToastShowLikesLink(false);
         setToastMsg(err instanceof Error ? err.message : "Erro ao atualizar favorito.");
      }

      setTimeout(() => setToastMsg(null), 3000);
    };

    useEffect(() => {
      if (!loading && projects.length > 0) {
        const prodId = searchParams.get('productId');
        if (prodId) {
          const found = projects.find(p => p.id === prodId);
          if (found) {
            openProduct(found);
          }
        }
      }
    }, [loading, projects, searchParams]);

    // Fechar menu de tipos ao clicar fora
    useEffect(() => {
      const handleClickOutside = (event: MouseEvent) => {
        if (typeMenuRef.current && !typeMenuRef.current.contains(event.target as Node)) {
          setIsTypeMenuOpen(false);
        }
      };
      document.addEventListener("mousedown", handleClickOutside);
      return () => document.removeEventListener("mousedown", handleClickOutside);
    }, []);

    const getTypeCount = (typeKey: string) => {
      if (typeKey === "all") return projects.length;
      return projects.filter(p => matchProjectCommerceType(p, typeKey)).length;
    };

    const getOriginCount = (originKey: string) => {
      if (originKey === "all") return projects.length;
      if (originKey === "curtidos") return projects.filter(p => likedProjectIds.includes(favoriteIdentity(p))).length;
      return projects.filter(p => {
        const isSusanoo = p.is_official === true || p.created_by_susanoo === true || !p.developer_id;
        if (originKey === "susanoo") return isSusanoo;
        if (originKey === "comunidade") return !isSusanoo;
        return true;
      }).length;
    };

    const getProjectTags = (proj: any) => {
      if (proj.catalog_source === "projects_gallery") {
        // Operational project rows do not have a submitted tags field in the
        // Production schema. Do not present status or guessed labels as tags.
        return [];
      }
      if (proj.catalog_source === "marketplace_templates") {
        return Array.isArray(proj.tags)
          ? proj.tags
              .filter((tag: unknown): tag is string => typeof tag === "string")
              .map((tag: string) => tag.trim())
              .filter(Boolean)
              .slice(0, 3)
          : [];
      }
      if (Array.isArray(proj.technologies) && proj.technologies.length > 0) {
        return proj.technologies.slice(0, 3).map((t: string) => t.toLowerCase());
      }
      const tags: string[] = [];
      const cat = (proj.category || "").toLowerCase();
      const name = (proj.name || "").toLowerCase();
      const full = `${name} ${cat}`;

      if (full.includes("barb")) tags.push("barbearia", "agendamento");
      else if (full.includes("confeit") || full.includes("doce")) tags.push("confeitaria", "cardápio");
      else if (full.includes("hamburg") || full.includes("burger")) tags.push("hamburgueria", "delivery");
      else if (full.includes("pizza")) tags.push("pizzaria", "pedidos");
      else if (full.includes("restauran")) tags.push("restaurante", "reservas");
      else if (full.includes("estétic") || full.includes("beleza")) tags.push("estética", "horários");
      else if (full.includes("loja") || full.includes("comércio")) tags.push("e-commerce", "produtos");
      else tags.push("comércio local", "site pronto");

      tags.push("mobile");
      return tags.slice(0, 3);
    };

    const normalizedSearch = normalizeSearchValue(search);
    const filtered = projects.filter(proj => {
       const searchableValues = [
         proj.name,
         proj.category,
         proj.description,
         proj.author_name,
         proj.developer_name,
         ...(Array.isArray(proj.technologies) ? proj.technologies : []),
         ...(Array.isArray(proj.tags) ? proj.tags : proj.tags ? [proj.tags] : []),
         ...getProjectTags(proj),
       ];
       const matchSearch = !normalizedSearch || searchableValues.some((value) => normalizeSearchValue(value).includes(normalizedSearch));

       const isSusanoo = proj.is_official === true || proj.created_by_susanoo === true || !proj.developer_id;
       let matchOrigin = true;
       if (selectedOrigin === "susanoo") matchOrigin = isSusanoo;
       if (selectedOrigin === "comunidade") matchOrigin = !isSusanoo;
       if (selectedOrigin === "curtidos") matchOrigin = likedProjectIds.includes(favoriteIdentity(proj));

       const matchType = matchProjectCommerceType(proj, selectedType);

       return matchSearch && matchOrigin && matchType;
    });
   // RENDER DEVELOPER DASHBOARD - CLEAN & MINIMALIST
   if (mode === "developer-dashboard") return <DeveloperHome />;

   // RENDER CLIENT DASHBOARD (MARKETPLACE)
   return (
       <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-background text-foreground">
           <div className="relative z-50 grid shrink-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-3 bg-background/78 px-4 py-3 shadow-[0_10px_30px_rgba(15,23,42,0.035)] backdrop-blur-xl sm:px-6 sm:py-4 md:grid-cols-[auto_minmax(18rem,1fr)_auto] dark:shadow-black/10">
               <div className="min-w-0">
                 <h1 className="text-xl font-bold leading-none tracking-tight text-foreground">Marketplace</h1>
               </div>

               <div className="col-span-2 row-start-2 flex w-full justify-center md:col-span-1 md:row-auto md:mx-auto md:max-w-2xl">
                 <CommandButton
                   shortcut="mod+k"
                   width={672}
                   value={search}
                   onValueChange={setSearch}
                   onSearch={setSearch}
                   placeholder="Buscar por nome, tipo ou tecnologia"
                   className="ring-1 ring-inset ring-foreground/8 focus-within:ring-2 focus-within:ring-accent"
                 >
                   {search ? <span className="max-w-48 truncate">{search}</span> : "Buscar no Marketplace"}
                 </CommandButton>
               </div>

               <DashboardHeaderActions />
           </div>

           <div className="marketplace-scroll-region custom-scrollbar min-h-0 flex-1 overflow-x-hidden overflow-y-scroll [scrollbar-gutter:stable]">
             <div className="mx-auto w-full max-w-[1600px] shrink-0 px-4 pt-6 sm:px-6 sm:pt-8">
                <section className="marketplace-top-banner mb-5" aria-labelledby="marketplace-banner-title">
                  <div className="marketplace-banner-copy">
                    <span className="marketplace-banner-kicker">Susanoo · Marketplace</span>
                    <h2 id="marketplace-banner-title" className="marketplace-banner-title">Templates</h2>
                    <div className="marketplace-banner-meta">
                      <span>Sites · Lojas virtuais · Landing pages</span>
                      <a href="#marketplace-filters" className="marketplace-banner-link" onClick={(event) => { event.preventDefault(); document.getElementById("marketplace-filters")?.scrollIntoView({ behavior: "smooth", block: "start" }); }}>
                        Explorar catálogo <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </a>
                      <span>Escolha, personalize e publique</span>
                    </div>
                  </div>
                </section>
             </div>

             {/* Filtros fixam no topo da área rolável quando o banner sai de vista. */}
             <div id="marketplace-filters" className="marketplace-sticky-filters sticky top-0 z-40 scroll-mt-0">
               <div className="mx-auto w-full max-w-[1600px] px-4 sm:px-6">
                <div className="space-y-4 py-2">
                    {/* Barra de Filtros - Tipos (Menu Customizado) e Origem Perfeitamente Visíveis */}
                    <div className="custom-scrollbar -mx-6 flex items-center gap-4 overflow-x-auto px-6 py-2 text-xs md:mx-0 md:flex-wrap md:overflow-visible md:px-0">
                        {/* Grupo TIPOS com Menu Dropdown Customizado */}
                        <div className="flex items-center gap-2.5 shrink-0" ref={typeMenuRef}>

                            <div className="relative">
                                <button
                                    type="button"
                                    onClick={() => setIsTypeMenuOpen(!isTypeMenuOpen)}
                                    className={`px-4 py-2 rounded-full text-xs font-semibold transition-all flex items-center gap-2 cursor-pointer border shadow-sm ${
                                        selectedType !== "all"
                                            ? "bg-foreground text-background border-foreground"
                                            : "bg-surface text-foreground/80 hover:text-foreground border-surface-border hover:border-foreground/25"
                                    }`}
                                >
                                    <span>{ALL_COMMERCE_TYPES.find(t => t.key === selectedType)?.label || "Todos os Tipos"}</span>
                                    <span className={`text-[11px] px-1.5 py-0.5 rounded-full ${
                                        selectedType !== "all" ? "bg-background/15 text-background font-bold" : "bg-foreground/[0.06] text-foreground/55 font-normal"
                                    }`}>
                                        {getTypeCount(selectedType)}
                                    </span>
                                    <ChevronDown className={`w-3.5 h-3.5 transition-transform duration-200 ${
                                        selectedType !== "all" ? "text-background" : "text-foreground/50"
                                    } ${isTypeMenuOpen ? 'rotate-180' : ''}`} />
                                </button>

                                {/* Popover Dropdown Customizado Flutuante */}
                                <AnimatePresence>
                                    {isTypeMenuOpen && (
                                        <motion.div
                                            initial={{ opacity: 0, y: 8, scale: 0.96 }}
                                            animate={{ opacity: 1, y: 0, scale: 1 }}
                                            exit={{ opacity: 0, y: 4, scale: 0.96 }}
                                            transition={{ duration: 0.15 }}
                                            className="absolute left-0 top-full mt-2 w-64 bg-[#121215] border border-neutral-800/90 rounded-2xl shadow-2xl p-2 z-[999] backdrop-blur-2xl"
                                        >
                                            {/* Campo de Pesquisa Rápida */}
                                            <div className="relative mb-2 px-1">
                                                <Search className="w-3.5 h-3.5 absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-500" />
                                                <input
                                                    type="text"
                                                    value={typeSearch}
                                                    onChange={(e) => setTypeSearch(e.target.value)}
                                                    placeholder="Pesquisar tipo..."
                                                    className="w-full bg-[#18181d] border border-neutral-800 rounded-xl py-1.5 pl-9 pr-3 text-xs text-neutral-200 placeholder:text-neutral-500 focus:outline-none focus:border-neutral-700"
                                                    autoFocus
                                                />
                                            </div>

                                            {/* Lista de Tipos de Comércio */}
                                            <div className="max-h-64 overflow-y-auto space-y-0.5 custom-scrollbar pr-0.5">
                                                {ALL_COMMERCE_TYPES.filter(t =>
                                                    t.label.toLowerCase().includes(typeSearch.toLowerCase())
                                                ).length > 0 ? (
                                                    ALL_COMMERCE_TYPES.filter(t =>
                                                        t.label.toLowerCase().includes(typeSearch.toLowerCase())
                                                    ).map((t) => {
                                                        const count = getTypeCount(t.key);
                                                        const isSelected = selectedType === t.key;
                                                        return (
                                                            <button
                                                                key={t.key}
                                                                type="button"
                                                                onClick={() => {
                                                                    setSelectedType(t.key);
                                                                    setIsTypeMenuOpen(false);
                                                                    setTypeSearch("");
                                                                }}
                                                                className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs transition-colors cursor-pointer text-left ${
                                                                    isSelected
                                                                        ? "bg-white text-black font-bold"
                                                                        : "text-neutral-300 hover:bg-[#1a1a20] hover:text-white font-medium"
                                                                }`}
                                                            >
                                                                <span className="truncate">{t.label}</span>
                                                                <div className="flex items-center gap-1.5 shrink-0">
                                                                    <span className={`text-[11px] font-mono ${isSelected ? "text-neutral-600" : "text-neutral-500"}`}>
                                                                        ({count})
                                                                    </span>
                                                                    {isSelected && <Check className="w-3.5 h-3.5 text-black" />}
                                                                </div>
                                                            </button>
                                                        );
                                                    })
                                                ) : (
                                                    <p className="text-center text-xs text-neutral-500 py-4">Nenhum tipo encontrado</p>
                                                )}
                                            </div>
                                        </motion.div>
                                    )}
                                </AnimatePresence>
                            </div>
                        </div>

                        {/* Grupo ORIGEM */}
                        <div className="flex items-center gap-2 shrink-0">
                            <span className="mx-1 h-5 w-px bg-surface-border" aria-hidden="true" />
                            {[
                              { key: "all", label: "Todas", count: getOriginCount("all") },
                              { key: "susanoo", label: "Por Susanoo", count: getOriginCount("susanoo") },
                              { key: "comunidade", label: "Comunidade", count: getOriginCount("comunidade") },
                              { key: "curtidos", label: "Curtidos", count: getOriginCount("curtidos") },
                            ].map((tab) => {
                              const isActive = selectedOrigin === tab.key;
                              return (
                                <button
                                  key={tab.key}
                                  onClick={() => setSelectedOrigin(tab.key)}
                                  className={`px-3.5 py-1.5 rounded-full text-xs transition-all flex items-center gap-1.5 shrink-0 cursor-pointer ${
                                    isActive
                                      ? "border border-foreground bg-foreground text-background font-semibold"
                                      : "border border-surface-border bg-surface text-foreground/80 hover:text-foreground hover:border-foreground/25 font-medium"
                                  }`}
                                >
                                  <span>{tab.label}</span>
                                  <span className={`text-[11px] ${isActive ? "text-background/60 font-semibold" : "text-foreground/45 font-normal"}`}>
                                    {tab.count}
                                  </span>
                                </button>
                              );
                            })}
                        </div>
                        <span className="ml-auto rounded-full bg-foreground/5 px-3 py-1.5 text-[11px] font-bold text-foreground/60" aria-live="polite">
                          {filtered.length} {filtered.length === 1 ? "resultado" : "resultados"}
                        </span>
                    </div>
                </div>
               </div>
             </div>

             <div className="mx-auto w-full max-w-[1600px] px-4 pb-24 pt-7 sm:px-6 sm:pt-8">
                {/* Banner, filtros e catálogo rolam juntos abaixo da barra fixa. */}
                {loading ? (
                  <MarketplaceCatalogSkeleton />
                ) : catalogError ? (
                  <div role="alert" className="col-span-full rounded-2xl border border-red-500/20 bg-red-500/5 p-8 text-center">
                    <p className="text-sm font-bold text-red-500">{catalogError}</p>
                    <button type="button" onClick={() => { setLoading(true); setCatalogRetry((value) => value + 1); }} className="mt-4 rounded-xl bg-foreground px-4 py-2 text-xs font-bold text-background">Tentar novamente</button>
                  </div>
                ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-7 md:gap-8">
                    <AnimatePresence initial={false}>
                    {<motion.button
                      key="custom-site-request"
                      type="button"
                      onClick={() => { if (!isGuest) { setCustomRequestOpen(true); return; } rememberPostAuthPath('/marketplace?customRequest=1'); router.push('/login'); }}
                      className="group flex flex-col text-left"
                    >
                      <div className="relative aspect-[16/10] w-full overflow-hidden rounded-2xl border border-accent/20 bg-[#09070f] shadow-[0_18px_50px_color-mix(in_srgb,var(--accent)_12%,transparent)] transition-all duration-300 group-hover:-translate-y-1 group-hover:border-accent/45 md:rounded-[1.25rem]">
                        <div className="absolute -right-14 -top-16 h-48 w-48 rounded-full bg-accent/35 blur-3xl" />
                        <div className="absolute -bottom-20 -left-12 h-48 w-48 rounded-full bg-fuchsia-600/20 blur-3xl" />
                        <div className="absolute inset-0 opacity-25 [background-image:radial-gradient(circle_at_center,rgba(196,181,253,0.6)_1px,transparent_1px)] [background-size:18px_18px]" />
                        <div className="relative flex h-full flex-col justify-between p-5 text-white">
                          <span className="flex w-fit items-center gap-2 rounded-full bg-white/10 px-3 py-1.5 text-[10px] font-black uppercase tracking-[0.18em] ring-1 ring-white/10"><WandSparkles className="h-3.5 w-3.5 text-accent" /> Sob medida</span>
                          <div><h3 className="max-w-[15rem] text-xl font-black leading-tight tracking-[-0.035em]">Não encontrou nada?</h3><p className="mt-1.5 max-w-[16rem] text-xs font-medium leading-relaxed text-white/55">Solicite um site personalizado para o seu negócio.</p></div>
                        </div>
                        <span className="absolute bottom-5 right-5 flex h-10 w-10 items-center justify-center rounded-full bg-white text-black transition-transform group-hover:translate-x-1"><ArrowRight className="h-4 w-4" /></span>
                      </div>
                      <div className="mt-3.5 flex items-center justify-between gap-2 px-0.5"><span className="text-sm font-semibold text-foreground">Criar projeto personalizado</span><span className="text-xs font-medium text-accent">Falar com a equipe</span></div>
                      <div className="mt-2 flex gap-1.5 px-0.5"><span className="rounded-full bg-foreground/[0.06] px-2.5 py-0.5 text-[11px] font-medium text-foreground/60">briefing</span><span className="rounded-full bg-foreground/[0.06] px-2.5 py-0.5 text-[11px] font-medium text-foreground/60">exclusivo</span></div>
                    </motion.button>}
                    {filtered.length > 0 ? filtered.map((proj, i) => {
                         const bought = isPurchased(proj);
                         const tags = getProjectTags(proj);

                         return (
                         <motion.div
                              key={`${proj.catalog_source || "catalog"}:${proj.id}`}
                             initial={{ opacity: 0, y: 12 }}
                             animate={{ opacity: 1, y: 0 }}
                             exit={{ opacity: 0 }}
                             transition={{ delay: i * 0.03 }}
                             className="flex flex-col group cursor-pointer"
                             onClick={() => openProduct(proj)}
                         >
                             {/* Moldura da Tela / Viewport com Bezel Arredondado */}
                             <div className="w-full aspect-[16/10] bg-[#09090b] rounded-2xl md:rounded-[1.25rem] border border-neutral-800/90 overflow-hidden relative shadow-xs group-hover:border-neutral-700 transition-all duration-300">
                                 {proj.cover_url ? (
                                     <ProgressiveImage
                                        src={proj.cover_url}
                                        alt={proj.name}
                                        className="h-full w-full object-contain transition-opacity duration-300"
                                     />
                                 ) : (
                                     <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-neutral-900 to-black text-neutral-600 font-bold text-2xl tracking-tighter">
                                        {(proj.name || "PRJ").substring(0,3)}
                                     </div>
                                 )}

                                 {/* Ring interno simulando bezel de display */}
                                 <div className="absolute inset-0 ring-1 ring-inset ring-white/5 rounded-2xl md:rounded-[1.25rem] pointer-events-none" />

                                 {/* Badge discreto se comprado */}
                                 {bought && (
                                   <div className="absolute top-3 left-3 bg-emerald-500/90 backdrop-blur-md text-white px-2.5 py-0.5 rounded-full text-[10px] font-semibold flex items-center gap-1 shadow-xs">
                                     <Check className="w-3 h-3" /> Já adquirido
                                   </div>
                                 )}

                                 {/* Botão de curtir discreto */}
                                 <button
                                   onClick={(e) => { e.stopPropagation(); toggleFavorite(proj); }}
                                   className={`absolute top-3 right-3 p-2 rounded-full backdrop-blur-md border transition-all opacity-100 ${
                                     likedProjectIds.includes(favoriteIdentity(proj))
                                       ? 'bg-red-500/20 border-red-500/40 text-red-500 opacity-100'
                                       : 'bg-black/50 border-white/10 text-white/70 hover:text-red-400 md:opacity-0 md:group-hover:opacity-100'
                                   }`}
                                   title="Favoritar"
                                   aria-label={`Favoritar ${proj.name}`}
                                 >
                                   <Heart className={`w-3.5 h-3.5 ${likedProjectIds.includes(favoriteIdentity(proj)) ? 'fill-red-500' : ''}`} />
                                 </button>
                             </div>

                             {/* Linha de título e preço */}
                             <div className="mt-3.5 flex items-center justify-between gap-2 px-0.5">
                                 <div className="flex items-center gap-1.5 min-w-0">
                                     <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-foreground/5 text-foreground/55 transition-all duration-200 group-hover:-translate-y-0.5 group-hover:bg-accent/10 group-hover:text-accent">
                                       <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                                     </span>
                                     <h3 className="font-semibold text-sm text-foreground truncate group-hover:text-accent transition-colors">
                                       {proj.name}
                                     </h3>
                                 </div>

                                 <span className="text-xs font-semibold text-neutral-400 shrink-0">
                                 {formatCatalogPrice(proj.price)}
                                 </span>
                             </div>

                             {/* Linha de Tags / Chips arredondados inferiores */}
                             {tags.length > 0 && <div className="mt-2 flex flex-wrap items-center gap-1.5 px-0.5">
                                 {tags.map((tag: string) => (
                                   <span
                                     key={tag}
                                     className="bg-[#141417] text-neutral-400 border border-neutral-800/80 text-[11px] px-2.5 py-0.5 rounded-full font-medium"
                                   >
                                     {tag}
                                   </span>
                                 ))}
                             </div>}
                             <div className="min-h-3 flex-1" aria-hidden="true" />
                             {isOwnListing(proj) ? (
                             <button
                               type="button"
                               onClick={(event) => { event.stopPropagation(); openProduct(proj); }}
                               className="flex w-full items-center justify-center gap-2 rounded-xl border border-surface-border bg-surface px-3 py-2.5 text-xs font-bold text-foreground/80 transition-colors hover:text-foreground"
                             >
                               <Eye className="h-4 w-4" /> Seu anúncio
                             </button>
                             ) : (
                             <button
                               type="button"
                               disabled={!bought && !canAddToCart(proj)}
                               onClick={(event) => {
                                 event.stopPropagation();
                                 if (bought) router.push("/projects");
                                 else void handleAddToCart(proj, event);
                               }}
                               className={`flex w-full items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-bold transition-colors ${
                                 bought
                                   ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-500 hover:bg-emerald-500/15"
                                   : isInCart(proj)
                                   ? "border-surface-border bg-foreground/[0.04] text-foreground/70 [&>svg]:text-emerald-500"
                                   : "border-surface-border bg-surface text-foreground hover:border-accent/40 hover:text-accent"
                               } disabled:cursor-not-allowed disabled:opacity-50`}
                             >
                               {bought ? <><CheckCircle2 className="h-4 w-4" /> Ver em Minhas Compras</> : isInCart(proj) ? <><Check className="h-4 w-4" /> No carrinho</> : <><ShoppingCart className="h-4 w-4" /> Adicionar ao carrinho</>}
                             </button>
                             )}
                         </motion.div>
                    )}) : (
                         <motion.div initial={{opacity:0}} animate={{opacity:1}} className="col-span-full py-16 px-6 bg-surface/50 border border-dashed border-surface-border rounded-3xl text-center flex flex-col items-center justify-center gap-3">
                             <div className="w-14 h-14 rounded-2xl bg-surface border border-surface-border flex items-center justify-center text-foreground/55 shadow-sm">
                                 <ShoppingBag className="w-6 h-6" />
                             </div>
                             <div className="max-w-md">
                                 <h3 className="text-base font-bold text-foreground">
                                   {search ? "Nenhum site encontrado para esta busca" : "A vitrine ainda não possui sites cadastrados"}
                                 </h3>
                                 <p className="text-xs text-foreground/65 mt-1 leading-relaxed">
                                   {search
                                     ? "Tente buscar por termos mais amplos ou explore as categorias disponíveis."
                                     : "Novos templates e sites prontos estão sendo adicionados pela nossa comunidade. Fale com nossos desenvolvedores para solicitar um projeto personalizado."}
                                 </p>
                             </div>
                             <div className="flex flex-wrap items-center justify-center gap-2.5 mt-2">
                               {search ? (
                                 <button
                                   onClick={() => setSearch("")}
                                   className="px-4 py-2 bg-foreground text-background rounded-xl text-xs font-bold transition-all cursor-pointer"
                                 >
                                   Limpar Pesquisa
                                 </button>
                               ) : isGuest ? null : (
                                 <>
                                   <button
                                     onClick={() => router.push("/developers")}
                                     className="px-4 py-2 bg-accent hover:bg-accent/90 text-white rounded-xl text-xs font-bold transition-all shadow-sm flex items-center gap-1.5 cursor-pointer"
                                   >
                                     <User className="w-3.5 h-3.5" /> Ver Desenvolvedores
                                   </button>
                                   <button
                                     onClick={() => router.push("/admin/add-site")}
                                     className="px-4 py-2 bg-surface border border-surface-border hover:bg-background rounded-xl text-xs font-bold text-foreground transition-all flex items-center gap-1.5 cursor-pointer"
                                   >
                                     <Plus className="w-3.5 h-3.5" /> Adicionar Site
                                   </button>
                                 </>
                               )}
                             </div>
                         </motion.div>
                   )}
                   </AnimatePresence>
               </div>
               )}
             </div>
           </div>

           {/* Página do produto */}
           <AnimatePresence>
               {activeProduct && (() => {
                   const isGallery = activeProduct.catalog_source === "projects_gallery";
                   const isTemplateListing = activeProduct.catalog_source === "marketplace_templates";
                   const purchased = isPurchased(activeProduct);
                   const hasCompletedZipPurchase = isTemplateListing
                     && activeProduct.delivery_type === "zip"
                     && completedTemplatePurchaseIds.includes(String(activeProduct.id ?? "").toLowerCase());
                   const inCart = isInCart(activeProduct);
                   const liked = likedProjectIds.includes(favoriteIdentity(activeProduct));
                   const kindLabel = isGallery ? "Site da vitrine" : activeProduct.category?.toLowerCase().includes("template") || !activeProduct.category ? "Template" : "Site pronto";
                   const deliveryItems: string[] = isTemplateListing
                     ? (activeProduct.delivery_type === "zip" ? ["Entrega em arquivo ZIP"] : activeProduct.delivery_type === "github" ? ["Entrega via repositório GitHub"] : [])
                     : isGallery ? [] : ["Código-fonte completo", "7 dias de suporte após a entrega"];
                   return (
                   <motion.div
                       initial={{ opacity: 0 }}
                       animate={{ opacity: 1 }}
                       exit={{ opacity: 0 }}
                       className="fixed inset-0 z-[999] flex items-center justify-center overflow-hidden bg-black/80 p-0 backdrop-blur-sm md:p-6"
                       onClick={(e) => e.target === e.currentTarget && setActiveProduct(null)}
                   >
                       <MotionConfig>
                       <motion.div
                           initial={{ y: 24, opacity: 0 }}
                           animate={{ y: 0, opacity: 1 }}
                           exit={{ y: 24, opacity: 0 }}
                           transition={{ type: "spring", damping: 32, stiffness: 320 }}
                           role="dialog"
                           aria-modal="true"
                           aria-label={activeProduct.name}
                           className="relative flex h-full w-full flex-col overflow-hidden border-surface-border bg-background md:h-[88vh] md:max-w-6xl md:rounded-2xl md:border"
                       >
                           <div className="flex h-14 shrink-0 items-center justify-between border-b border-surface-border px-4 sm:px-6">
                               <button onClick={() => setActiveProduct(null)} className="-ml-2 flex h-9 items-center gap-2 rounded-lg px-2 text-[13px] text-foreground/60 transition-colors hover:bg-foreground/5 hover:text-foreground">
                                   <ArrowLeft className="h-4 w-4" /> Marketplace
                               </button>
                               <span className="text-[13px] text-foreground/55">{kindLabel}</span>
                           </div>

                           <div className="grid h-full flex-1 grid-cols-1 overflow-hidden lg:grid-cols-12">
                               <div className="custom-scrollbar flex h-full flex-col overflow-y-auto border-b border-surface-border lg:col-span-8 lg:border-b-0 lg:border-r">
                                   {(() => {
                                     const gallery: string[] = Array.isArray(activeProduct.photos) && activeProduct.photos.length ? activeProduct.photos : activeProduct.cover_url ? [activeProduct.cover_url] : [];
                                     if (!activeProduct.video_url && gallery.length) return <ProductGallery key={activeProduct.id} images={gallery} name={activeProduct.name} />;
                                     return (
                                   <div className="relative aspect-[16/9] w-full shrink-0 overflow-hidden border-b border-surface-border bg-foreground/[0.03]">
                                       {activeProduct.video_url ? (
                                           <video src={activeProduct.video_url} controls autoPlay muted loop className="h-full w-full object-cover" />
                                       ) : activeProduct.cover_url ? (
                                           <ProgressiveImage src={activeProduct.cover_url} className="h-full w-full object-cover" alt={`Prévia do site ${activeProduct.name}`} />
                                       ) : (
                                           <div className="absolute inset-0 flex items-center justify-center text-6xl font-semibold uppercase text-foreground/10">
                                               {(activeProduct.name || "PRJ").substring(0, 2)}
                                           </div>
                                       )}
                                   </div>
                                     );
                                   })()}

                                   <div role="tablist" className="sticky top-0 z-10 flex gap-1 border-b border-surface-border bg-background px-4 sm:px-6">
                                       {[
                                         { key: "detalhes", label: "Descrição" },
                                         { key: "especificacoes", label: isGallery ? "Informações" : "Especificações" },
                                         { key: "comentarios", label: "Avaliações" },
                                       ].map(tab => {
                                         const active = activeTab === tab.key;
                                         return (
                                           <button
                                             key={tab.key}
                                             role="tab"
                                             aria-selected={active}
                                             onClick={() => setActiveTab(tab.key as any)}
                                             className={`relative flex h-11 items-center px-3 text-sm transition-colors ${active ? "text-foreground" : "text-foreground/60 hover:text-foreground/80"}`}
                                           >
                                             {tab.label}
                                             {active && <motion.span layoutId="product-tab" className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-foreground" transition={{ type: "spring", stiffness: 500, damping: 40 }} />}
                                           </button>
                                         );
                                       })}
                                   </div>

                                   <div className="flex-1 p-4 sm:p-6">
                                       {activeTab === "detalhes" && (
                                           <p className="max-w-2xl whitespace-pre-line text-[15px] leading-relaxed text-foreground/70">
                                               {activeProduct.description || <span className="text-foreground/55">O vendedor ainda não adicionou uma descrição.</span>}
                                           </p>
                                       )}
                                       {activeTab === "especificacoes" && (
                                           isGallery ? (
                                             <dl className="max-w-xl divide-y divide-surface-border border-y border-surface-border text-sm">
                                               <div className="flex justify-between gap-4 py-3"><dt className="text-foreground/60">Tipo</dt><dd>{activeProduct.product_type === "template" ? "Template" : activeProduct.product_type === "ready_made" ? "Site / projeto" : "Site"}</dd></div>
                                               <div className="flex justify-between gap-4 py-3"><dt className="text-foreground/60">Demonstração</dt><dd>{activeSiteUrl ? "Disponível" : "Indisponível"}</dd></div>
                                             </dl>
                                           ) : activeSpecifications.length ? (
                                             <dl className="max-w-xl divide-y divide-surface-border border-y border-surface-border text-sm">
                                               {activeSpecifications.map((s, i) => (
                                                 <div key={i} className="flex justify-between gap-4 py-3"><dt className="text-foreground/60">{s.label}</dt><dd className="text-right">{s.val}</dd></div>
                                               ))}
                                             </dl>
                                           ) : (
                                             <p className="text-sm text-foreground/60">Sem especificações técnicas informadas. Fale com a equipe para mais detalhes.</p>
                                           )
                                       )}
                                       {activeTab === "comentarios" && (isTemplateListing ? <ReviewsSection templateId={activeProduct.id} /> : <ReviewsSection projectId={activeProduct.id} />)}
                                   </div>
                               </div>

                               <div className="custom-scrollbar flex h-full flex-col overflow-y-auto p-5 sm:p-7 lg:col-span-4">
                                   <div className="flex items-start justify-between gap-3">
                                       <h2 className="text-2xl font-semibold leading-tight tracking-[-0.02em]">{activeProduct.name}</h2>
                                       <button
                                           onClick={() => toggleFavorite(activeProduct)}
                                           aria-label={liked ? "Remover dos favoritos" : "Adicionar aos favoritos"}
                                           aria-pressed={liked}
                                           className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition-colors ${liked ? "text-red-500" : "text-foreground/55 hover:bg-foreground/5 hover:text-foreground"}`}
                                       >
                                           <motion.span key={String(liked)} initial={{ scale: 0.7 }} animate={{ scale: 1 }} transition={{ type: "spring", stiffness: 600, damping: 18 }}>
                                             <Heart className={`h-5 w-5 ${liked ? "fill-red-500" : ""}`} />
                                           </motion.span>
                                       </button>
                                   </div>

                                   <div className="mt-6">
                                     {isGallery ? (
                                       <>
                                         <p className="text-lg font-medium">Sob consulta</p>
                                         <p className="mt-1 text-[13px] text-foreground/65">Fale com a equipe para saber valor e prazo deste projeto.</p>
                                       </>
                                     ) : (
                                       <>
                                         <p className="text-4xl font-semibold tabular-nums tracking-[-0.03em]">{formatCatalogPrice(activeProduct.price)}</p>
                                         {activeProduct.installments && <p className="mt-1 text-[13px] text-foreground/65">em até {activeProduct.installments}x no checkout</p>}
                                       </>
                                     )}
                                   </div>

                                   <div className="mt-6 flex items-center gap-3 rounded-xl border border-surface-border p-3">
                                     {responsible?.avatar_url ? (
                                       // eslint-disable-next-line @next/next/no-img-element
                                       <img src={responsible.avatar_url} alt="" className="h-10 w-10 shrink-0 rounded-full object-cover" />
                                     ) : (
                                       <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-foreground/[0.06] text-sm font-semibold uppercase text-foreground/60">
                                         {(activeDeveloperId ? responsible?.name || "D" : "S").substring(0, 1)}
                                       </div>
                                     )}
                                     <div className="min-w-0 flex-1">
                                       <p className="text-[11px] uppercase tracking-wide text-foreground/50">Criado por</p>
                                       <p className="truncate text-sm font-medium">{activeDeveloperId ? (responsible?.name || "Desenvolvedor") : "Equipe Susanoo"}</p>
                                     </div>
                                     {activeDeveloperId && !isGuest && (
                                       <button
                                         type="button"
                                         onClick={() => { setActiveProduct(null); router.push(`/developers/${activeDeveloperId}`); }}
                                         className="shrink-0 rounded-lg border border-surface-border px-3 py-1.5 text-[13px] font-medium transition-colors hover:bg-foreground/5"
                                       >
                                         Ver perfil
                                       </button>
                                     )}
                                   </div>

                                   {deliveryItems.length > 0 && (
                                     <ul className="mt-6 space-y-2 text-[13px] text-foreground/65">
                                       {deliveryItems.map(item => (
                                         <li key={item} className="flex items-center gap-2"><Check className="h-3.5 w-3.5 text-foreground/55" /> {item}</li>
                                       ))}
                                     </ul>
                                   )}

                                   <div className="mt-8 flex flex-col gap-2.5">
                                       {isOwnListing(activeProduct) ? (
                                         <div className="rounded-xl border border-surface-border bg-foreground/[0.03] p-4">
                                           <p className="flex items-center gap-2 text-sm font-medium"><Eye className="h-4 w-4 text-foreground/60" /> Este anúncio é seu</p>
                                           <p className="mt-1 text-[13px] leading-relaxed text-foreground/60">É assim que os clientes veem o seu site no Marketplace. Para mudar preço, imagens ou textos, fale com a equipe pelo chat.</p>
                                         </div>
                                       ) : purchased ? (
                                         <div className="rounded-xl border border-surface-border p-4">
                                           <p className="flex items-center gap-2 text-sm font-medium"><CheckCircle2 className="h-4 w-4 text-emerald-500" /> Você já tem este site</p>
                                           <button onClick={() => { setActiveProduct(null); router.push('/projects'); }} className="mt-2 text-[13px] text-foreground/70 transition-colors hover:text-foreground">
                                             Ver em Minhas compras →
                                           </button>
                                         {hasCompletedZipPurchase && (
                                           <div className="mt-4 border-t border-surface-border pt-4">
                                             <button
                                               type="button"
                                               onClick={() => void handleDownloadTemplate(String(activeProduct.id))}
                                               disabled={downloadPendingId !== null}
                                               className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-accent text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:cursor-wait disabled:opacity-70"
                                             >
                                               {downloadPendingId === String(activeProduct.id).toLowerCase()
                                                 ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
                                                 : <Download className="h-4 w-4" aria-hidden="true" />}
                                               {downloadPendingId === String(activeProduct.id).toLowerCase() ? "Preparando arquivo…" : "Baixar arquivo ZIP"}
                                             </button>
                                             {downloadError && <p role="alert" className="mt-2 text-xs leading-relaxed text-red-400">{downloadError}</p>}
                                           </div>
                                         )}
                                         </div>
                                       ) : isGallery ? (
                                         DEVELOPMENT_SIMULATION
                                           ? <button onClick={() => void handleAddToCart(activeProduct)} className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-accent text-sm font-medium text-white transition-opacity hover:opacity-90"><ShoppingCart className="h-4 w-4" /> Adicionar ao carrinho</button>
                                           : <button onClick={() => { setActiveProduct(null); if (isGuest) rememberPostAuthPath('/chat'); router.push(isGuest ? '/login' : '/chat'); }} className="flex h-11 w-full items-center justify-center rounded-lg bg-accent text-sm font-medium text-white transition-opacity hover:opacity-90">Falar com a equipe</button>
                                       ) : inCart ? (
                                         <button onClick={(e) => handleAddToCart(activeProduct, e)} className="flex h-11 w-full items-center justify-center gap-2 rounded-lg border border-surface-border text-sm font-medium transition-colors hover:bg-foreground/5">
                                           <Check className="h-4 w-4 text-emerald-500" /> No carrinho
                                         </button>
                                       ) : (
                                         <motion.button
                                           whileTap={{ scale: 0.98 }}
                                           onClick={() => { handleAddToCart(activeProduct); setActiveProduct(null); }}
                                           className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-accent text-sm font-medium text-white transition-opacity hover:opacity-90"
                                         >
                                           <ShoppingCart className="h-4 w-4" /> Adicionar ao carrinho
                                         </motion.button>
                                       )}
                                       {activeSiteUrl && (
                                         <a href={activeSiteUrl} target="_blank" rel="noreferrer" className="flex h-11 w-full items-center justify-center gap-2 rounded-lg border border-surface-border text-sm font-medium transition-colors hover:bg-foreground/5">
                                           Ver demonstração <ExternalLink className="h-3.5 w-3.5 text-foreground/65" />
                                         </a>
                                       )}
                                       {isTemplateListing && (
                                         <Link href={`/modelos/${encodeURIComponent(activeProduct.id)}`} className="flex h-11 w-full items-center justify-center gap-2 rounded-lg text-sm font-medium text-foreground/65 transition-colors hover:bg-foreground/5 hover:text-foreground">
                                           Página do modelo <ArrowUpRight className="h-3.5 w-3.5" />
                                         </Link>
                                       )}
                                   </div>

                                   {!isGallery && !purchased && (
                                     <p className="mt-4 text-xs leading-5 text-foreground/55">O valor final e as condições são confirmados no checkout.</p>
                                   )}
                               </div>
                           </div>
                       </motion.div>
                       </MotionConfig>
                   </motion.div>
                   );
               })()}
           </AnimatePresence>

            {/* Popup Inteligente de Preferências & Segmentos do Cliente */}
            {!isGuest && <ClientInterestSurveyModal
              viewCount={productViewsCount}
              hasPurchased={purchasedProjects.length > 0}
            />}

            <CustomSiteRequestModal open={customRequestOpen} onClose={() => setCustomRequestOpen(false)} />

            {/* Toast de Curtida */}
            <AnimatePresence>
                {toastMsg && (
                    <motion.div
                        initial={{ opacity: 0, y: 50, scale: 0.95 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.95, y: 20 }}
                        className="fixed bottom-6 right-6 z-[9999] bg-surface border border-surface-border shadow-2xl px-6 py-4 rounded-2xl flex items-center gap-3 max-w-sm border-accent/20"
                    >
                        <div className="w-8 h-8 bg-red-500/10 text-red-500 rounded-full flex items-center justify-center shrink-0 animate-pulse">
                            <Heart className="w-4 h-4 fill-red-500 text-red-500" />
                        </div>
                        <div className="min-w-0">
                            <p className="text-sm font-bold text-foreground">{toastMsg}</p>
                            {toastShowLikesLink && (
                                <Link href="/profile?tab=curtidos" onClick={() => setToastMsg(null)} className="mt-1 inline-flex items-center gap-1 text-xs font-bold text-accent hover:underline">
                                    Ver curtidos <ArrowRight className="h-3 w-3" />
                                </Link>
                            )}
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
}

export default function DiscoverWorkspace({ mode }: { mode: DiscoverMode }) {
    return (
        <Suspense fallback={mode === "marketplace" ? <MarketplacePageSkeleton /> : <PageSkeleton variant="developer-dashboard" />}>
            <DiscoverHomeContent mode={mode} />
        </Suspense>
    );
}
