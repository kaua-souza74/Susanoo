import Link from "next/link";
import { CircleDollarSign, Headset, MessageSquareText, PenLine, Rocket, Route, ShieldAlert } from "lucide-react";
import { WITHDRAWAL_DAYS } from "@/lib/site-plans";

/** O que a pessoa pode fazer depois de comprar, e os avisos que protegem a compra dela. */
export function BuyerGuide({ projectId, onRefund }: { projectId?: string; onRefund?: () => void }) {
  const steps = [
    { icon: PenLine, title: "Personalize", text: "Marque no próprio site o que quer mudar e envie textos, cores e fotos.", href: projectId ? `/projects/${projectId}/customize` : "/projects", action: "Personalizar" },
    { icon: Route, title: "Acompanhe", text: "Veja em que etapa o site está e qual é o próximo passo.", href: projectId ? `/timeline?project=${projectId}` : "/projects", action: "Ver andamento" },
    { icon: MessageSquareText, title: "Converse", text: "Tire dúvidas e combine os detalhes pelo chat. Tudo fica registrado.", href: "/chat", action: "Abrir o chat" },
    { icon: Headset, title: "Chame a Susanoo", text: "Sua conversa com o desenvolvedor é particular. Se algo não for bem, toque em “Chamar a Susanoo” no topo do chat: a equipe passa a ver a conversa e ajuda.", href: "/chat", action: "Ir para o chat" },
    { icon: Rocket, title: "Coloque no ar", text: "Quando o site ficar pronto, hospede onde quiser ou assine um plano para a gente cuidar.", href: "/planos", action: "Ver planos" },
    { icon: CircleDollarSign, title: "Mudou de ideia?", text: `Você tem ${WITHDRAWAL_DAYS} dias para desistir e receber tudo de volta, sem explicar o motivo.`, href: "/projects?reembolso=1", action: "Pedir reembolso" },
  ];
  const link = "mt-2 inline-block text-[13px] font-medium underline underline-offset-4 hover:text-accent";
  return (
    <div>
      <ul className="grid gap-x-8 gap-y-6 sm:grid-cols-2 lg:grid-cols-3">
        {steps.map(({ icon: Icon, title, text, href, action }, index) => (
          <li key={title} className="flex gap-3">
            <Icon className="mt-0.5 h-5 w-5 shrink-0 text-accent" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold">{title}</p>
              <p className="mt-1 text-[13px] leading-relaxed text-foreground/70">{text}</p>
              {index === steps.length - 1 && onRefund ? <button type="button" onClick={onRefund} className={link}>{action}</button> : <Link href={href} className={link}>{action}</Link>}
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-6 flex gap-3 rounded-xl bg-amber-500/10 p-4 text-[13px] leading-relaxed text-foreground/85">
        <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-500" aria-hidden="true" />
        <span><strong className="font-semibold">Compre e pague só pela Susanoo.</strong> Se alguém pedir pagamento por fora, não pague e chame a equipe. O que é vendido ou pago fora da plataforma não tem reembolso, garantia nem suporte da Susanoo.</span>
      </p>
    </div>
  );
}
