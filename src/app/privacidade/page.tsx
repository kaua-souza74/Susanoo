import type { Metadata } from "next";
import { LegalContact, LegalDocument, LegalOperator, LegalSection } from "@/components/legal/LegalDocument";
import { LEGAL_UPDATED_LABEL } from "@/lib/legal-version";

export const metadata: Metadata = {
  title: "Política de Privacidade | Susanoo",
  description: "Quais dados a Susanoo usa, quem pode ler suas conversas e como pedir a exclusão dos seus dados.",
};

export default function PrivacyPolicyPage() {
  return (
    <LegalDocument title="Política de Privacidade" summary="Quais dados usamos, para quê, quem pode ver suas conversas e como você controla tudo isso." updated={LEGAL_UPDATED_LABEL} path="/privacidade">
      <LegalSection title="1. Quem cuida dos seus dados">
        <p>O controlador dos dados é <LegalOperator />, responsável pela Susanoo. <LegalContact /></p>
      </LegalSection>
      <LegalSection title="2. Dados que usamos">
        <ul className="list-disc space-y-2 pl-6">
          <li><strong>Cadastro e perfil:</strong> nome, e-mail, foto, função escolhida e, se você entrar com Google ou GitHub, os dados básicos da conta.</li>
          <li><strong>Projetos:</strong> pedidos, marcações no site, tarefas, arquivos e mensagens.</li>
          <li><strong>Compras:</strong> itens, valores, situação do pagamento, pedidos de reembolso e plano mensal. Os dados completos do cartão ficam com o Mercado Pago.</li>
          <li><strong>Vendas:</strong> chave Pix e dados de recebimento de quem vende.</li>
          <li><strong>Dados técnicos:</strong> sessão, horário de acesso e registros de erro. O navegador guarda sua sessão, carrinho e preferências.</li>
        </ul>
      </LegalSection>
      <LegalSection title="3. Para que usamos e com qual base legal">
        <ul className="list-disc space-y-2 pl-6">
          <li><strong>Executar o contrato:</strong> criar a conta, entregar o projeto, receber pagamentos, fazer repasses e dar suporte.</li>
          <li><strong>Cumprir a lei:</strong> guardar registros de compra e responder a autoridades.</li>
          <li><strong>Legítimo interesse:</strong> evitar fraude, proteger a plataforma e corrigir erros, sem ultrapassar o que você pode esperar de nós.</li>
          <li><strong>Exercício de direitos:</strong> guardar provas de acordos e pagamentos em caso de disputa.</li>
          <li><strong>Consentimento:</strong> quando pedirmos sua autorização para algo opcional. Você pode voltar atrás quando quiser.</li>
        </ul>
        <p>Não vendemos seus dados.</p>
      </LegalSection>
      <LegalSection title="4. Quem pode ler suas conversas">
        <p>A conversa entre cliente e desenvolvedor é vista só por eles. <strong>A equipe Susanoo só abre essa conversa no painel se um dos dois tocar em “Chamar a Susanoo”.</strong></p>
        <ul className="list-disc space-y-2 pl-6">
          <li>Enquanto o chamado está aberto, a equipe vê todas as mensagens e arquivos daquela conversa. A tela mostra isso aos dois.</li>
          <li>O acesso termina quando o chamado é encerrado ou depois de 30 dias.</li>
          <li>Conversas de suporte e de projetos feitos pela própria Susanoo são sempre lidas pela equipe, que é parte delas.</li>
          <li>Fora disso, uma pessoa responsável pelos sistemas só acessa conteúdo quando for indispensável para corrigir uma falha, investigar um incidente de segurança ou cumprir uma ordem legal.</li>
        </ul>
      </LegalSection>
      <LegalSection title="5. Com quem compartilhamos">
        <p>Cliente e desenvolvedor do mesmo projeto veem os dados necessários para trabalhar juntos. Perfis, avaliações e anúncios públicos podem ser vistos por qualquer pessoa.</p>
        <p>Também usamos fornecedores: Supabase (conta, banco de dados e arquivos), Vercel (hospedagem), Cloudflare (rede, proteção contra robôs e resumos por inteligência artificial), Mercado Pago (pagamentos), Sentry (erros técnicos, sem gravação de tela e com dados de conta removidos antes do envio), Google ou GitHub (se você entrar por eles) e o serviço de envio de e-mails da conta.</p>
        <p>Alguns desses fornecedores guardam ou processam dados fora do Brasil. Usamos as condições de proteção de dados que eles oferecem e enviamos só o necessário.</p>
      </LegalSection>
      <LegalSection title="6. Inteligência artificial">
        <p>Podemos criar um resumo do projeto com a descrição, as marcações e as mensagens ligadas a ele, para ajudar o desenvolvedor responsável. Antes do envio, um filtro tenta remover e-mails, telefones, documentos e senhas, mas pode deixar passar algum caso. Por isso, não escreva senhas no chat.</p>
        <p>O resumo é um apoio e não toma decisões sobre você. A equipe só abre o resumo de uma conversa particular nas mesmas condições da seção 4.</p>
      </LegalSection>
      <LegalSection title="7. Por quanto tempo guardamos">
        <ul className="list-disc space-y-2 pl-6">
          <li><strong>Conta e perfil:</strong> enquanto a conta existir. Ao pedir a exclusão, ela é desativada na hora e apagada depois de 30 dias.</li>
          <li><strong>Compras, pagamentos, reembolsos e aceite dos termos:</strong> por pelo menos 5 anos, para cumprir a lei e resolver disputas. Depois da exclusão da conta, o registro financeiro fica sem o seu nome.</li>
          <li><strong>Mensagens e arquivos:</strong> enquanto a conta existir e, quando fizerem parte de uma compra, pelo tempo necessário para resolver uma disputa.</li>
          <li><strong>Registros técnicos:</strong> pelo tempo necessário à segurança e pelo prazo que a lei exigir.</li>
        </ul>
      </LegalSection>
      <LegalSection title="8. Segurança">
        <p>Usamos conexão segura, permissões por pessoa no banco de dados, arquivos privados e verificação em duas etapas para administradores. Nenhum serviço na internet é totalmente livre de risco. Se um incidente puder causar dano relevante a você, avisaremos você e a autoridade responsável.</p>
      </LegalSection>
      <LegalSection title="9. Seus direitos">
        <p>Pela LGPD, você pode confirmar se usamos seus dados, acessar, corrigir, pedir cópia, saber com quem compartilhamos, pedir bloqueio ou exclusão, se opor a um uso e retirar o consentimento.</p>
        <p>Você exclui a conta em Configurações. Para os outros pedidos, fale com a equipe pelo chat de suporte. Podemos confirmar sua identidade antes de responder. Na cópia dos dados, mensagens de conversas particulares são apenas contadas, porque você pode ver todas no próprio chat.</p>
      </LegalSection>
      <LegalSection title="10. Menores de idade">
        <p>A Susanoo é para pessoas com 16 anos ou mais. Entre 16 e 17 anos, comprar, vender ou contratar depende da autorização de um responsável legal. Se soubermos que alguém com menos de 16 anos criou uma conta, ela será encerrada, e os dados que não precisarem ser guardados por lei serão apagados.</p>
      </LegalSection>
      <LegalSection title="11. Mudanças e reclamações">
        <p>Se esta política mudar, publicamos a nova versão aqui com a data. Você também pode reclamar à Autoridade Nacional de Proteção de Dados (ANPD).</p>
      </LegalSection>
    </LegalDocument>
  );
}
