import type { Metadata } from "next";
import { LegalDocument, LegalOperator, LegalPending, LegalSection } from "@/components/legal/LegalDocument";

export const metadata: Metadata = {
  title: "Acordo de Desenvolvedor | Susanoo",
  description: "Minuta do acordo para desenvolvedores que solicitam publicação no marketplace Susanoo.",
};

export default function DeveloperAgreementPage() {
  return (
    <LegalDocument title="Acordo de Desenvolvedor do Marketplace" summary="Regras para solicitar autorização e publicar produtos no marketplace Susanoo." updated="30 de dezembro de 2026" path="/acordo-desenvolvedor">
      <LegalSection title="1. Partes e alcance">
        <p>Este acordo é celebrado entre o desenvolvedor identificado na conta e <LegalOperator />. Ele se aplica à solicitação de autorização, ao envio de produtos e à manutenção de anúncios no marketplace. O operador deve preencher seus dados jurídicos e obter revisão profissional antes de usar este texto como contrato definitivo.</p>
      </LegalSection>
      <LegalSection title="2. Autorização e avaliação">
        <p>Solicitar acesso não garante autorização. A equipe pode avaliar o perfil e cada produto separadamente. A autorização para enviar produtos não significa aprovação automática: cada anúncio precisa cumprir os requisitos e passar pela revisão aplicável.</p>
      </LegalSection>
      <LegalSection title="3. Responsabilidades do desenvolvedor">
        <ul className="list-disc space-y-2 pl-6">
          <li>Fornecer informações corretas sobre autoria, funcionamento, preço, demonstração, limitações e suporte do produto.</li>
          <li>Ter os direitos e licenças necessários sobre código, imagens, marcas, fontes, dados e demais materiais enviados.</li>
          <li>Não enviar malware, credenciais, dados pessoais sem base e autorização, conteúdo ilícito ou material que viole direitos de terceiros.</li>
          <li>Manter seguros os acessos e segredos usados na publicação e comunicar incidentes que possam afetar clientes ou a plataforma.</li>
          <li>Cumprir o escopo, a licença, as condições de entrega e as obrigações informadas ao comprador.</li>
        </ul>
      </LegalSection>
      <LegalSection title="4. Preço, pagamento e comissão">
        <p>O desenvolvedor define o preço de cada produto, a partir de R$ 49,99. Sobre o preço pago pelo cliente, a Susanoo retém uma comissão de <strong>12%</strong>, e o desenvolvedor recebe 88%. Para desenvolvedores com o selo Verificado na data da venda, a comissão é de <strong>8%</strong>, e o desenvolvedor recebe 92%.</p>
        <p>Uma mudança nesses percentuais será comunicada antes de valer e não altera vendas já realizadas. Prazos de liberação do repasse, tributos, cancelamentos e reembolsos devem ser apresentados de forma clara antes de cada oferta ou transação.</p>
      </LegalSection>
      <LegalSection title="5. Revisão, remoções e possibilidade de resposta">
        <p>A Susanoo pode retirar um anúncio do marketplace por motivo informado ao desenvolvedor, como violação deste acordo, risco de segurança, informação enganosa ou reclamação fundamentada. A retirada de um anúncio significa que ele deixa de ser exibido para novas compras; não apaga automaticamente a conta do desenvolvedor nem o trabalho ou projeto de um cliente.</p>
        <p>Na segunda remoção administrativa confirmada de um projeto distinto do mesmo desenvolvedor, a autorização para novas publicações será suspensa e o caso encaminhado para revisão humana de um administrador. O desenvolvedor poderá apresentar esclarecimentos e evidências pelo canal oficial. Após a análise, o administrador poderá restabelecer a autorização ou manter a suspensão, registrando a decisão e seu motivo.</p>
        <p>Descumprimentos graves ou persistentes podem resultar em outras medidas, inclusive encerramento da conta, depois de análise humana e comunicação do fundamento, salvo quando uma ação imediata for necessária para proteger pessoas, dados ou sistemas ou atender à lei. A conta e projetos de clientes não serão apagados automaticamente apenas por atingir duas remoções.</p>
      </LegalSection>
      <LegalSection title="6. Direitos sobre o material">
        <p>O desenvolvedor mantém os direitos que já possui sobre seu material e concede à Susanoo apenas a licença necessária para revisar, armazenar, divulgar e disponibilizar o produto nos canais da plataforma, conforme a oferta. O desenvolvedor é responsável por informar claramente a licença concedida ao comprador e por não prometer direitos que não pode transferir.</p>
      </LegalSection>
      <LegalSection title="7. Contestação e contato">
        <p>Para contestar uma remoção, suspensão ou outra medida, envie o motivo e os elementos relevantes a <LegalPending /> ou use o canal indicado no painel. O operador deve definir prazos de resposta e processo de recurso antes da publicação final.</p>
      </LegalSection>
      <LegalSection title="8. Registro do aceite">
        <p>Ao marcar a caixa de aceite e enviar a solicitação, o desenvolvedor confirma que leu e concorda com esta versão do acordo. A plataforma registra a versão do documento e o horário do aceite junto à solicitação. Um novo texto poderá exigir novo aceite antes de novas publicações.</p>
      </LegalSection>
    </LegalDocument>
  );
}

