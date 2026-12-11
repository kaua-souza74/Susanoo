import type { Metadata } from "next";
import Link from "next/link";
import { LegalDocument, LegalSection } from "@/components/legal/LegalDocument";

export const metadata: Metadata = {
  title: "Termos de Serviço | Susanoo",
  description: "Minuta dos Termos de Serviço da plataforma Susanoo.",
};

export default function TermsPage() {
  return (
    <LegalDocument title="Termos de Serviço" summary="Regras gerais para usar a plataforma Susanoo, contratar serviços e acessar o marketplace. Versão de trabalho: 9 de dezembro de 2026.">
      <LegalSection title="1. Responsável e aceitação">
        <p>Estes termos regulam o uso da Susanoo, operada por <strong>[PREENCHER: nome civil ou razão social e CPF/CNPJ]</strong>, com endereço em <strong>[PREENCHER]</strong> e contato em <strong>[PREENCHER e-mail de suporte]</strong>. Ao criar conta ou usar uma funcionalidade, a pessoa confirma que leu os termos aplicáveis. O responsável deve confirmar a identidade jurídica e a forma de aceite antes da publicação definitiva.</p>
      </LegalSection>
      <LegalSection title="2. O que a plataforma oferece">
        <p>A Susanoo oferece ferramentas para solicitar e acompanhar projetos digitais, comunicar-se com a equipe responsável e consultar ou adquirir produtos apresentados no marketplace. Recursos, prazos, preço, escopo, entregáveis e condições de cada contratação devem ser informados na proposta, na página do produto ou no checkout antes da confirmação.</p>
      </LegalSection>
      <LegalSection title="3. Conta e uso responsável">
        <p>Forneça informações corretas, mantenha seus meios de acesso em segurança e avise a equipe se suspeitar de acesso indevido. Não use a plataforma para fraude, violação de direitos, distribuição de conteúdo ilícito, tentativa de invadir sistemas, envio de código malicioso ou assédio. O responsável ainda deve definir e publicar uma regra de idade mínima adequada à operação.</p>
      </LegalSection>
      <LegalSection title="4. Projetos, marketplace e pagamentos">
        <p>O escopo, o preço, a forma de pagamento, o prazo estimado, a licença ou propriedade do material e as condições de cancelamento devem constar da oferta aceita pelo cliente. Pagamentos podem ser processados por fornecedor externo, como Mercado Pago. A Susanoo não deve solicitar dados completos de cartão por chat.</p>
        <p>Direitos de arrependimento, garantias, reembolsos e demais direitos obrigatórios previstos na legislação de consumo continuam aplicáveis quando cabíveis. Nenhuma cláusula desta minuta pretende limitar direitos que não possam ser renunciados.</p>
      </LegalSection>
      <LegalSection title="5. Conteúdo enviado e direitos autorais">
        <p>Quem envia conteúdo declara possuir autorização para usá-lo e concede à Susanoo a permissão limitada necessária para armazenar, revisar, exibir ou entregar esse conteúdo conforme a funcionalidade escolhida. A pessoa continua responsável por respeitar direitos autorais, marcas, privacidade e licenças de terceiros.</p>
        <p>A licença de cada item do marketplace e os direitos sobre materiais produzidos em um projeto devem ser descritos na respectiva oferta ou contrato; estes termos gerais não substituem essa descrição.</p>
      </LegalSection>
      <LegalSection title="6. Moderação, suspensão e revisão">
        <p>A Susanoo pode revisar anúncios e remover temporariamente um produto do marketplace quando houver violação de regras, risco a usuários, reclamação fundamentada ou necessidade legal. Sempre que possível, informará o motivo ao desenvolvedor e permitirá que apresente esclarecimentos ou peça revisão humana.</p>
        <p>Na segunda remoção administrativa confirmada de um projeto distinto do mesmo desenvolvedor, a publicação de novos produtos será suspensa e o caso encaminhado para revisão de um administrador. Essa contagem não apaga automaticamente a conta nem projetos de clientes. Após análise, a Susanoo poderá restabelecer a autorização, manter a suspensão ou adotar outra medida proporcional, com justificativa.</p>
        <p>Violações graves ou repetidas podem levar à restrição ou ao encerramento da conta após análise humana e comunicação do motivo, ressalvadas medidas urgentes para proteger pessoas, sistemas ou cumprir a lei. Registros de pedidos e pagamentos poderão ser conservados quando necessário por obrigação legal, segurança ou resolução de disputas.</p>
      </LegalSection>
      <LegalSection title="7. Disponibilidade e suporte">
        <p>Trabalhamos para manter a plataforma disponível, mas manutenção, falhas de fornecedores e eventos fora do controle do operador podem causar interrupções. O canal oficial de suporte é <strong>[PREENCHER e-mail de suporte]</strong>. Condições de suporte específicas podem ser descritas na proposta ou no pedido.</p>
      </LegalSection>
      <LegalSection title="8. Privacidade, alterações e lei aplicável">
        <p>O tratamento de dados pessoais é explicado na <Link className="font-bold text-accent underline" href="/privacidade">Política de Privacidade</Link>. Alterações destes termos serão publicadas nesta página e terão uma data de revisão. Questões de foro e lei aplicável devem ser conferidas por profissional jurídico considerando a natureza da operação e os direitos obrigatórios do consumidor.</p>
      </LegalSection>
    </LegalDocument>
  );
}

