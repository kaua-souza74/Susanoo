"use client";
import { ProgressiveImage } from "@/components/ui/progressive-image";
import { useEffect, useState, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  X, Upload, Link2, Tag, Image as ImageIcon, ChevronDown, Check, CheckCircle2,
  Loader2, ArrowLeft, ArrowRight, FileArchive, Plus, GitBranch, Lightbulb, Search,
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import { compressImageLosslessly } from "@/lib/images/compress-losslessly";

import { COMMERCE_CATEGORIES } from "@/lib/commerceCategories";
import { parseCatalogPrice, parseSpecifications } from "@/lib/commerce/catalog-contract.mjs";
import { notifyMarketplaceAdmins } from "@/lib/marketplace/admin-notification-client";

interface PublishMarketplaceModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const CATEGORIES = [
  ...COMMERCE_CATEGORIES.map(c => c.label),
  "Landing Page",
  "Portfólio",
  "SaaS / Dashboard",
  "Blog / Notícias",
  "Outro",
];

const TECH_SUGGESTIONS = [
  "HTML e CSS", "JavaScript", "TypeScript", "React", "Next.js", "Vue", "Nuxt", "Angular", "Svelte", "Astro",
  "Tailwind CSS", "Bootstrap", "Sass", "Vite", "WordPress", "Elementor", "Wix", "Webflow", "Framer", "Shopify",
  "WooCommerce", "Node.js", "Express", "PHP", "Laravel", "Python", "Django", "Supabase", "Firebase", "MySQL",
  "PostgreSQL", "MongoDB", "Prisma", "Stripe", "Mercado Pago", "Framer Motion", "GSAP", "Three.js", "Vercel", "Netlify",
];

const MAX_IMAGES = 30;

const inputCls = "w-full rounded-lg border border-surface-border bg-background px-3.5 py-2.5 text-sm text-foreground placeholder:text-foreground/40 transition-colors focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20";

const STEPS = [
  { n: 1, title: "Sobre o site", desc: "Como ele aparece na vitrine" },
  { n: 2, title: "Entrega e preço", desc: "O que o comprador recebe" },
  { n: 3, title: "Imagens e revisão", desc: "Capa e conferência final" },
] as const;

function Field({ id, label, hint, optional, counter, children }: { id: string; label: string; hint?: React.ReactNode; optional?: boolean; counter?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="text-sm font-medium text-foreground">
          {label} {optional && <span className="font-normal text-foreground/50">(opcional)</span>}
        </label>
        {counter && <span className="text-xs tabular-nums text-foreground/45">{counter}</span>}
      </div>
      {children}
      {hint && <p id={`${id}-hint`} className="text-xs leading-relaxed text-foreground/55">{hint}</p>}
    </div>
  );
}

function Tip({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex gap-2.5 rounded-lg bg-foreground/[0.04] px-3.5 py-3 text-xs leading-relaxed text-foreground/70">
      <Lightbulb className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" aria-hidden="true" />
      <div>{children}</div>
    </div>
  );
}

const Kbd = ({ children }: { children: React.ReactNode }) => <kbd className="rounded border border-surface-border px-1 font-sans">{children}</kbd>;

function CategoryPicker({ id, value, onChange, options }: { id: string; value: string; onChange: (v: string) => void; options: string[] }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const boxRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const norm = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const filtered = options.filter((o) => norm(o).includes(norm(query)));

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (!boxRef.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", onDown);
    searchRef.current?.focus();
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  const pick = (v: string) => { onChange(v); setOpen(false); setQuery(""); };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") { e.preventDefault(); setOpen(false); }
    else if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(a + 1, filtered.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
    else if (e.key === "Enter" && filtered[active]) { e.preventDefault(); pick(filtered[active]); }
  };

  return (
    <div ref={boxRef} className="relative" onKeyDown={onKey}>
      <button
        id={id}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => { setOpen((o) => !o); setActive(Math.max(options.indexOf(value), 0)); }}
        className={`${inputCls} flex items-center justify-between text-left ${open ? "border-accent ring-2 ring-accent/20" : ""}`}
      >
        <span className={value ? "text-foreground" : "text-foreground/45"}>{value || "Escolha uma categoria"}</span>
        <ChevronDown className={`h-4 w-4 text-foreground/50 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.14 }}
            className="absolute inset-x-0 top-full z-20 mt-1.5 overflow-hidden rounded-xl border border-surface-border bg-surface shadow-xl"
          >
            <div className="relative border-b border-surface-border">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-foreground/40" />
              <input
                ref={searchRef}
                value={query}
                onChange={(e) => { setQuery(e.target.value); setActive(0); }}
                placeholder="Buscar ramo, ex.: pizzaria"
                aria-label="Buscar categoria"
                className="w-full bg-transparent py-2.5 pl-10 pr-3 text-sm text-foreground placeholder:text-foreground/40 focus:outline-none"
              />
            </div>
            <ul role="listbox" aria-labelledby={id} className="custom-scrollbar grid max-h-64 grid-cols-1 gap-0.5 overflow-y-auto p-1.5 sm:grid-cols-2">
              {filtered.map((o, i) => {
                const selected = o === value;
                return (
                  <li key={o} role="option" aria-selected={selected}>
                    <button
                      type="button"
                      onMouseEnter={() => setActive(i)}
                      onClick={() => pick(o)}
                      className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm transition-colors ${i === active ? "bg-foreground/[0.07]" : ""} ${selected ? "font-medium text-accent" : "text-foreground/80"}`}
                    >
                      <span className="truncate">{o}</span>
                      {selected && <Check className="h-3.5 w-3.5 shrink-0" />}
                    </button>
                  </li>
                );
              })}
              {filtered.length === 0 && (
                <li className="col-span-full px-3 py-4 text-center text-sm text-foreground/50">
                  Nada encontrado. <button type="button" onClick={() => pick("Outro")} className="text-accent underline-offset-2 hover:underline">Usar “Outro”</button>
                </li>
              )}
            </ul>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default function PublishMarketplaceModal({
  isOpen,
  onClose,
}: PublishMarketplaceModalProps) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [notificationWarning, setNotificationWarning] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("");
  const [demoUrl, setDemoUrl] = useState("");
  const [noDemo, setNoDemo] = useState(false);
  const [deliveryType, setDeliveryType] = useState<"github" | "zip">("github");
  const [githubUrl, setGithubUrl] = useState("");
  const [zipFile, setZipFile] = useState<File | null>(null);
  const [price, setPrice] = useState("");
  const [specificationsText, setSpecificationsText] = useState("");
  const [installments, setInstallments] = useState("");
  const [tagInput, setTagInput] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [tagMessage, setTagMessage] = useState<string | null>(null);
  const [coverImages, setCoverImages] = useState<File[]>([]);
  const [coverPreviews, setCoverPreviews] = useState<string[]>([]);
  const [optimizingCovers, setOptimizingCovers] = useState(false);
  const [coverImageUrlText, setCoverImageUrlText] = useState("");

  const zipRef = useRef<HTMLInputElement>(null);
  const imgRef = useRef<HTMLInputElement>(null);
  const coverOptimizationRef = useRef(0);

  const addTagValues = (values: string[]) => {
    const nextTags = [...tags];
    let message: string | null = null;

    for (const value of values) {
      const normalized = value.trim().replace(/\s+/g, " ");
      if (!normalized) continue;
      if (nextTags.some((tag) => tag.toLocaleLowerCase() === normalized.toLocaleLowerCase())) {
        message = `“${normalized}” já está na lista.`;
        continue;
      }
      if (nextTags.length >= 8) {
        message = "Você pode adicionar até 8 tecnologias.";
        break;
      }
      nextTags.push(normalized);
    }

    if (nextTags.length !== tags.length) setTags(nextTags);
    setTagMessage(message);
  };

  const handleTagKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "Enter" && e.key !== ",") return;
    e.preventDefault();
    addTagValues([tagInput]);
    setTagInput("");
  };

  const handleImages = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const files = Array.from(input.files || []).slice(0, Math.max(MAX_IMAGES - coverImages.length, 0));
    input.value = "";
    if (!files.length || optimizingCovers) return;

    const runId = ++coverOptimizationRef.current;
    setOptimizingCovers(true);
    setErrorMessage(null);
    try {
      const optimizedFiles = await Promise.all(files.map(compressImageLosslessly));
      if (coverOptimizationRef.current !== runId) return;
      const newPreviews = optimizedFiles.map((file) => URL.createObjectURL(file));
      setCoverImages((prev) => [...prev, ...optimizedFiles]);
      setCoverPreviews((prev) => [...prev, ...newPreviews]);
    } catch {
      if (coverOptimizationRef.current === runId) setErrorMessage("Não foi possível preparar as imagens. Tente selecionar os arquivos novamente.");
    } finally {
      if (coverOptimizationRef.current === runId) setOptimizingCovers(false);
    }
  };

  const makeCover = (i: number) => {
    const move = <T,>(arr: T[]) => [arr[i]!, ...arr.filter((_, idx) => idx !== i)];
    setCoverImages(move);
    setCoverPreviews(move);
  };

  const removeImage = (i: number) => {
    setCoverImages((prev) => prev.filter((_, idx) => idx !== i));
    setCoverPreviews((prev) => prev.filter((_, idx) => idx !== i));
  };

  const resetForm = () => {
    setStep(1); setName(""); setDescription(""); setCategory("");
    setDemoUrl(""); setNoDemo(false); setDeliveryType("github"); setGithubUrl("");
    setZipFile(null); setPrice(""); setSpecificationsText(""); setInstallments(""); setTags([]); setTagInput(""); setTagMessage(null);
    setCoverImages([]); setCoverPreviews([]); setCoverImageUrlText(""); setSuccess(false); setErrorMessage(null); setNotificationWarning(null);
  };

  const handleClose = () => { coverOptimizationRef.current += 1; setOptimizingCovers(false); resetForm(); onClose(); };

  const handleSubmit = async () => {
    if (optimizingCovers) return;
    setErrorMessage(null);
    setLoading(true);
    const uploadedCoverPaths: string[] = [];
    let uploadedZipPath: string | null = null;
    try {
      const { data: { session }, error: sessionError } = await supabase.auth.getSession();
      if (sessionError) throw sessionError;
      if (!session) throw new Error("Sessão expirada");
      const parsedPrice = parseCatalogPrice(price);
      if (parsedPrice === null || parsedPrice <= 0) throw new Error("Informe um preço válido maior que zero.");
      const specifications = parseSpecifications(specificationsText);
      const externalCoverUrls = coverImageUrlText.split(/\r?\n/).map((url) => url.trim()).filter(Boolean);
      if (externalCoverUrls.some((value) => {
        try { return new URL(value).protocol !== "https:"; } catch { return true; }
      })) throw new Error("Cada URL de capa deve ser válida e usar HTTPS.");
      if (externalCoverUrls.length + coverImages.length > MAX_IMAGES) throw new Error(`Adicione no máximo ${MAX_IMAGES} imagens entre arquivos e links.`);

      const uploadedUrls: string[] = [];
      for (const file of coverImages) {
        const ext = file.name.split(".").pop();
        const path = `covers/${session.user.id}/${crypto.randomUUID()}.${ext}`;
        const { error } = await supabase.storage.from("susanoo_public_assets").upload(path, file);
        if (error) throw new Error(`Não foi possível enviar as imagens de capa: ${error.message}`);
        uploadedCoverPaths.push(path);
        const { data: pub } = supabase.storage.from("susanoo_public_assets").getPublicUrl(path);
        uploadedUrls.push(pub.publicUrl);
      }

      let zipStoragePath: string | null = null;
      if (deliveryType === "zip" && zipFile) {
        zipStoragePath = `${session.user.id}/${crypto.randomUUID()}.zip`;
        const { error } = await supabase.storage.from("marketplace-deliveries").upload(zipStoragePath, zipFile);
        if (error) throw new Error(`Não foi possível enviar o pacote privado de entrega: ${error.message}`);
        uploadedZipPath = zipStoragePath;
      }

      const { data: submittedTemplate, error: dbError } = await supabase.from("marketplace_templates").insert({
        dev_id: session.user.id,
        name,
        description,
        category,
        demo_url: noDemo ? "" : demoUrl.trim(),
        delivery_type: deliveryType,
        github_url: deliveryType === "github" ? githubUrl : null,
        zip_url: zipStoragePath,
        price: parsedPrice,
        ...(specifications.length ? { specifications } : {}),
        ...(installments ? { installments: Number(installments) } : {}),
        tags,
        cover_images: [...uploadedUrls, ...externalCoverUrls],
      }).select("id").single();

      if (dbError || !submittedTemplate) throw dbError ?? new Error("O envio do site não foi confirmado.");
      try {
        await notifyMarketplaceAdmins(session.access_token, { event: "template_submission", templateId: submittedTemplate.id });
      } catch {
        setNotificationWarning("Seu site foi enviado e está pendente de análise. O aviso automático à equipe não foi confirmado.");
      }
      setErrorMessage(null);
      setSuccess(true);
    } catch (err) {
      const cleanupResults = await Promise.all([
        uploadedCoverPaths.length ? supabase.storage.from("susanoo_public_assets").remove(uploadedCoverPaths) : Promise.resolve({ error: null }),
        uploadedZipPath ? supabase.storage.from("marketplace-deliveries").remove([uploadedZipPath]) : Promise.resolve({ error: null }),
      ]);
      const cleanupFailed = cleanupResults.some((result) => result.error);
      const missingDetails = err && typeof err === "object" && "code" in err && ["PGRST204", "42703"].includes(String(err.code));
      const message = missingDetails ? "O banco ainda não recebeu a compatibilidade de especificações e parcelas. Seus campos foram preservados no formulário; aplique o SQL validado antes de repetir." : err instanceof Error ? err.message : "Não foi possível enviar o template. Verifique a autorização e a configuração do catálogo.";
      setErrorMessage(cleanupFailed ? `${message} A limpeza de um arquivo enviado também falhou; peça revisão antes de repetir.` : message);
    } finally {
      setLoading(false);
    }
  };

  const isHttps = (v: string) => { try { return new URL(v.trim()).protocol === "https:"; } catch { return false; } };
  const coverImageUrls = coverImageUrlText.split(/\r?\n/).map((url) => url.trim()).filter(Boolean);
  const priceValue = parseCatalogPrice(price);
  const totalImages = coverImages.length + coverImageUrls.length;

  const missing1 = [
    !name.trim() && "nome",
    !description.trim() && "descrição",
    !category && "categoria",
    !noDemo && (!demoUrl.trim() ? "link de demonstração (ou marque “Não tenho um site online”)" : !isHttps(demoUrl) && "link começando com https://"),
  ].filter(Boolean) as string[];
  const missing2 = [
    deliveryType === "github" ? !githubUrl.trim() && "link do repositório" : !zipFile && "arquivo .zip",
    !(priceValue !== null && priceValue > 0) && "preço",
  ].filter(Boolean) as string[];
  const missing3 = [totalImages === 0 && "pelo menos uma imagem", totalImages > MAX_IMAGES && `no máximo ${MAX_IMAGES} imagens`].filter(Boolean) as string[];
  const canGoStep2 = missing1.length === 0;
  const canGoStep3 = missing2.length === 0;
  const canSubmit = canGoStep3 && missing3.length === 0;
  const missing = step === 1 ? missing1 : step === 2 ? missing2 : missing3;

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
          onClick={(e) => e.target === e.currentTarget && handleClose()}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="publish-title"
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 16 }}
            transition={{ type: "spring", damping: 28, stiffness: 320 }}
            className="flex max-h-[92vh] w-full max-w-4xl overflow-hidden rounded-2xl border border-surface-border bg-surface shadow-2xl"
          >
            {!success && (
              <aside className="hidden w-64 shrink-0 flex-col border-r border-surface-border bg-background/50 p-6 md:flex">
                <h2 id="publish-title" className="text-base font-semibold text-foreground">Publicar um site</h2>
                <p className="mt-1 text-xs leading-relaxed text-foreground/55">Leva uns 5 minutos. A equipe revisa antes de o anúncio ir ao ar.</p>
                <ol className="mt-8 space-y-1">
                  {STEPS.map((s) => {
                    const done = step > s.n;
                    const current = step === s.n;
                    return (
                      <li key={s.n}>
                        <button
                          type="button"
                          disabled={s.n > step}
                          onClick={() => setStep(s.n)}
                          aria-current={current ? "step" : undefined}
                          className={`flex w-full items-start gap-3 rounded-lg px-2 py-2.5 text-left transition-colors disabled:cursor-default ${current ? "bg-surface" : "hover:bg-surface/60"}`}
                        >
                          <span className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-medium ${done ? "bg-emerald-500 text-white" : current ? "bg-accent text-white" : "border border-surface-border text-foreground/50"}`}>
                            {done ? <Check className="h-3.5 w-3.5" /> : s.n}
                          </span>
                          <span>
                            <span className={`block text-sm ${current ? "font-medium text-foreground" : "text-foreground/65"}`}>{s.title}</span>
                            <span className="block text-xs text-foreground/45">{s.desc}</span>
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ol>
                <div className="mt-auto rounded-lg border border-surface-border p-3 text-xs leading-relaxed text-foreground/60">
                  <p className="font-medium text-foreground/80">Como funciona</p>
                  <p className="mt-1">Você envia, a equipe confere em até 24h e o site aparece no Marketplace. A cada venda, o comprador recebe o código e você recebe o pagamento.</p>
                </div>
              </aside>
            )}

            <div className="flex min-w-0 flex-1 flex-col">
              {!success && (
                <header className="flex items-center justify-between gap-4 border-b border-surface-border px-6 py-4">
                  <div>
                    <p className="text-xs text-foreground/50">Etapa {step} de 3</p>
                    <h3 className="text-base font-semibold text-foreground">{STEPS[step - 1].title}</h3>
                  </div>
                  <button type="button" onClick={handleClose} aria-label="Fechar" className="flex h-8 w-8 items-center justify-center rounded-lg text-foreground/60 transition-colors hover:bg-foreground/[0.06] hover:text-foreground">
                    <X className="h-4 w-4" />
                  </button>
                </header>
              )}
              {!success && (
                <div className="h-0.5 bg-background md:hidden">
                  <motion.div className="h-full bg-accent" animate={{ width: `${(step / 3) * 100}%` }} transition={{ duration: 0.4 }} />
                </div>
              )}

              <div className="custom-scrollbar flex-1 overflow-y-auto px-6 py-6">
                {errorMessage && <p role="alert" className="mb-5 rounded-lg border border-red-500/25 bg-red-500/5 p-3 text-sm text-red-600 dark:text-red-400">{errorMessage}</p>}
                <AnimatePresence mode="wait">
                  {success && (
                    <motion.div key="success" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="flex flex-col items-center justify-center px-4 py-14 text-center">
                      <div className="mb-5 flex h-14 w-14 items-center justify-center rounded-full bg-emerald-500/10">
                        <CheckCircle2 className="h-7 w-7 text-emerald-500" />
                      </div>
                      <h3 className="text-xl font-semibold text-foreground">Recebemos o seu site</h3>
                      <p className="mt-2 max-w-sm text-sm leading-relaxed text-foreground/65">
                        <strong className="font-medium text-foreground">{name}</strong> está em análise. Em até 24h você recebe uma notificação dizendo se ele foi aprovado ou se falta algum ajuste.
                      </p>
                      {notificationWarning && <p role="status" className="mt-5 max-w-md rounded-lg border border-amber-500/25 bg-amber-500/5 p-3 text-xs leading-relaxed text-amber-700 dark:text-amber-300">{notificationWarning}</p>}
                      <button type="button" onClick={handleClose} className="mt-8 rounded-lg bg-accent px-5 py-2.5 text-sm font-medium text-white transition-opacity hover:opacity-90">
                        Voltar ao painel
                      </button>
                    </motion.div>
                  )}

                  {!success && step === 1 && (
                    <motion.div key="step1" initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -12 }} className="flex flex-col gap-6">
                      <p className="text-sm leading-relaxed text-foreground/65">Estas informações formam o anúncio que os clientes veem no Marketplace. Escreva como se estivesse explicando para alguém que não entende de programação.</p>

                      <Field id="tpl-name" label="Nome do site" counter={`${name.length}/60`} hint="Curto e fácil de lembrar. Diga o tipo de negócio, por exemplo “Clínica Sorriso — site para dentistas”.">
                        <input id="tpl-name" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Café Aurora — site para cafeterias" aria-describedby="tpl-name-hint" className={inputCls} />
                      </Field>

                      <Field id="tpl-desc" label="Descrição" counter={`${description.length}/600`} hint="Conte para quem é o site, o que ele tem (cardápio, agenda, loja, blog…) e por que vale a pena. 2 a 4 frases bastam.">
                        <textarea id="tpl-desc" value={description} maxLength={600} onChange={(e) => setDescription(e.target.value)} rows={4} placeholder="Ex.: Site pronto para cafeterias, com cardápio, fotos do espaço, mapa e botão de pedido pelo WhatsApp. Funciona bem no celular e é fácil de trocar textos e fotos." aria-describedby="tpl-desc-hint" className={`${inputCls} resize-none`} />
                      </Field>

                      <Field id="tpl-cat" label="Categoria" hint="É o filtro que o cliente usa para encontrar sites do ramo dele. Na dúvida, escolha a mais próxima.">
                        <CategoryPicker id="tpl-cat" value={category} onChange={setCategory} options={CATEGORIES} />
                      </Field>

                      <Field
                        id="tpl-demo"
                        label="Link de demonstração"
                        optional={noDemo}
                        hint={noDemo
                          ? "Tudo bem. O anúncio vai mostrar só as imagens, e você pode adicionar o link depois. Sites com demonstração costumam vender mais."
                          : demoUrl.trim() && !isHttps(demoUrl)
                            ? <span className="text-amber-600 dark:text-amber-400">O link precisa começar com https:// para abrir com segurança.</span>
                            : "É o endereço onde o site já está funcionando, para o cliente clicar e navegar antes de comprar."}
                      >
                        <div className="relative">
                          <Link2 className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-foreground/45" />
                          <input id="tpl-demo" type="url" inputMode="url" value={demoUrl} disabled={noDemo} onChange={(e) => setDemoUrl(e.target.value)} placeholder={noDemo ? "Sem link por enquanto" : "https://meu-site.vercel.app"} aria-describedby="tpl-demo-hint" className={`${inputCls} pl-10 disabled:cursor-not-allowed disabled:opacity-50`} />
                        </div>
                        <label className="flex w-fit cursor-pointer items-center gap-2 text-sm text-foreground/75">
                          <input type="checkbox" checked={noDemo} onChange={(e) => setNoDemo(e.target.checked)} className="h-4 w-4 rounded border-surface-border accent-[var(--accent)]" />
                          Não tenho um site online
                        </label>
                      </Field>
                      {!noDemo && (
                        <Tip>
                          <strong className="font-medium text-foreground/85">Quer colocar o site no ar?</strong> Dá para publicar de graça na <a href="https://vercel.com/new" target="_blank" rel="noreferrer" className="underline underline-offset-2">Vercel</a> ou na <a href="https://app.netlify.com/drop" target="_blank" rel="noreferrer" className="underline underline-offset-2">Netlify</a> (na Netlify basta arrastar a pasta do site). Depois é só copiar o link que eles geram.
                        </Tip>
                      )}

                      <Field id="marketplace-tags" label="Tecnologias" optional counter={`${tags.length}/8`} hint="Com o que o site foi feito. Clique nas sugestões ou digite uma que não está na lista e aperte Enter.">
                        <div className="flex gap-2">
                          <div className="relative min-w-0 flex-1">
                            <Tag className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-foreground/45" aria-hidden="true" />
                            <input
                              id="marketplace-tags"
                              value={tagInput}
                              onChange={(e) => {
                                const value = e.target.value;
                                if (value.includes(",")) {
                                  const parts = value.split(",");
                                  const current = parts.pop() ?? "";
                                  addTagValues(parts);
                                  setTagInput(current);
                                  return;
                                }
                                setTagInput(value);
                                setTagMessage(null);
                              }}
                              onKeyDown={handleTagKeyDown}
                              aria-describedby="marketplace-tags-hint marketplace-tags-feedback"
                              placeholder="Buscar ou digitar, ex.: React"
                              className={`${inputCls} pl-10`}
                            />
                          </div>
                          <button type="button" onClick={() => { addTagValues([tagInput]); setTagInput(""); }} disabled={!tagInput.trim() || tags.length >= 8} className="flex shrink-0 items-center gap-1.5 rounded-lg border border-surface-border px-3 text-sm text-foreground/70 transition-colors hover:bg-foreground/[0.05] disabled:cursor-not-allowed disabled:opacity-40">
                            <Plus className="h-4 w-4" aria-hidden="true" /><span className="hidden sm:inline">Adicionar</span>
                          </button>
                        </div>
                        {(() => {
                          const q = tagInput.trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
                          const chosen = new Set(tags.map((t) => t.toLowerCase()));
                          const list = TECH_SUGGESTIONS.filter((t) => !chosen.has(t.toLowerCase()) && t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().includes(q));
                          if (tags.length >= 8) return null;
                          return list.length ? (
                            <div className="custom-scrollbar flex max-h-[5.5rem] flex-wrap gap-1.5 overflow-y-auto">
                              {list.map((t) => (
                                <button key={t} type="button" onClick={() => { addTagValues([t]); setTagInput(""); }} className="inline-flex items-center gap-1 rounded-md border border-dashed border-surface-border px-2 py-1 text-xs text-foreground/65 transition-colors hover:border-accent/50 hover:bg-accent/[0.06] hover:text-foreground">
                                  <Plus className="h-3 w-3" aria-hidden="true" />{t}
                                </button>
                              ))}
                            </div>
                          ) : q ? <p className="text-xs text-foreground/50">Nenhuma sugestão. Aperte Enter para adicionar “{tagInput.trim()}”.</p> : null;
                        })()}
                        <p id="marketplace-tags-feedback" aria-live="polite" className="text-xs text-amber-600 empty:hidden dark:text-amber-400">{tagMessage}</p>
                        {tags.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {tags.map((t) => (
                              <span key={t} className="inline-flex items-center gap-1 rounded-md border border-surface-border bg-background py-1 pl-2.5 pr-1 text-xs text-foreground/80">
                                {t}
                                <button type="button" onClick={() => { setTags((cur) => cur.filter((tag) => tag !== t)); setTagMessage(null); }} aria-label={`Remover ${t}`} className="flex h-5 w-5 items-center justify-center rounded hover:bg-red-500/10 hover:text-red-500">
                                  <X className="h-3 w-3" aria-hidden="true" />
                                </button>
                              </span>
                            ))}
                          </div>
                        )}
                      </Field>
                    </motion.div>
                  )}

                  {!success && step === 2 && (
                    <motion.div key="step2" initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -12 }} className="flex flex-col gap-6">
                      <p className="text-sm leading-relaxed text-foreground/65">Quando alguém compra, precisa receber os arquivos do site. Escolha como você vai entregar e quanto vai cobrar.</p>

                      <div role="radiogroup" aria-labelledby="delivery-label" className="flex flex-col gap-2">
                        <p id="delivery-label" className="text-sm font-medium text-foreground">Como o comprador recebe o código</p>
                        <div className="grid gap-3 sm:grid-cols-2">
                          {([
                            { key: "github", icon: GitBranch, title: "Link do GitHub", text: "Para quem já guarda o projeto no GitHub. O comprador recebe acesso ao repositório." },
                            { key: "zip", icon: FileArchive, title: "Arquivo .zip", text: "Mais simples: compacte a pasta do site e envie aqui. Fica guardado com segurança e só quem compra baixa." },
                          ] as const).map((o) => {
                            const active = deliveryType === o.key;
                            return (
                              <button key={o.key} type="button" role="radio" aria-checked={active} onClick={() => setDeliveryType(o.key)} className={`flex gap-3 rounded-xl border p-4 text-left transition-colors ${active ? "border-accent bg-accent/[0.06]" : "border-surface-border hover:border-foreground/25"}`}>
                                <o.icon className={`mt-0.5 h-5 w-5 shrink-0 ${active ? "text-accent" : "text-foreground/50"}`} />
                                <span>
                                  <span className="block text-sm font-medium text-foreground">{o.title}</span>
                                  <span className="mt-0.5 block text-xs leading-relaxed text-foreground/60">{o.text}</span>
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {deliveryType === "github" ? (
                        <Field id="tpl-repo" label="Link do repositório" hint="Copie da barra de endereço do navegador quando estiver na página do projeto no GitHub. Se o repositório for privado, a equipe combina o acesso com você.">
                          <div className="relative">
                            <Link2 className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-foreground/45" />
                            <input id="tpl-repo" type="url" value={githubUrl} onChange={(e) => setGithubUrl(e.target.value)} placeholder="https://github.com/seu-usuario/seu-projeto" aria-describedby="tpl-repo-hint" className={`${inputCls} pl-10`} />
                          </div>
                        </Field>
                      ) : (
                        <Field id="tpl-zip" label="Arquivo do site" hint="No Windows: botão direito na pasta do site → Enviar para → Pasta compactada. No Mac: botão direito → Comprimir. Não inclua a pasta node_modules, ela deixa o arquivo enorme.">
                          <input id="tpl-zip" ref={zipRef} type="file" accept=".zip" className="sr-only" onChange={(e) => setZipFile(e.target.files?.[0] || null)} />
                          <button type="button" onClick={() => zipRef.current?.click()} className={`flex w-full items-center gap-3 rounded-xl border border-dashed p-4 text-left transition-colors ${zipFile ? "border-emerald-500/40 bg-emerald-500/[0.05]" : "border-surface-border hover:border-foreground/30"}`}>
                            {zipFile ? <FileArchive className="h-6 w-6 shrink-0 text-emerald-500" /> : <Upload className="h-6 w-6 shrink-0 text-foreground/45" />}
                            <span className="min-w-0">
                              <span className="block truncate text-sm font-medium text-foreground">{zipFile ? zipFile.name : "Escolher arquivo .zip"}</span>
                              <span className="block text-xs text-foreground/55">{zipFile ? `${(zipFile.size / 1024 / 1024).toFixed(2)} MB · clique para trocar` : "Só aceita arquivos .zip"}</span>
                            </span>
                          </button>
                        </Field>
                      )}

                      <Field id="tpl-price" label="Preço" hint="Valor que o cliente paga. A Susanoo desconta a taxa da plataforma e repassa o restante a você.">
                        <div className="relative">
                          <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-foreground/50">R$</span>
                          <input id="tpl-price" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value.replace(/[^0-9,]/g, ""))} placeholder="299,00" aria-describedby="tpl-price-hint" className={`${inputCls} pl-10 tabular-nums`} />
                        </div>
                      </Field>

                      <details className="group rounded-xl border border-surface-border">
                        <summary className="flex cursor-pointer list-none items-center gap-1.5 px-4 py-3 text-sm text-foreground/80">
                          Mais detalhes <span className="text-xs text-foreground/45">(opcional)</span>
                          <ChevronDown className="ml-auto h-4 w-4 text-foreground/45 transition-transform group-open:rotate-180" />
                        </summary>
                        <div className="flex flex-col gap-5 border-t border-surface-border px-4 py-4">
                          <Field id="tpl-specs" label="Especificações" optional hint="Uma por linha, no formato “Nome: valor”. Aparecem como uma lista no anúncio.">
                            <textarea id="tpl-specs" value={specificationsText} maxLength={5000} onChange={(e) => setSpecificationsText(e.target.value)} rows={3} placeholder={"Páginas: 5\nFunciona no celular: Sim"} aria-describedby="tpl-specs-hint" className={`${inputCls} resize-y`} />
                          </Field>
                          <Field id="tpl-inst" label="Parcelamento sugerido" optional hint="Em quantas vezes você gostaria que o cliente pudesse pagar. As condições finais são definidas no pagamento.">
                            <div className="relative">
                              <select id="tpl-inst" value={installments} onChange={(e) => setInstallments(e.target.value)} aria-describedby="tpl-inst-hint" className={`${inputCls} cursor-pointer appearance-none pr-10`}>
                                <option value="">Sem preferência</option>
                                {Array.from({ length: 12 }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n === 1 ? "À vista" : `Até ${n}x`}</option>)}
                              </select>
                              <ChevronDown className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-foreground/50" />
                            </div>
                          </Field>
                        </div>
                      </details>
                    </motion.div>
                  )}

                  {!success && step === 3 && (
                    <motion.div key="step3" initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -12 }} className="flex flex-col gap-6">
                      <p className="text-sm leading-relaxed text-foreground/65">Mostre todas as páginas que o cliente vai receber: início, sobre, serviços, contato, versão no celular… Você pode enviar até {MAX_IMAGES} imagens e escolher qual vira a capa. Se não tem link de demonstração, quanto mais páginas, melhor.</p>

                      <input ref={imgRef} type="file" accept="image/*" multiple className="sr-only" disabled={optimizingCovers} onChange={handleImages} />
                      {optimizingCovers && <p role="status" aria-live="polite" className="flex items-center gap-2 text-xs text-foreground/60"><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Preparando as imagens sem perder qualidade…</p>}

                      {coverPreviews.length > 0 && <p className="-mb-3 text-xs text-foreground/50 tabular-nums">{totalImages} de {MAX_IMAGES} imagens</p>}
                      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                        {coverPreviews.map((src, i) => (
                          <div key={src} className="group relative aspect-video overflow-hidden rounded-xl border border-surface-border bg-background">
                            <ProgressiveImage src={src} alt={`Imagem ${i + 1} do anúncio`} className="h-full w-full object-contain" />
                            {i > 0 && (
                              <button type="button" onClick={() => makeCover(i)} className="absolute bottom-2 left-2 rounded-md bg-background/90 px-2 py-0.5 text-[11px] text-foreground/80 opacity-0 backdrop-blur transition-opacity hover:text-foreground focus-visible:opacity-100 group-hover:opacity-100">Usar como capa</button>
                            )}
                            {i === 0 && <span className="absolute left-2 top-2 rounded-md bg-background/90 px-2 py-0.5 text-[11px] font-medium text-foreground backdrop-blur">Capa</span>}
                            <button type="button" onClick={() => removeImage(i)} aria-label={`Remover imagem ${i + 1}`} className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-md bg-background/90 text-foreground/70 opacity-0 backdrop-blur transition-opacity hover:text-red-500 focus-visible:opacity-100 group-hover:opacity-100">
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ))}
                        {coverImages.length < MAX_IMAGES && (
                          <button type="button" onClick={() => imgRef.current?.click()} disabled={optimizingCovers} className="flex aspect-video flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-surface-border text-foreground/55 transition-colors hover:border-foreground/30 hover:text-foreground/80 disabled:cursor-wait disabled:opacity-60">
                            <ImageIcon className="h-6 w-6" />
                            <span className="text-xs">{coverImages.length === 0 ? "Adicionar imagens" : "Adicionar mais"}</span>
                          </button>
                        )}
                      </div>

                      <Tip>
                        <strong className="font-medium text-foreground/85">Como tirar um bom print:</strong> abra o site em tela cheia e use <Kbd>Win</Kbd> + <Kbd>Shift</Kbd> + <Kbd>S</Kbd> no Windows ou <Kbd>⌘</Kbd> + <Kbd>Shift</Kbd> + <Kbd>4</Kbd> no Mac. Mostre a página inicial primeiro e, se der, um print no celular.
                      </Tip>

                      <details className="group rounded-xl border border-surface-border">
                        <summary className="flex cursor-pointer list-none items-center px-4 py-3 text-sm text-foreground/80">
                          Usar links de imagens já hospedadas
                          <ChevronDown className="ml-auto h-4 w-4 text-foreground/45 transition-transform group-open:rotate-180" />
                        </summary>
                        <div className="border-t border-surface-border px-4 py-4">
                          <Field id="tpl-urls" label="Links das imagens" optional hint="Um por linha, começando com https://. Use só imagens que você tem direito de publicar.">
                            <textarea id="tpl-urls" value={coverImageUrlText} onChange={(e) => setCoverImageUrlText(e.target.value)} rows={3} placeholder="https://exemplo.com/capa.png" aria-describedby="tpl-urls-hint" className={`${inputCls} resize-y`} />
                          </Field>
                        </div>
                      </details>

                      <section aria-label="Prévia do anúncio">
                        <p className="mb-2 text-sm font-medium text-foreground">Prévia do anúncio</p>
                        <div className="flex gap-4 rounded-xl border border-surface-border bg-background p-3">
                          <div className="aspect-video w-36 shrink-0 overflow-hidden rounded-lg bg-foreground/[0.05]">
                            {(coverPreviews[0] || coverImageUrls[0]) && <ProgressiveImage src={coverPreviews[0] || coverImageUrls[0]} alt="" className="h-full w-full object-cover" />}
                          </div>
                          <div className="min-w-0 flex-1 py-0.5">
                            <p className="truncate text-sm font-medium text-foreground">{name || "Nome do site"}</p>
                            <p className="mt-0.5 line-clamp-2 text-xs text-foreground/55">{description}</p>
                            <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] text-foreground/60">
                              {category && <span className="rounded border border-surface-border px-1.5 py-0.5">{category}</span>}
                              <span className="rounded border border-surface-border px-1.5 py-0.5">{deliveryType === "github" ? "GitHub" : "Arquivo .zip"}</span>
                              {tags.slice(0, 3).map((t) => <span key={t} className="rounded border border-surface-border px-1.5 py-0.5">{t}</span>)}
                            </div>
                          </div>
                          <p className="shrink-0 py-0.5 text-sm font-semibold tabular-nums text-foreground">{priceValue ? priceValue.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }) : "—"}</p>
                        </div>
                      </section>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {!success && (
                <footer className="flex items-center gap-3 border-t border-surface-border px-6 py-4">
                  <button type="button" onClick={() => (step > 1 ? setStep((s) => (s - 1) as 1 | 2 | 3) : handleClose())} className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm text-foreground/65 transition-colors hover:text-foreground">
                    {step > 1 && <ArrowLeft className="h-4 w-4" />}{step === 1 ? "Cancelar" : "Voltar"}
                  </button>
                  <p aria-live="polite" className="ml-auto hidden truncate text-xs text-foreground/50 sm:block">
                    {missing.length > 0 && `Falta: ${missing.join(", ")}`}
                  </p>
                  {step < 3 ? (
                    <button type="button" onClick={() => setStep((s) => (s + 1) as 2 | 3)} disabled={step === 1 ? !canGoStep2 : !canGoStep3} className="ml-auto inline-flex items-center gap-2 rounded-lg bg-accent px-5 py-2.5 text-sm font-medium text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40 sm:ml-0">
                      Continuar <ArrowRight className="h-4 w-4" />
                    </button>
                  ) : (
                    <button type="button" onClick={handleSubmit} disabled={!canSubmit || loading || optimizingCovers} className="ml-auto inline-flex items-center gap-2 rounded-lg bg-accent px-5 py-2.5 text-sm font-medium text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40 sm:ml-0">
                      {loading ? <><Loader2 className="h-4 w-4 animate-spin" /> Enviando…</> : "Enviar para análise"}
                    </button>
                  )}
                </footer>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
