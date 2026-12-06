"use client";
import { useEffect, useState, use } from "react";
import { useRouter } from "next/navigation";
import { MapPin, Star, ShieldCheck, Mail, ArrowLeft, Globe, Code2, AtSign, Briefcase, ExternalLink } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { ReviewsSection } from "@/components/ReviewsSection";
import { supabase } from "@/lib/supabase";
import { hasCompletedClientProfile } from "@/lib/account";

export default function DeveloperProfilePage({ params }: { params: Promise<{ id: string }> }) {
    const router = useRouter();
    const resolvedParams = use(params);
    const [dev, setDev] = useState<any>(null);
    const [devProjects, setDevProjects] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);

    const handleContact = async () => {
        const { data: { user } } = await supabase.auth.getUser();
        const isDeveloper = user?.user_metadata?.role === "developer";
        if (!isDeveloper && !(await hasCompletedClientProfile())) {
            sessionStorage.setItem("susanoo_flash_toast", "Complete os dados essenciais do perfil antes de enviar uma solicitação.");
            router.push(`/dashboard/profile?intent=request&developerId=${resolvedParams.id}`);
            return;
        }
        router.push(`/dashboard/chat?devId=${dev.id}&devName=${encodeURIComponent(dev.name || '')}`);
    };

    useEffect(() => {
        const fetchDevData = async () => {
            setLoading(true);
            try {
                // 1. Busca perfil real na tabela profiles
                const { data: profile } = await supabase
                    .from('profiles')
                    .select('*')
                    .eq('id', resolvedParams.id)
                    .single();

                if (profile) {
                    setDev(profile);
                    // 2. Busca projetos reais vinculados ao desenvolvedor
                    const { data: projs } = await supabase
                        .from('projects')
                        .select('id,name,cover_url,category')
                        .eq('developer_id', resolvedParams.id)
                        .eq('show_in_gallery', true);
                    setDevProjects(projs || []);
                } else {
                    setDev(null);
                }
            } catch (err) {
                console.error("Erro ao buscar desenvolvedor:", err);
                setDev(null);
            } finally {
                setLoading(false);
            }
        };

        fetchDevData();
    }, [resolvedParams.id]);

    if (loading) {
        return (
            <div className="flex-1 w-full bg-background flex items-center justify-center min-h-[70vh]">
                <div className="w-8 h-8 border-2 border-surface-border border-t-accent rounded-full animate-spin" />
            </div>
        );
    }

    if (!dev) {
        return (
            <div className="flex-1 w-full bg-background text-foreground flex flex-col items-center justify-center p-8 text-center min-h-[70vh]">
                <div className="w-16 h-16 rounded-2xl bg-surface border border-surface-border flex items-center justify-center text-foreground/40 mb-4">
                    <Briefcase className="w-8 h-8" />
                </div>
                <h2 className="text-xl font-bold mb-2">Desenvolvedor não encontrado</h2>
                <p className="text-sm text-foreground/50 max-w-sm mb-6">O perfil solicitado não foi localizado ou não está mais ativo na plataforma.</p>
                <button
                    onClick={() => router.push("/dashboard/developers")}
                    className="px-5 py-2.5 bg-accent hover:bg-accent/90 text-white rounded-xl text-xs font-bold transition-all cursor-pointer"
                >
                    Voltar aos Desenvolvedores
                </button>
            </div>
        );
    }

    const devSkills: string[] = Array.isArray(dev.skills) ? dev.skills : ["Next.js", "React", "TailwindCSS"];
    const devBanner = dev.banner_url || "https://images.unsplash.com/photo-1555066931-4365d14bab8c?auto=format&fit=crop&w=1500&q=80";
    const devAvatar = dev.avatar_url || "";

    return (
        <div className="flex-1 overflow-y-auto w-full bg-background text-foreground transition-colors duration-300 pb-20">
            <div className="sticky top-0 z-50 p-6 bg-background/80 backdrop-blur-md border-b border-surface-border flex items-center justify-between">
                <div className="flex items-center gap-4">
                    <button onClick={() => router.back()} className="w-10 h-10 flex items-center justify-center rounded-xl bg-surface border border-surface-border text-foreground hover:bg-surface-border transition-colors">
                        <ArrowLeft className="w-5 h-5"/>
                    </button>
                    <div className="font-bold tracking-widest uppercase text-xs text-foreground/50">Perfil Profissional</div>
                </div>
            </div>

            <div 
                className="w-full relative h-[350px] bg-surface flex items-end px-8 md:px-16 pb-8 border-b border-surface-border shadow-inner"
                style={{
                    backgroundImage: `url(${devBanner})`,
                    backgroundSize: 'cover',
                    backgroundPosition: 'center',
                }}
            >
                <div className="absolute inset-0 bg-gradient-to-t from-black via-black/40 to-transparent pointer-events-none" />
                
                <div className="relative z-10 flex flex-col sm:flex-row items-center gap-6 w-full max-w-5xl mx-auto translate-y-20">
                    <motion.div initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: "spring", damping: 20 }}>
                        <div className="w-32 h-32 md:w-40 md:h-40 rounded-full bg-background border-4 border-background overflow-hidden relative shadow-2xl flex items-center justify-center">
                            {devAvatar && devAvatar.startsWith("http") ? (
                                <img src={devAvatar} alt={dev.name || "Desenvolvedor"} className="w-full h-full object-cover" />
                            ) : (
                                <span className="text-4xl font-black text-foreground/30 italic uppercase tracking-tighter">
                                    {(dev.name || "DEV").substring(0, 2)}
                                </span>
                            )}
                        </div>
                    </motion.div>
                    
                    <div className="flex-1 text-center sm:text-left mt-4 sm:mt-0">
                        <motion.div initial={{ x: -20, opacity: 0 }} animate={{ x: 0, opacity: 1 }} transition={{ delay: 0.1 }} className="flex flex-col sm:flex-row sm:items-center gap-3 mb-2">
                            <h1 className="text-4xl md:text-5xl font-black tracking-tight text-white drop-shadow-md">{dev.name}</h1>
                            {dev.verified && (
                                <span className="bg-accent/80 backdrop-blur-sm text-white border border-accent/20 px-3 py-1 rounded-full text-[10px] font-black uppercase inline-flex items-center gap-1 mx-auto sm:mx-0 w-fit shadow-lg">
                                    <ShieldCheck className="w-3 h-3"/> Especialista Verificado
                                </span>
                            )}
                        </motion.div>
                        <motion.p initial={{ x: -20, opacity: 0 }} animate={{ x: 0, opacity: 1 }} transition={{ delay: 0.2 }} className="text-white/80 font-bold text-sm sm:text-base flex items-center justify-center sm:justify-start gap-4 drop-shadow">
                            <span className="flex items-center gap-1"><MapPin className="w-4 h-4"/> {dev.location || "Brasil"}</span>
                            <span className="flex items-center gap-1"><Star className="w-4 h-4 text-emerald-400 fill-emerald-400"/> {dev.rating || "5.0"} Top Rated</span>
                        </motion.p>
                    </div>

                    <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ delay: 0.3 }} className="flex items-center gap-4 mt-6 sm:mt-0">
                         <button 
                            onClick={handleContact}
                            className="bg-white text-black hover:bg-white/90 font-black text-xs uppercase tracking-widest px-8 py-4 rounded-2xl transition-all shadow-xl hover:scale-105 active:scale-95 flex items-center gap-2"
                        >
                            <Mail className="w-4 h-4" /> Entrar em Contato
                        </button>
                    </motion.div>
                </div>
            </div>

            <div className="mx-auto grid w-full max-w-5xl grid-cols-1 gap-6 px-4 pb-20 pt-6 sm:px-6 sm:pt-10 md:grid-cols-3 md:gap-8 md:pt-16">
                <div className="md:col-span-2 space-y-6">
                    <motion.div initial={{opacity: 0, y: 20}} animate={{opacity: 1, y: 0}} transition={{ delay: 0.4 }} className="rounded-[2rem] border border-surface-border bg-surface p-5 shadow-sm sm:p-8">
                        <h3 className="text-xl font-bold mb-4 flex items-center gap-2"><Briefcase className="w-5 h-5 text-accent"/> Sobre o Profissional</h3>
                        <p className="text-foreground/70 leading-relaxed font-medium text-sm md:text-base mb-8">
                            {dev.bio || "Desenvolvedor parceiro da comunidade Susanoo."}
                        </p>

                        <h4 className="text-[11px] font-black text-foreground/40 uppercase tracking-widest mb-4">Tecnologias de Domínio</h4>
                        <div className="flex flex-wrap gap-2">
                            {devSkills.map((skill, i) => (
                                <motion.span 
                                    initial={{ opacity: 0, scale: 0.8 }}
                                    animate={{ opacity: 1, scale: 1 }}
                                    transition={{ delay: 0.5 + (i * 0.1) }}
                                    key={skill} 
                                    className="bg-background border border-surface-border text-foreground px-4 py-2 rounded-xl text-xs font-bold shadow-sm flex items-center gap-2"
                                >
                                    <div className="w-1.5 h-1.5 rounded-full bg-accent" /> {skill}
                                </motion.span>
                            ))}
                        </div>
                    </motion.div>

                    {/* Projetos Showcase */}
                    <motion.div initial={{opacity: 0, y: 20}} animate={{opacity: 1, y: 0}} transition={{ delay: 0.6 }} className="mt-8">
                        <h3 className="text-xl font-bold mb-6">Projetos Destacados</h3>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                            {devProjects.length > 0 ? (
                                devProjects.map((proj) => (
                                    <div key={proj.id} className="group relative rounded-3xl overflow-hidden bg-surface border border-surface-border shadow-lg cursor-pointer">
                                        <div className="aspect-video w-full overflow-hidden">
                                            <img src={proj.cover_url || "https://images.unsplash.com/photo-1460925895917-afdab827c52f?auto=format&fit=crop&w=600&q=80"} alt={proj.name} className="w-full h-full object-cover grayscale-[0.3] group-hover:grayscale-0 group-hover:scale-105 transition-all duration-700" />
                                        </div>
                                        <div className="absolute inset-0 bg-gradient-to-t from-black via-black/40 to-transparent opacity-80 group-hover:opacity-60 transition-opacity" />
                                        <div className="absolute bottom-4 left-4 right-4 z-20">
                                            <p className="text-[10px] font-black uppercase text-accent tracking-widest">{proj.category || "Site"}</p>
                                            <h4 className="text-white font-bold text-lg">{proj.name}</h4>
                                        </div>
                                        <div className="absolute top-4 right-4 z-20 opacity-0 group-hover:opacity-100 transition-opacity scale-90 group-hover:scale-100">
                                            <div className="w-10 h-10 bg-white rounded-full flex items-center justify-center text-black shadow-xl hover:scale-110 transition-transform">
                                                <ExternalLink className="w-4 h-4" />
                                            </div>
                                        </div>
                                    </div>
                                ))
                            ) : (
                                <p className="text-xs text-foreground/40 italic col-span-2">Nenhum projeto cadastrado por este profissional ainda.</p>
                            )}
                        </div>
                    </motion.div>

                    <div className="mt-12 pt-8 border-t border-surface-border">
                        <ReviewsSection developerId={dev.id.toString()} />
                    </div>
                </div>

                <div className="space-y-6">
                    <motion.div initial={{opacity: 0, x: 20}} animate={{opacity: 1, x: 0}} transition={{delay: 0.4}} className="flex flex-col items-center rounded-[2rem] border border-surface-border bg-surface p-5 text-center shadow-sm sm:p-8">
                        <div className="w-20 h-20 rounded-full bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center mb-6 relative">
                            <Star className="w-10 h-10 text-emerald-500 fill-emerald-500" />
                            <div className="absolute -inset-2 border border-emerald-500/30 rounded-full animate-ping opacity-20" />
                        </div>
                        <h4 className="text-2xl font-black text-foreground uppercase tracking-tighter">Top Rated</h4>
                        <p className="text-sm font-bold text-foreground/40 mt-3 leading-relaxed">
                           Avaliado com <span className="text-emerald-500">{dev.rating} estrelas</span> na rede Susanoo por clientes altamente satisfeitos.
                        </p>
                    </motion.div>

                    <motion.div initial={{opacity: 0, x: 20}} animate={{opacity: 1, x: 0}} transition={{delay: 0.5}} className="rounded-[2rem] border border-surface-border bg-surface p-5 shadow-sm sm:p-8">
                        <h3 className="text-lg font-bold mb-6">Links Oficiais</h3>
                        <div className="space-y-4">
                            <div className="flex items-center gap-4 bg-background border border-surface-border p-4 rounded-2xl cursor-pointer hover:border-accent/40 transition-colors group">
                                <div className="p-3 rounded-xl bg-surface group-hover:bg-accent/10 transition-colors shrink-0">
                                    <Globe className="w-5 h-5 text-foreground/40 group-hover:text-accent transition-colors" />
                                </div>
                                <div className="min-w-0 flex-1">
                                    <p className="text-[10px] font-black text-foreground/40 uppercase tracking-widest">Site Pessoal</p>
                                    <p className="text-sm font-bold truncate group-hover:text-accent transition-colors">portfolio.{dev.name.toLowerCase().split(' ')[0]}.br</p>
                                </div>
                            </div>
                            <div className="flex items-center gap-4 bg-background border border-surface-border p-4 rounded-2xl cursor-pointer hover:border-accent/40 transition-colors group">
                                <div className="p-3 rounded-xl bg-surface group-hover:bg-accent/10 transition-colors shrink-0">
                                    <Code2 className="w-5 h-5 text-foreground/40 group-hover:text-accent transition-colors" />
                                </div>
                                <div className="min-w-0 flex-1">
                                    <p className="text-[10px] font-black text-foreground/40 uppercase tracking-widest">Github</p>
                                    <p className="text-sm font-bold truncate group-hover:text-accent transition-colors">github.com/{dev.name.toLowerCase().replace(/\s+/g, "")}</p>
                                </div>
                            </div>
                        </div>
                    </motion.div>
                </div>
            </div>
        </div>
    );
}
