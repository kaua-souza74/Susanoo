"use client";

import { useState } from "react";
import { Search } from "lucide-react";
import { BackButton } from "@/components/BackButton";
import { Accordion } from "@/components/home/Accordion";
import { PublicFooter } from "@/components/home/PublicFooter";

const FAQ_ITEMS = [
  {
    category: "Projetos e pagamentos",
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
        q: "Posso desistir e pedir reembolso?",
        a: "Sim. Você tem 7 dias, contados da compra ou do recebimento do site, para desistir e receber tudo de volta, sem explicar o motivo. Peça em Minhas compras, no botão 'Pedir reembolso'. Depois desse prazo, ainda há reembolso se o site não for entregue, for diferente do combinado ou tiver um erro não corrigido."
      },
      {
        q: "Posso pagar o desenvolvedor por fora?",
        a: "Não faça isso. Vendas e pagamentos fora da Susanoo não têm reembolso, garantia nem suporte da nossa equipe. Se alguém pedir pagamento por fora, toque em 'Chamar a Susanoo' no chat."
      },
      {
        q: "Qual é a diferença entre template, site pronto e projeto sob medida?",
        a: "Um template é uma base que pode ser personalizada. Um site pronto já foi criado e pode ser adquirido como está. No projeto sob medida, você conversa com um profissional para criar um site alinhado ao que seu negócio precisa."
      }
    ]
  },
  {
    category: "Etapas e acompanhamento",
    questions: [
      {
        q: "Como converso com o profissional do meu projeto?",
        a: "Abra o Chat no painel do cliente para enviar uma mensagem ao profissional responsável. Você também pode conhecer profissionais pela seção 'Profissionais'."
      },
      {
        q: "A Susanoo lê minhas conversas?",
        a: "Sua conversa com o desenvolvedor é particular. A equipe só passa a ver o chat se um de vocês tocar em 'Chamar a Susanoo'. Aí ela lê a conversa, responde e ajuda a resolver. O outro lado é avisado, e quem chamou pode encerrar quando quiser. O chat de suporte é sempre atendido pela equipe."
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
    questions: [
      {
        q: "Meu site vai aparecer no Google?",
        a: "O site pode ser estruturado com boas práticas de SEO, como títulos claros e conteúdo organizado. Isso ajuda o Google a entender suas páginas, mas não garante uma posição específica. O resultado também depende do conteúdo, da concorrência e de outros fatores."
      },
      {
        q: "Quem cuida da hospedagem e do domínio?",
        a: "Você escolhe. Com um plano mensal, a partir de R$ 39,99, a Susanoo cuida da hospedagem. O plano Completo, de R$ 59,99, também inclui o domínio no seu nome. Não há fidelidade. Sem plano, você recebe os arquivos e hospeda onde preferir."
      },
      {
        q: "Por quanto tempo posso pedir ajuda depois da publicação?",
        a: "Você tem 7 dias após a entrega para pedir suporte técnico e ajuda com dúvidas ou ajustes iniciais, sem custo adicional. Erros do site são corrigidos de graça durante a garantia."
      }
    ]
  }
];

const normalize = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export default function FAQPage() {
  const [query, setQuery] = useState("");
  const term = normalize(query.trim());
  const groups = FAQ_ITEMS
    .map((group) => ({ ...group, questions: group.questions.filter((item) => normalize(`${item.q} ${item.a}`).includes(term)) }))
    .filter((group) => group.questions.length > 0);

  return (
    <main className="min-h-screen bg-background text-foreground selection:bg-accent selection:text-white">
      <div className="mx-auto max-w-7xl px-5 pb-28 pt-24 md:px-8 md:pt-28">
        <BackButton />
        <h1 className="mt-10 max-w-4xl font-display text-5xl font-bold leading-[0.96] tracking-[-0.04em] text-balance md:text-8xl">O que você quer saber?</h1>
        <div className="relative mt-10 max-w-2xl">
          <Search className="pointer-events-none absolute left-0 top-1/2 h-6 w-6 -translate-y-1/2 text-foreground/60" aria-hidden="true" />
          <input type="search" aria-label="Buscar uma dúvida" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Busque por prazo, Pix, suporte" className="h-16 w-full border-b-2 border-foreground/25 bg-transparent pl-10 text-xl outline-none transition-colors duration-150 placeholder:text-foreground/55 focus:border-foreground" />
        </div>
        <div className="mt-20 grid gap-16">
          {groups.map((group) => (
            <section key={group.category} className="grid gap-6 lg:grid-cols-[0.45fr_1fr]">
              <h2 className="font-display text-2xl font-bold tracking-tight">{group.category}</h2>
              <Accordion items={group.questions} />
            </section>
          ))}
          {groups.length === 0 && <p className="text-lg text-foreground/70" role="status">Nada encontrado para “{query}”. Tente uma palavra mais simples.</p>}
        </div>
      </div>
      <PublicFooter />
    </main>
  );
}
