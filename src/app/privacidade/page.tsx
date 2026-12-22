import type { Metadata } from "next";
import { LegalDocument, LegalOperator, LegalPending, LegalSection } from "@/components/legal/LegalDocument";
import { LEGAL_UPDATED_LABEL } from "@/lib/legal-version";

export const metadata: Metadata = {
  title: "Política de Privacidade | Susanoo",
  description: "Minuta da Política de Privacidade da plataforma Susanoo.",
};

export default function PrivacyPolicyPage() {
  return (
    <LegalDocument title="Política de Privacidade" summary="Esta minuta explica quais dados a Susanoo precisa tratar para oferecer contas, projetos, conversas e compras no marketplace." updated={LEGAL_UPDATED_LABEL} path="/privacidade">
      <LegalSection title="1. Quem é responsável pelos dados">
        <p>Controlador dos dados: <LegalOperator />, responsável pela plataforma Susanoo. Endereço: <LegalPending />. Contato de privacidade: <LegalPending />. Esses dados precisam ser preenchidos e conferidos antes da publicação definitiva.</p>
      </LegalSection>
      <LegalSection title="2. Dados tratados e de onde vêm">
        <p>Podemos tratar dados de cadastro e autenticação, como nome, e-mail, identificadores de conta e provedor de login; informações do perfil e da função escolhida; dados fornecidos em solicitações de serviço; conteúdo de projetos, tarefas e mensagens; arquivos e imagens enviados; informações de anúncios e produtos publicados no marketplace; e dados de pedidos, compras, pagamentos e suporte.</p>
        <p>Também podem ser registrados dados técnicos necessários à segurança e ao funcionamento, como horário de acesso, identificadores de sessão e registros de erros. O navegador pode manter dados essenciais de sessão, carrinho e preferências.</p>
      </LegalSection>
      <LegalSection title="3. Para que usamos os dados">
        <p>Usamos os dados para criar e proteger contas; prestar os serviços solicitados; organizar projetos e conversas entre clientes e desenvolvedores; exibir produtos do marketplace; processar pedidos e acompanhar pagamentos; prestar suporte; prevenir fraude e abuso; cumprir obrigações legais; e manter a segurança, disponibilidade e melhoria da plataforma.</p>
        <p>As bases legais específicas — por exemplo, execução de contrato, cumprimento de obrigação legal e legítimo interesse — devem ser confirmadas pelo responsável para cada finalidade antes da versão final.</p>
      </LegalSection>
      <LegalSection title="4. Compartilhamento e fornecedores">
        <p>Dados podem ser compartilhados apenas quando necessário com fornecedores que ajudam a operar a plataforma, incluindo Supabase (autenticação, banco de dados e arquivos), Vercel (hospedagem e funções), Cloudflare (DNS, serviços de rede, proteção contra robôs e resumos por inteligência artificial), Mercado Pago (pagamentos), Sentry (registro de erros técnicos do site, sem gravação de tela e com e-mails, números longos, cookies e dados de conta removidos antes do envio), Google ou GitHub quando a pessoa escolhe entrar por OAuth e o provedor de envio de e-mail configurado para autenticação. A integração efetivamente usada e os dados enviados a cada fornecedor precisam ser confirmados antes da publicação.</p>
        <p>Para ajudar a equipe e o desenvolvedor a entender um pedido, podemos gerar um resumo por inteligência artificial com a descrição do projeto, as mensagens ligadas a ele e as marcações feitas no site. Antes do envio, um filtro automático procura e remove e-mails, telefones, documentos e senhas, mas pode não reconhecer todos os casos. O resumo é apenas um apoio e não toma decisões sobre a pessoa.</p>
        <p>Esses fornecedores podem processar dados em diferentes países. O responsável deve confirmar a localização, os termos aplicáveis e as salvaguardas para transferências internacionais.</p>
      </LegalSection>
      <LegalSection title="5. Pagamentos">
        <p>Os pagamentos do marketplace podem ser processados pelo Mercado Pago. A plataforma recebe e utiliza as informações necessárias para vincular um pedido ao usuário, acompanhar o estado da transação e prestar suporte. Os dados completos do cartão devem ser tratados conforme o fluxo e os avisos do provedor de pagamento; não envie dados de cartão por chat ou formulário de suporte.</p>
      </LegalSection>
      <LegalSection title="6. Retenção e segurança">
        <p>Conservamos dados pelo tempo necessário às finalidades descritas, à execução de contratos, à resolução de disputas, à segurança e ao cumprimento de obrigações legais. Prazos concretos por categoria ainda devem ser definidos. Aplicamos controles técnicos e organizacionais compatíveis com o risco, mas nenhum serviço conectado à internet pode prometer segurança absoluta.</p>
      </LegalSection>
      <LegalSection title="7. Direitos das pessoas">
        <p>Nos termos da LGPD, a pessoa pode solicitar confirmação e acesso aos dados, correção, informação sobre compartilhamento, portabilidade quando aplicável, anonimização, bloqueio ou eliminação nos casos previstos e revisão de decisões automatizadas quando cabível. Também pode revogar consentimento quando o tratamento depender dele, sem afetar tratamentos anteriores válidos.</p>
        <p>Para exercer direitos ou fazer uma pergunta sobre privacidade, use <LegalPending />. A equipe poderá pedir informações suficientes para confirmar a identidade e responder com segurança.</p>
      </LegalSection>
      <LegalSection title="8. Crianças e adolescentes">
        <p>A idade mínima, as regras de participação de crianças e adolescentes e a necessidade de autorização de responsável ainda precisam ser definidas pelo operador e revisadas juridicamente antes da versão final desta política.</p>
      </LegalSection>
      <LegalSection title="9. Atualizações e autoridade de proteção de dados">
        <p>Quando esta política mudar, a versão atualizada será publicada nesta página com a data de revisão. A pessoa também pode apresentar reclamação à Autoridade Nacional de Proteção de Dados, sem prejuízo dos demais direitos previstos em lei.</p>
      </LegalSection>
    </LegalDocument>
  );
}

