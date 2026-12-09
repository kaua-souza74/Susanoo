"use client";
import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { HelpCircle, ChevronDown, ChevronUp, Search, Sparkles, MessageSquare, ShieldCheck, CreditCard, ArrowLeft } from "lucide-react";
import { useRouter } from "next/navigation";

const FAQ_ITEMS = [
  {
    category: "Projetos e pagamentos",
    icon: CreditCard,
    questions: [
      {
        q: "Onde acompanho o andamento do projeto?",
        a: "Depois que o pagamento for confirmado, o cronograma aparece no seu painel. Você pode consultar as etapas, as tarefas e o que já foi concluído."
      },
      {
        q: "Como posso pagar?",
        a: "Você pode pagar por Pix ou cartão de crédito. No checkout, aparecem as opções de parcelamento disponíveis. A confirmação do Pix libera o projeto automaticamente."
      },
      {
        q: "Qual é a diferença entre template, site pronto e projeto sob medida?",
        a: "Um template é uma base que pode ser personalizada. Um site pronto já foi criado e pode ser adquirido como está. No projeto sob medida, você conversa com um profissional para criar um site alinhado ao que seu negócio precisa."
      }
    ]
  },
  {
    category: "Etapas e acompanhamento",
    icon: Sparkles,
    questions: [
      {
        q: "Como converso com o profissional do meu projeto?",
        a: "Abra o Chat no painel do cliente para enviar uma mensagem ao profissional responsável. Você também pode conhecer profissionais pela seção 'Profissionais'."
      },
      {
        q: "Como acompanho as tarefas do meu site?",
        a: "No painel, você consulta o cronograma e vê as tarefas por etapa: 'A Fazer', 'Em Produção' e 'Concluído'. Assim, fica mais fácil saber o que já foi feito e o que vem depois."
      },
      {
        q: "O que acontece antes de meu site ser publicado?",
        a: "Quando o desenvolvimento termina, você recebe um link para revisar o site. Depois da sua aprovação, o profissional publica a versão final."
      }
    ]
  },
  {
    category: "Publicação e suporte",
    icon: ShieldCheck,
    questions: [
      {
        q: "Meu site vai aparecer no Google?",
        a: "O site pode ser estruturado com boas práticas de SEO, como títulos claros e conteúdo organizado. Isso ajuda o Google a entender suas páginas, mas não garante uma posição específica. O resultado também depende do conteúdo, da concorrência e de outros fatores."
      },
      {
        q: "Por quanto tempo posso pedir ajuda depois da publicação?",
        a: "Você tem 7 dias após a entrega para pedir suporte técnico e ajuda com dúvidas ou ajustes iniciais, sem custo adicional."
      },
      {
        q: "Quando o profissional recebe o pagamento?",
        a: "O valor fica retido pela plataforma até você revisar o site e confirmar que as etapas combinadas foram concluídas. Depois, o pagamento é liberado ao profissional."
      }
    ]
  }
];

export default function FAQPage() {
  const router = useRouter();
  const [searchQuery, setSearchQuery] = useState("");
  const [expandedIndex, setExpandedIndex] = useState<string | null>(null);

  const toggleExpand = (id: string) => {
    setExpandedIndex(expandedIndex === id ? null : id);
  };

  const filteredFaq = FAQ_ITEMS.map(category => {
    const filteredQuestions = category.questions.filter(
      item =>
        item.q.toLowerCase().includes(searchQuery.toLowerCase()) ||
        item.a.toLowerCase().includes(searchQuery.toLowerCase())
    );
    return { ...category, questions: filteredQuestions };
  }).filter(category => category.questions.length > 0);

  return (
    <div className="min-h-screen bg-background text-foreground transition-colors selection:bg-accent selection:text-white pt-28 pb-20 px-4 md:px-6">
      <div className="max-w-4xl mx-auto">
        {/* Voltar */}
        <button
          onClick={() => router.push("/")}
          className="flex items-center gap-2 text-sm font-bold opacity-60 hover:opacity-100 transition-opacity uppercase tracking-wider mb-8 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" /> Voltar ao Início
        </button>

        {/* Título Principal */}
        <div className="text-center md:text-left mb-12">
          <span className="text-xs font-black uppercase tracking-[0.24em] text-accent mb-3 block">Perguntas frequentes</span>
          <h1 className="text-4xl md:text-5xl lg:text-6xl font-black uppercase italic tracking-tighter mb-4">
            Como podemos ajudar?
          </h1>
          <p className="text-base md:text-lg text-foreground/50 font-bold max-w-2xl leading-relaxed italic border-l-4 border-accent pl-4">
            Encontre respostas sobre projetos, pagamentos, publicação e suporte. Se ainda tiver dúvidas, fale com a equipe.
          </p>
        </div>

        {/* Busca */}
        <div className="relative mb-12">
          <Search className="w-5 h-5 absolute left-5 top-1/2 -translate-y-1/2 text-foreground/25" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="O que você quer saber? Ex.: prazo, pagamento..."
            className="w-full bg-surface border border-surface-border rounded-2xl py-4.5 pl-14 pr-6 text-[15px] font-medium text-foreground focus:border-accent/50 focus:outline-none transition-all placeholder:text-foreground/25 shadow-sm"
          />
        </div>

        {/* Lista de FAQ */}
        <div className="space-y-10">
          {filteredFaq.length > 0 ? (
            filteredFaq.map((cat, catIdx) => {
              const CategoryIcon = cat.icon;
              return (
                <div key={catIdx} className="space-y-4">
                  <div className="flex items-center gap-2 pb-2 border-b border-surface-border">
                    <CategoryIcon className="w-5 h-5 text-accent" />
                    <h2 className="text-sm font-black uppercase tracking-wider text-foreground/75">
                      {cat.category}
                    </h2>
                  </div>

                  <div className="flex flex-col gap-3">
                    {cat.questions.map((item, qIdx) => {
                      const id = `${catIdx}-${qIdx}`;
                      const isExpanded = expandedIndex === id;
                      return (
                        <div
                          key={qIdx}
                          className={`bg-surface border border-surface-border rounded-2xl overflow-hidden transition-all duration-350 ${
                            isExpanded ? "shadow-md hover:border-accent/30" : "hover:border-foreground/15"
                          }`}
                        >
                          <button
                            onClick={() => toggleExpand(id)}
                            className="w-full text-left p-5 md:p-6 flex items-center justify-between gap-4 font-black text-sm md:text-base text-foreground cursor-pointer"
                          >
                            <span className={isExpanded ? "text-accent" : ""}>{item.q}</span>
                            {isExpanded ? (
                              <ChevronUp className="w-5 h-5 text-accent shrink-0" />
                            ) : (
                              <ChevronDown className="w-5 h-5 text-foreground/40 shrink-0" />
                            )}
                          </button>

                          <AnimatePresence initial={false}>
                            {isExpanded && (
                              <motion.div
                                initial={{ height: 0, opacity: 0 }}
                                animate={{ height: "auto", opacity: 1 }}
                                exit={{ height: 0, opacity: 0 }}
                                transition={{ duration: 0.25, ease: "easeInOut" }}
                              >
                                <div className="px-5 pb-5 md:px-6 md:pb-6 text-sm text-foreground/60 leading-relaxed border-t border-surface-border/50 pt-4 font-medium">
                                  {item.a}
                                </div>
                              </motion.div>
                            )}
                          </AnimatePresence>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })
          ) : (
            <div className="py-16 text-center border border-dashed border-surface-border rounded-2xl">
              <HelpCircle className="w-12 h-12 text-foreground/20 mx-auto mb-4" />
              <h3 className="text-lg font-bold text-foreground/45">Não encontrei essa dúvida</h3>
              <p className="text-sm text-foreground/30 mt-1">Tente buscar por uma palavra mais simples.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
