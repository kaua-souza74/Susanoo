import type { Metadata } from "next";
import Link from "next/link";
import { LegalContact, LegalDocument, LegalOperator, LegalSection } from "@/components/legal/LegalDocument";
import { PAYOUT_HOLD_DAYS } from "@/lib/payouts/hold";
import { WITHDRAWAL_DAYS } from "@/lib/site-plans";

export const metadata: Metadata = {
  title: "Acordo de Desenvolvedor | Susanoo",
  description: "Comissão, repasse, reembolso e regras para vender sites na Susanoo.",
};

export default function DeveloperAgreementPage() {
  return (
    <LegalDocument title="Acordo de Desenvolvedor do Marketplace" summary="Comissão, repasse, reembolso e regras para vender na Susanoo." updated="31 de dezembro de 2026" path="/acordo-desenvolvedor">
      <LegalSection title="1. Partes e alcance">
        <p>Este acordo é entre o desenvolvedor identificado na conta e <LegalOperator />. <LegalContact /></p>
        <p>Ele vale para pedir autorização, enviar produtos, vender e atender clientes pela Susanoo. O desenvolvedor trabalha por conta própria: define seus preços, horários e forma de trabalhar, sem vínculo de emprego ou sociedade com a Susanoo.</p>
      </LegalSection>
      <LegalSection title="2. Autorização e avaliação">
        <p>É preciso ter 16 anos ou mais. Quem tem 16 ou 17 anos precisa enviar a autorização por escrito de um responsável legal antes de vender. Pedir acesso não garante a autorização, e cada produto passa por uma revisão própria, que inclui uma verificação automática de segurança. Essa verificação ajuda a achar problemas, mas não substitui a responsabilidade do desenvolvedor pelo código.</p>
      </LegalSection>
      <LegalSection title="3. Responsabilidades do desenvolvedor">
        <ul className="list-disc space-y-2 pl-6">
          <li>Dar informações verdadeiras sobre autoria, funcionamento, preço, prazo e limites do produto.</li>
          <li>Ter direito de usar e vender o código, as imagens, as marcas, as fontes e os demais materiais.</li>
          <li>Não enviar malware, senhas, dados pessoais sem autorização ou conteúdo ilegal.</li>
          <li>Entregar o combinado, dar 7 dias de ajustes depois da entrega e corrigir erros na garantia de 30 dias e nos prazos da lei.</li>
          <li>Usar os dados do cliente somente para o projeto, mantê-los em segurança e avisar a Susanoo sobre qualquer vazamento.</li>
        </ul>
      </LegalSection>
      <LegalSection title="4. Preço, comissão e repasse">
        <p>O desenvolvedor define o preço, a partir de R$ 49,99. A Susanoo fica com <strong>12%</strong> e o desenvolvedor recebe 88%. Com o selo Verificado na data da venda, a comissão é de <strong>8%</strong> e o desenvolvedor recebe 92%.</p>
        <p>O valor é liberado {PAYOUT_HOLD_DAYS.pix} dias depois da venda por Pix e {PAYOUT_HOLD_DAYS.card} dias depois da venda por cartão, e o repasse é feito por Pix. Os impostos sobre a parte recebida são responsabilidade do desenvolvedor. Uma mudança na comissão é avisada com pelo menos 30 dias de antecedência e não altera vendas já feitas.</p>
      </LegalSection>
      <LegalSection title="5. Reembolso e estorno">
        <p>O cliente pode desistir em até {WITHDRAWAL_DAYS} dias da compra ou do recebimento do site, sem explicar o motivo, e recebe tudo de volta. Ele também pode pedir reembolso se o site não for entregue, for diferente do combinado ou tiver um erro não corrigido.</p>
        <p>A venda reembolsada é cancelada: o desenvolvedor não recebe por ela, e a Susanoo não fica com a comissão. Se o repasse já tiver sido feito, o valor é descontado dos próximos. O desenvolvedor é ouvido quando o pedido depender da análise de um problema no trabalho dele.</p>
      </LegalSection>
      <LegalSection title="6. Vendas fora da plataforma">
        <p>Não é permitido pedir ou aceitar pagamento por fora de um cliente que chegou pela Susanoo, nem usar o chat para levar a negociação para outro lugar. Isso deixa o cliente sem proteção e pode causar a suspensão da autorização para vender, com direito de resposta.</p>
        <p>A Susanoo não participa de acordos feitos fora da plataforma e não responde por eles.</p>
      </LegalSection>
      <LegalSection title="7. Conversas com clientes">
        <p>A conversa é particular. Cliente ou desenvolvedor pode tocar em “Chamar a Susanoo”, e a equipe passa a ver toda aquela conversa para ajudar. O outro lado é avisado. As regras completas estão na <Link href="/privacidade" className="font-semibold text-foreground underline underline-offset-4">Política de Privacidade</Link>.</p>
      </LegalSection>
      <LegalSection title="8. Remoções e direito de resposta">
        <p>A Susanoo pode retirar um anúncio por violação deste acordo, risco de segurança, informação enganosa ou reclamação fundamentada, sempre informando o motivo. O anúncio deixa de receber novas compras, mas a conta e os projetos em andamento continuam.</p>
        <p>Na segunda remoção confirmada de projetos diferentes, novas publicações ficam suspensas até a análise de um administrador, que pode liberar ou manter a suspensão e registra o motivo. Casos graves ou repetidos podem encerrar a conta depois de análise humana, salvo urgência para proteger pessoas, dados ou sistemas.</p>
        <p>Para contestar, escreva pelo chat de suporte com os detalhes do caso. Os valores de vendas válidas já liberadas continuam sendo do desenvolvedor.</p>
      </LegalSection>
      <LegalSection title="9. Direitos sobre o material">
        <p>O desenvolvedor continua dono do material e permite que a Susanoo o revise, guarde, divulgue e entregue pela plataforma. O cliente que compra pode usar e alterar o site no próprio negócio, conforme os Termos de Serviço. Informe na oferta se houver alguma licença diferente.</p>
      </LegalSection>
      <LegalSection title="10. Saída e registro do aceite">
        <p>O desenvolvedor pode parar de vender quando quiser, mas precisa concluir ou resolver os projetos já pagos. Ao aceitar, a plataforma registra a versão e o horário. Um novo texto pode pedir um novo aceite antes de novas publicações.</p>
      </LegalSection>
    </LegalDocument>
  );
}
