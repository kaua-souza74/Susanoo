import type { Metadata } from "next";
import Link from "next/link";
import { LegalContact, LegalDocument, LegalOperator, LegalSection } from "@/components/legal/LegalDocument";
import { INSTAGRAM } from "@/lib/instagram";
import { LEGAL_UPDATED_LABEL } from "@/lib/legal-version";
import { formatCents, PLAN_GRACE_DAYS, SITE_PLAN_IDS, SITE_PLANS, WITHDRAWAL_DAYS } from "@/lib/site-plans";

export const metadata: Metadata = {
  title: "Termos de Serviço | Susanoo",
  description: "Regras para comprar sites, pedir reembolso, assinar um plano mensal e usar a Susanoo.",
};

const link = "font-semibold text-foreground underline underline-offset-4";

export default function TermsPage() {
  return (
    <LegalDocument title="Termos de Serviço" summary="Como funcionam as compras, o reembolso, os planos mensais e a ajuda da equipe na Susanoo." updated={LEGAL_UPDATED_LABEL} path="/termos">
      <LegalSection title="1. Quem somos">
        <p>A Susanoo é operada por <LegalOperator />. <LegalContact /></p>
        <p>Nossa conta oficial no Instagram é <a href={INSTAGRAM.url} target="_blank" rel="noopener noreferrer" className={link}>{INSTAGRAM.handle}</a>. Desconfie de outros perfis que peçam pagamento em nome da Susanoo.</p>
        <p>Estes termos valem para quem cria uma conta, compra, vende ou usa a plataforma. No pagamento, pedimos o aceite e guardamos a versão aceita, com data e hora.</p>
      </LegalSection>
      <LegalSection title="2. O que a Susanoo oferece">
        <p>Você pode comprar modelos e sites prontos, pedir um site sob medida, acompanhar o projeto, conversar com o desenvolvedor e contratar um plano mensal para manter o site no ar.</p>
        <p>Antes de pagar, a página do produto ou a proposta mostra o que será entregue, o preço e o prazo. O que foi prometido na oferta faz parte do contrato.</p>
      </LegalSection>
      <LegalSection title="3. Conta">
        <p>Para criar uma conta, é preciso ter 16 anos ou mais. Quem tem 16 ou 17 anos só pode comprar, vender ou contratar com a autorização da mãe, do pai ou de outro responsável legal, e a Susanoo pode pedir a comprovação dessa autorização. Use dados verdadeiros, cuide da sua senha e avise a equipe se suspeitar de acesso indevido.</p>
        <p>Não é permitido usar a plataforma para fraude, assédio, conteúdo ilegal, violação de direitos de outras pessoas, invasão de sistemas ou envio de código malicioso.</p>
      </LegalSection>
      <LegalSection title="4. Compra, pagamento e entrega">
        <p>O preço do site é pago <strong>uma vez</strong>, por Pix ou cartão, pelo Mercado Pago. Hospedagem, domínio e plano mensal não estão incluídos nesse preço, a menos que a oferta diga o contrário.</p>
        <p>Nunca peça nem envie dados de cartão pelo chat. Depois da entrega, você tem 7 dias de ajustes sem custo, como trocar um texto, uma foto ou uma cor. Uma página ou função nova é orçamento à parte.</p>
      </LegalSection>
      <LegalSection title="5. Desistência, reembolso e estorno">
        <p><strong>Você pode desistir em até {WITHDRAWAL_DAYS} dias e receber todo o valor pago de volta</strong>, sem explicar o motivo. O prazo conta da contratação ou do recebimento do site, o que acontecer por último. É o direito de arrependimento do artigo 49 do Código de Defesa do Consumidor.</p>
        <ul className="list-disc space-y-2 pl-6">
          <li><strong>Como pedir:</strong> em <Link href="/projects?reembolso=1" className={link}>Minhas compras</Link>, toque em “Pedir reembolso”. A confirmação de que recebemos o pedido aparece na hora.</li>
          <li><strong>Como você recebe:</strong> assim que conferimos o pedido, solicitamos a devolução ao Mercado Pago, pelo mesmo meio do pagamento. No Pix, o valor volta para a conta de origem. No cartão, é feito o estorno, e a data em que ele aparece na fatura depende do banco.</li>
          <li><strong>O que acontece com o projeto:</strong> ele é cancelado, e a licença de uso do site termina. Um plano mensal contratado junto também é cancelado, sem custo.</li>
        </ul>
        <p><strong>Depois dos {WITHDRAWAL_DAYS} dias,</strong> você ainda pode pedir reembolso quando o site não for entregue, for diferente do combinado ou tiver um erro que não foi corrigido no prazo da lei. Nesses casos, você escolhe entre refazer o serviço, receber o dinheiro de volta ou ter um desconto no preço. Fora dessas situações, a simples mudança de ideia não dá direito a reembolso.</p>
      </LegalSection>
      <LegalSection title="6. Garantia">
        <p>Erros do site entregue, como um botão que não funciona, são corrigidos sem custo. Oferecemos 30 dias de garantia, que <strong>se somam</strong> aos prazos de reclamação do Código de Defesa do Consumidor e não os substituem.</p>
        <p>A garantia não cobre mudanças feitas por você ou por outra pessoa no código, nem falhas de uma hospedagem ou de um serviço que não foi contratado com a Susanoo.</p>
      </LegalSection>
      <LegalSection title="7. Planos mensais">
        <p>O plano mensal é opcional. Sem ele, você recebe os arquivos do site e hospeda onde quiser, por sua conta.</p>
        <ul className="list-disc space-y-2 pl-6">
          {SITE_PLAN_IDS.map((id) => <li key={id}><strong>{SITE_PLANS[id].name}, {formatCents(SITE_PLANS[id].priceCents)} por mês:</strong> {SITE_PLANS[id].includes.join(", ").toLowerCase().replace(".com.br no seu nome", ".com.br no nome do cliente")}.</li>)}
        </ul>
        <ul className="list-disc space-y-2 pl-6">
          <li><strong>Ajuste</strong> é trocar um texto, uma foto ou uma cor. Ajustes não usados não passam para o mês seguinte. Corrigir um erro nosso não conta como ajuste.</li>
          <li><strong>Cancelamento:</strong> não há fidelidade nem multa. Você cancela quando quiser pelo chat de suporte, e o site fica no ar até o fim do período pago. A desistência em até {WITHDRAWAL_DAYS} dias da contratação devolve todo o valor.</li>
          <li><strong>Domínio do plano Completo:</strong> ele é registrado no nome do cliente e continua sendo dele. A Susanoo adianta o custo de um ano. Se você cancelar antes de 12 meses, paga só a parte desse custo que falta, dividida por mês. Exemplo: um domínio de R$ 40,00, com cancelamento depois de 6 meses, gera um acerto de R$ 20,00.</li>
          <li><strong>Atraso:</strong> avisamos sobre o vencimento e damos {PLAN_GRACE_DAYS} dias de tolerância. Depois disso, o site fica temporariamente indisponível até o pagamento ser confirmado. Não apagamos o site por causa do atraso sem avisar antes e dar a chance de pedir uma cópia dos arquivos.</li>
          <li><strong>Mudança de preço:</strong> avisamos com pelo menos 30 dias de antecedência, e você pode cancelar antes de ela valer.</li>
        </ul>
      </LegalSection>
      <LegalSection title="8. Compras e pagamentos fora da Susanoo">
        <p>Combine e pague somente pela plataforma. Se alguém pedir pagamento por fora, não pague e chame a equipe.</p>
        <p><strong>A Susanoo não participa de vendas, pagamentos ou acordos feitos fora da plataforma e não responde por eles.</strong> Eles não têm reembolso, garantia, registro nem suporte da Susanoo. Isso não diminui nenhum direito seu nas compras feitas aqui.</p>
      </LegalSection>
      <LegalSection title="9. Chat e o botão “Chamar a Susanoo”">
        <p>A conversa entre cliente e desenvolvedor é particular. A equipe só passa a ver a conversa quando um dos dois toca em <strong>“Chamar a Susanoo”</strong>. A partir daí, ela vê as mensagens e os arquivos daquela conversa, inclusive os antigos, e pode responder. A outra pessoa recebe um aviso.</p>
        <p>O acesso termina quando o chamado é encerrado ou depois de 30 dias. As conversas de suporte e os projetos feitos pela própria Susanoo são sempre atendidos pela equipe. As exceções estão na <Link href="/privacidade" className={link}>Política de Privacidade</Link>.</p>
      </LegalSection>
      <LegalSection title="10. Conteúdo e direitos autorais">
        <p>Ao enviar textos, fotos, marcas ou arquivos, você declara que pode usá-los e permite que a Susanoo e o desenvolvedor os usem apenas para prestar o serviço. O conteúdo continua sendo seu.</p>
        <p>Depois do pagamento, você pode usar e alterar o site comprado no seu negócio. Salvo acordo por escrito, a compra não dá exclusividade sobre um modelo, que pode ser vendido a outras pessoas, nem permite revender o modelo como produto. Licenças de terceiros, como fontes e imagens, seguem as próprias regras.</p>
      </LegalSection>
      <LegalSection title="11. Moderação e suspensão">
        <p>A Susanoo pode retirar um anúncio por violação destes termos, risco a usuários, reclamação fundamentada ou obrigação legal. O desenvolvedor é informado do motivo e pode pedir revisão por uma pessoa.</p>
        <p>Na segunda remoção confirmada de projetos diferentes do mesmo desenvolvedor, novas publicações ficam suspensas até a análise de um administrador. Violações graves ou repetidas podem encerrar a conta, depois de análise humana e aviso do motivo, salvo urgência para proteger pessoas ou sistemas. A suspensão de um desenvolvedor não apaga o projeto nem os direitos do cliente.</p>
      </LegalSection>
      <LegalSection title="12. Disponibilidade e suporte">
        <p>Manutenção e falhas de fornecedores podem causar interrupções. Trabalhamos para resolver o quanto antes, sem prometer funcionamento ininterrupto. O suporte é feito pelo chat da plataforma.</p>
      </LegalSection>
      <LegalSection title="13. Mudanças e lei aplicável">
        <p>Se estes termos mudarem, publicamos a nova versão aqui com a data. Compras já feitas seguem a versão aceita no pagamento. Vale a lei brasileira, e o consumidor pode entrar com uma ação na cidade onde mora. Nada nestes termos reduz direitos garantidos por lei.</p>
      </LegalSection>
    </LegalDocument>
  );
}
