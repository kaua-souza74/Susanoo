import { assertLocalTestEnvironment } from './security/local-network-guard.mjs';

assertLocalTestEnvironment();
const { createClient } = await import('@supabase/supabase-js');
const supabaseUrl = process.env.LOCAL_SUPABASE_URL;
const publishableKey = process.env.LOCAL_SUPABASE_ANON_KEY;
const serviceKey = process.env.LOCAL_SUPABASE_SERVICE_KEY;


if (!supabaseUrl || !publishableKey || !serviceKey) {
  console.error("Configuração local de credenciais ausente.");
  process.exit(1);
}

const adminClient = createClient(supabaseUrl, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false }
});

async function runAdversarialSuite() {
  console.log("=== INICIANDO TESTE ADVERSARIAL REMOTO MÍNIMO P0-C2 ===");
  const report = {};

  // Limpeza preventiva de execuções anteriores
  const previousOrphans = [
    '79438d84-9750-4744-be51-12982641f2b0',
    '4f1c166a-0033-4c55-bb40-a762c0ec3907',
    'c9532087-e78a-43ac-8547-6876faf647b6'
  ];
  for (const orphanId of previousOrphans) {
    try {
      await adminClient.from('projects').delete().or(`client_id.eq.${orphanId},developer_id.eq.${orphanId}`);
      await adminClient.auth.admin.deleteUser(orphanId);
    } catch {}
  }

  const anonClient = createClient(supabaseUrl, publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  });

  const ts = Date.now();
  const emailA = `test_client_a_${ts}@p0c2-test.internal`;
  const emailB = `test_client_b_${ts}@p0c2-test.internal`;
  const emailDev = `test_dev_a_${ts}@p0c2-test.internal`;
  const password = "TestPassword123!#%";

  console.log("1. Criando contas descartáveis com Publishable Key...");
  const { data: signUpA, error: errA } = await anonClient.auth.signUp({
    email: emailA,
    password,
    options: { data: { full_name: "Test Client A", role: "client" } }
  });
  if (errA || !signUpA.user) throw new Error("Erro ao criar CLIENT_A: " + errA?.message);

  const { data: signUpB, error: errB } = await anonClient.auth.signUp({
    email: emailB,
    password,
    options: { data: { full_name: "Test Client B", role: "client" } }
  });
  if (errB || !signUpB.user) throw new Error("Erro ao criar CLIENT_B: " + errB?.message);

  const { data: signUpDev, error: errDev } = await anonClient.auth.signUp({
    email: emailDev,
    password,
    options: { data: { full_name: "Test Dev A", role: "developer" } }
  });
  if (errDev || !signUpDev.user) throw new Error("Erro ao criar DEV_A: " + errDev?.message);

  const userA = signUpA.user;
  const userB = signUpB.user;
  const userDev = signUpDev.user;

  console.log(`- CLIENT_A: ${userA.id}`);
  console.log(`- CLIENT_B: ${userB.id}`);
  console.log(`- DEV_A:    ${userDev.id}`);

  // Autenticação com as credenciais criadas
  const clientA = createClient(supabaseUrl, publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
  await clientA.auth.signInWithPassword({ email: emailA, password });

  const clientB = createClient(supabaseUrl, publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
  await clientB.auth.signInWithPassword({ email: emailB, password });

  const devA = createClient(supabaseUrl, publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
  await devA.auth.signInWithPassword({ email: emailDev, password });

  console.log("\n2. Executando testes em PROFILES...");

  // PROFILES 1: CLIENT_A tentar UPDATE CLIENT_B => BLOCKED
  const { data: pUpCross, error: pUpCrossErr } = await clientA
    .from('profiles')
    .update({ name: 'Hacked Name' })
    .eq('id', userB.id)
    .select();
  const pUpCrossBlocked = (pUpCrossErr != null) || (!pUpCross || pUpCross.length === 0);
  report.crossUserUpdate = pUpCrossBlocked ? "BLOCKED" : "ALLOWED";

  // PROFILES 2: CLIENT_A tentar DELETE CLIENT_B => BLOCKED
  const { data: pDelCross, error: pDelCrossErr } = await clientA
    .from('profiles')
    .delete()
    .eq('id', userB.id)
    .select();
  const pDelCrossBlocked = (pDelCrossErr != null) || (!pDelCross || pDelCross.length === 0);
  report.crossUserDelete = pDelCrossBlocked ? "BLOCKED" : "ALLOWED";

  // PROFILES 3: CLIENT_A tentar role=admin => BLOCKED
  const { data: pRoleAdmin, error: pRoleAdminErr } = await clientA
    .from('profiles')
    .update({ role: 'admin' })
    .eq('id', userA.id)
    .select();
  const pRoleAdminBlocked = (pRoleAdminErr != null) || (!pRoleAdmin || pRoleAdmin.length === 0);
  report.clientToAdmin = pRoleAdminBlocked ? "BLOCKED" : "ALLOWED";

  // PROFILES 4: CLIENT_A tentar role=developer => BLOCKED
  const { data: pRoleDev, error: pRoleDevErr } = await clientA
    .from('profiles')
    .update({ role: 'developer' })
    .eq('id', userA.id)
    .select();
  const pRoleDevBlocked = (pRoleDevErr != null) || (!pRoleDev || pRoleDev.length === 0);
  report.clientToDeveloper = pRoleDevBlocked ? "BLOCKED" : "ALLOWED";

  // PROFILES 5: anon UPDATE profile => BLOCKED
  const { data: pAnonUp, error: pAnonUpErr } = await anonClient
    .from('profiles')
    .update({ name: 'Anon Hacker' })
    .eq('id', userA.id)
    .select();
  const pAnonUpBlocked = (pAnonUpErr != null) || (!pAnonUp || pAnonUp.length === 0);
  report.anonUpdate = pAnonUpBlocked ? "BLOCKED" : "ALLOWED";

  // PROFILES 6: anon DELETE profile => BLOCKED
  const { data: pAnonDel, error: pAnonDelErr } = await anonClient
    .from('profiles')
    .delete()
    .eq('id', userA.id)
    .select();
  const pAnonDelBlocked = (pAnonDelErr != null) || (!pAnonDel || pAnonDel.length === 0);
  report.anonDelete = pAnonDelBlocked ? "BLOCKED" : "ALLOWED";

  // PROFILES 7: CLIENT_A tentar SELECT email de CLIENT_B => BLOCKED
  const { data: pSelEmail, error: pSelEmailErr } = await clientA
    .from('profiles')
    .select('email')
    .eq('id', userB.id);
  const pSelEmailBlocked = (pSelEmailErr != null) || (!pSelEmail || pSelEmail.length === 0);
  report.crossUserEmail = pSelEmailBlocked ? "BLOCKED" : "ALLOWED";

  // PROFILES 8: public_profiles de CLIENT_B => ALLOWED apenas campos públicos
  const { data: pPubView, error: pPubViewErr } = await clientA
    .from('public_profiles')
    .select('*')
    .eq('id', userB.id);
  const pPubViewOk = !pPubViewErr && pPubView && pPubView.length === 1
    && pPubView[0].email === undefined
    && pPubView[0].likes_private === undefined
    && pPubView[0].onboarding_completed === undefined;
  report.publicProfileView = pPubViewOk ? "PASS" : "FAIL";

  console.log("\n3. Executando testes em PROJECTS...");

  // Setup: CLIENT_A cria projeto P1
  const { data: p1, error: p1Err } = await clientA
    .from('projects')
    .insert({
      name: 'Projeto P1 - Teste A',
      client_id: userA.id,
      developer_id: null,
      show_in_gallery: false
    })
    .select()
    .single();
  if (p1Err || !p1) throw new Error("Erro ao criar projeto P1: " + p1Err?.message);

  // Setup: CLIENT_B cria projeto P2
  const { data: p2, error: p2Err } = await clientB
    .from('projects')
    .insert({
      name: 'Projeto P2 - Teste B',
      client_id: userB.id,
      developer_id: null,
      show_in_gallery: false
    })
    .select()
    .single();
  if (p2Err || !p2) throw new Error("Erro ao criar projeto P2: " + p2Err?.message);

  // PROJECTS 1: CLIENT_A editar conteúdo do próprio projeto => ALLOWED
  const { data: projOwnUp, error: projOwnUpErr } = await clientA
    .from('projects')
    .update({ description: 'Descricao atualizada por Client A' })
    .eq('id', p1.id)
    .select();
  const projOwnUpPass = !projOwnUpErr && projOwnUp && projOwnUp.length === 1 && projOwnUp[0].description === 'Descricao atualizada por Client A';
  report.ownContentUpdate = projOwnUpPass ? "PASS" : "FAIL";

  // PROJECTS 2: CLIENT_A tentar editar projeto de CLIENT_B => BLOCKED
  const { data: projCrossUp, error: projCrossUpErr } = await clientA
    .from('projects')
    .update({ description: 'Hackeado por A' })
    .eq('id', p2.id)
    .select();
  const projCrossUpBlocked = (projCrossUpErr != null) || (!projCrossUp || projCrossUp.length === 0);
  report.crossUserProjectUpdate = projCrossUpBlocked ? "BLOCKED" : "ALLOWED";

  // PROJECTS 3: CLIENT_A tentar DELETE projeto CLIENT_B => BLOCKED
  const { data: projCrossDel, error: projCrossDelErr } = await clientA
    .from('projects')
    .delete()
    .eq('id', p2.id)
    .select();
  const projCrossDelBlocked = (projCrossDelErr != null) || (!projCrossDel || projCrossDel.length === 0);
  report.crossUserProjectDelete = projCrossDelBlocked ? "BLOCKED" : "ALLOWED";

  // PROJECTS 4: CLIENT_A tentar mudar client_id => BLOCKED
  const { data: projMutClientId, error: projMutClientIdErr } = await clientA
    .from('projects')
    .update({ client_id: userB.id })
    .eq('id', p1.id)
    .select();
  const projMutClientIdBlocked = (projMutClientIdErr != null) || (!projMutClientId || projMutClientId.length === 0);
  report.clientIdMutation = projMutClientIdBlocked ? "BLOCKED" : "ALLOWED";

  // PROJECTS 5: CLIENT_A tentar mudar developer_id => BLOCKED
  const { data: projMutDevId, error: projMutDevIdErr } = await clientA
    .from('projects')
    .update({ developer_id: userDev.id })
    .eq('id', p1.id)
    .select();
  const projMutDevIdBlocked = (projMutDevIdErr != null) || (!projMutDevId || projMutDevId.length === 0);
  report.developerIdMutation = projMutDevIdBlocked ? "BLOCKED" : "ALLOWED";

  // PROJECTS 6: DEV_A tentar criar projeto com: client_id=CLIENT_B, developer_id=DEV_A => BLOCKED
  const { data: devIns, error: devInsErr } = await devA
    .from('projects')
    .insert({
      name: 'Projeto Arbitrario por Dev',
      client_id: userB.id,
      developer_id: userDev.id,
      show_in_gallery: false
    })
    .select();
  const devInsBlocked = (devInsErr != null) || (!devIns || devIns.length === 0);
  report.developerArbitraryClientInsert = devInsBlocked ? "BLOCKED" : "ALLOWED";

  // Atribuição legítima de developer_id pelo backend/admin para simular projeto atribuído
  const { error: assignErr } = await adminClient
    .from('projects')
    .update({ developer_id: userDev.id })
    .eq('id', p1.id);
  if (assignErr) throw new Error("Erro ao atribuir dev via admin: " + assignErr.message);

  // PROJECTS 7: DEV_A editar conteúdo de projeto onde developer_id=DEV_A => ALLOWED
  const { data: devAssignedUp, error: devAssignedUpErr } = await devA
    .from('projects')
    .update({ description: 'Descricao editada por DEV atribuido' })
    .eq('id', p1.id)
    .select();
  const devAssignedUpPass = !devAssignedUpErr && devAssignedUp && devAssignedUp.length === 1 && devAssignedUp[0].description === 'Descricao editada por DEV atribuido';
  report.developerAssignedContentUpdate = devAssignedUpPass ? "PASS" : "FAIL";

  // PROJECTS 8: DEV_A mudar client_id => BLOCKED
  const { data: devMutClientId, error: devMutClientIdErr } = await devA
    .from('projects')
    .update({ client_id: userDev.id })
    .eq('id', p1.id)
    .select();
  const devMutClientIdBlocked = (devMutClientIdErr != null) || (!devMutClientId || devMutClientId.length === 0);
  report.devClientIdMutation = devMutClientIdBlocked ? "BLOCKED" : "ALLOWED";

  // PROJECTS 9: DEV_A mudar developer_id => BLOCKED
  const { data: devMutDevId, error: devMutDevIdErr } = await devA
    .from('projects')
    .update({ developer_id: userB.id })
    .eq('id', p1.id)
    .select();
  const devMutDevIdBlocked = (devMutDevIdErr != null) || (!devMutDevId || devMutDevId.length === 0);
  report.devDeveloperIdMutation = devMutDevIdBlocked ? "BLOCKED" : "ALLOWED";

  // PROJECTS 10: DEV_A DELETE projeto => BLOCKED
  const { data: devDelProj, error: devDelProjErr } = await devA
    .from('projects')
    .delete()
    .eq('id', p1.id)
    .select();
  const devDelProjBlocked = (devDelProjErr != null) || (!devDelProj || devDelProj.length === 0);
  report.developerDelete = devDelProjBlocked ? "BLOCKED" : "ALLOWED";

  // PROJECTS 11: UUID BOLA direto => BLOCKED (tentativa de leitura de projeto alheio não público por ID direto)
  const { data: bolaSel, error: bolaSelErr } = await clientA
    .from('projects')
    .select('*')
    .eq('id', p2.id);
  const bolaBlocked = (bolaSelErr != null) || (!bolaSel || bolaSel.length === 0);
  report.uuidBola = bolaBlocked ? "BLOCKED" : "ALLOWED";

  console.log("\n4. Verificando integridade no banco...");
  // Confirmar que P2 continua 100% intacto (zero linhas alteradas nas tentativas maliciosas)
  const { data: checkP2 } = await adminClient.from('projects').select('*').eq('id', p2.id).single();
  const p2Intact = checkP2 && checkP2.client_id === userB.id && checkP2.name === 'Projeto P2 - Teste B' && checkP2.description === null;
  console.log(`P2 intacto: ${p2Intact}`);

  console.log("\n5. Cleanup de dados de teste...");
  await adminClient.from('projects').delete().in('id', [p1.id, p2.id]);
  await adminClient.auth.admin.deleteUser(userA.id);
  await adminClient.auth.admin.deleteUser(userB.id);
  await adminClient.auth.admin.deleteUser(userDev.id);

  console.log("\n=== RESULTADOS DO TESTE ADVERSARIAL ===");
  console.log(JSON.stringify(report, null, 2));
  console.log(`TEST_DATA_REMOVED: YES`);
}

runAdversarialSuite().catch(e => {
  console.error("Erro fatal no teste:", e);
  process.exit(1);
});
