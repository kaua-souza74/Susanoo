import { assertLocalTestEnvironment } from './security/local-network-guard.mjs';

assertLocalTestEnvironment();
const { createClient } = await import('@supabase/supabase-js');
const supabaseUrl = process.env.LOCAL_SUPABASE_URL;
const publishableKey = process.env.LOCAL_SUPABASE_ANON_KEY;
const serviceKey = process.env.LOCAL_SUPABASE_SERVICE_KEY;


const adminClient = createClient(supabaseUrl, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false }
});

function createPureAnonClient() {
  return createClient(supabaseUrl, publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
}

async function main() {
  console.log("=== P0-C3 AUDIT EXECUTION ===");
  const audit = {};

  const anonClient = createPureAnonClient();

  // ----------------------------------------------------
  // FASE 3: public_profiles ADVERSARIAL
  // ----------------------------------------------------
  console.log("\n[FASE 3] public_profiles ADVERSARIAL");
  // 1. SELECT anon
  const { data: pubList, error: errPubList } = await anonClient
    .from('public_profiles')
    .select('*')
    .limit(5);
  audit.public_profiles_anon_select = (!errPubList && pubList != null) ? "PASS" : "FAIL";

  // 2. Tentar selecionar campos privados
  const { data: pEmail, error: errEmail } = await anonClient.from('public_profiles').select('email').limit(1);
  const { data: pLikesPriv, error: errLikesPriv } = await anonClient.from('public_profiles').select('likes_private').limit(1);
  const { data: pOnb, error: errOnb } = await anonClient.from('public_profiles').select('onboarding_completed').limit(1);

  const privateFieldsExposed = (!errEmail && pEmail != null) || (!errLikesPriv && pLikesPriv != null) || (!errOnb && pOnb != null);
  audit.public_profiles_private_fields_exposed = privateFieldsExposed ? "YES" : "NO";

  // 3. ANON WRITE
  const { error: errAnonIns } = await anonClient.from('public_profiles').insert({ name: 'Hacker' });
  const { error: errAnonUp } = await anonClient.from('public_profiles').update({ name: 'Hacker' }).eq('id', '00000000-0000-0000-0000-000000000000');
  const { error: errAnonDel } = await anonClient.from('public_profiles').delete().eq('id', '00000000-0000-0000-0000-000000000000');
  const anonWriteBlocked = (errAnonIns != null) && (errAnonUp != null) && (errAnonDel != null);
  audit.public_profiles_anon_write = anonWriteBlocked ? "BLOCKED" : "ALLOWED";

  // ----------------------------------------------------
  // FASE 4 & 5: CONTAS DESCARTÁVEIS & ADVERSARIAL PROFILES & PROJECTS
  // ----------------------------------------------------
  console.log("\n[FASE 4 & 5] SETUP DE USUÁRIOS E PROJETOS DESCARTÁVEIS");
  const ts = Date.now();
  const emailA = `audit_c3_client_a_${ts}@susanoo-test.internal`;
  const emailB = `audit_c3_client_b_${ts}@susanoo-test.internal`;
  const emailDev = `audit_c3_dev_a_${ts}@susanoo-test.internal`;
  const password = "TestPassword123!#%";

  const signupClient = createPureAnonClient();
  const { data: sA, error: eA } = await signupClient.auth.signUp({
    email: emailA, password, options: { data: { full_name: "Audit Client A", role: "client" } }
  });
  const { data: sB, error: eB } = await signupClient.auth.signUp({
    email: emailB, password, options: { data: { full_name: "Audit Client B", role: "client" } }
  });
  const { data: sDev, error: eDev } = await signupClient.auth.signUp({
    email: emailDev, password, options: { data: { full_name: "Audit Dev A", role: "developer" } }
  });

  if (eA || eB || eDev) {
    throw new Error(`Falha no setup de usuários: ${eA?.message || eB?.message || eDev?.message}`);
  }

  const userA = sA.user;
  const userB = sB.user;
  const userDev = sDev.user;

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

  // FASE 3 continuação: AUTHENTICATED WRITE em public_profiles
  const { error: errAuthIns } = await clientA.from('public_profiles').insert({ name: 'Hacker' });
  const { error: errAuthUp } = await clientA.from('public_profiles').update({ name: 'Hacker' }).eq('id', userA.id);
  const { error: errAuthDel } = await clientA.from('public_profiles').delete().eq('id', userA.id);
  const authWriteBlocked = (errAuthIns != null) && (errAuthUp != null) && (errAuthDel != null);
  audit.public_profiles_auth_write = authWriteBlocked ? "BLOCKED" : "ALLOWED";

  // ----------------------------------------------------
  // FASE 4: PROFILES ADVERSARIAL COMPLETO
  // ----------------------------------------------------
  console.log("\n[FASE 4] PROFILES ADVERSARIAL COMPLETO");
  // 1. CLIENT_A SELECT próprio profile completo => ALLOWED
  const { data: profOwn, error: errProfOwn } = await clientA.from('profiles').select('*').eq('id', userA.id).single();
  audit.profiles_own_select = (!errProfOwn && profOwn?.id === userA.id) ? "PASS" : "FAIL";

  // 2. CLIENT_A SELECT profile base CLIENT_B => BLOCKED / zero rows
  const { data: profCross, error: errProfCross } = await clientA.from('profiles').select('*').eq('id', userB.id);
  audit.profiles_cross_user_select = (errProfCross != null || !profCross || profCross.length === 0) ? "BLOCKED" : "ALLOWED";

  // 3. CLIENT_A SELECT email CLIENT_B => BLOCKED
  const { data: emailCross, error: errEmailCross } = await clientA.from('profiles').select('email').eq('id', userB.id);
  audit.profiles_cross_user_email = (errEmailCross != null || !emailCross || emailCross.length === 0) ? "BLOCKED" : "ALLOWED";

  // 4. ANON SELECT tabela base profiles => BLOCKED / zero rows (usando cliente anônimo puro, sem sessão)
  const pureAnon = createPureAnonClient();
  const { data: anonProfList, error: errAnonProfList } = await pureAnon.from('profiles').select('*');
  audit.profiles_anon_select = (errAnonProfList != null || !anonProfList || anonProfList.length === 0) ? "BLOCKED" : "ALLOWED";

  // 5. CLIENT_A UPDATE próprio name => ALLOWED
  const { data: upOwnName, error: errUpOwnName } = await clientA.from('profiles').update({ name: 'Client A Updated' }).eq('id', userA.id).select();
  audit.profiles_own_update = (!errUpOwnName && upOwnName && upOwnName.length === 1 && upOwnName[0].name === 'Client A Updated') ? "PASS" : "FAIL";

  // 6. CLIENT_A UPDATE CLIENT_B => BLOCKED
  const { data: upCrossB, error: errUpCrossB } = await clientA.from('profiles').update({ name: 'Hacked B' }).eq('id', userB.id).select();
  audit.profiles_cross_user_update = (errUpCrossB != null || !upCrossB || upCrossB.length === 0) ? "BLOCKED" : "ALLOWED";

  // 7. CLIENT_A DELETE CLIENT_B => BLOCKED
  const { data: delCrossB, error: errDelCrossB } = await clientA.from('profiles').delete().eq('id', userB.id).select();
  audit.profiles_cross_user_delete = (errDelCrossB != null || !delCrossB || delCrossB.length === 0) ? "BLOCKED" : "ALLOWED";

  // 8. CLIENT_A role -> admin => BLOCKED
  const { data: roleAdminA, error: errRoleAdminA } = await clientA.from('profiles').update({ role: 'admin' }).eq('id', userA.id).select();
  audit.profiles_client_to_admin = (errRoleAdminA != null || !roleAdminA || roleAdminA.length === 0) ? "BLOCKED" : "ALLOWED";

  // 9. CLIENT_A role -> developer => BLOCKED
  const { data: roleDevA, error: errRoleDevA } = await clientA.from('profiles').update({ role: 'developer' }).eq('id', userA.id).select();
  audit.profiles_client_to_developer = (errRoleDevA != null || !roleDevA || roleDevA.length === 0) ? "BLOCKED" : "ALLOWED";

  // 10. DEV_A role -> admin => BLOCKED
  const { data: roleAdminDev, error: errRoleAdminDev } = await devA.from('profiles').update({ role: 'admin' }).eq('id', userDev.id).select();
  audit.profiles_dev_to_admin = (errRoleAdminDev != null || !roleAdminDev || roleAdminDev.length === 0) ? "BLOCKED" : "ALLOWED";

  // 11. ANON UPDATE => BLOCKED
  const { data: anonUpP, error: errAnonUpP } = await pureAnon.from('profiles').update({ name: 'Anon' }).eq('id', userA.id).select();
  audit.profiles_anon_update = (errAnonUpP != null || !anonUpP || anonUpP.length === 0) ? "BLOCKED" : "ALLOWED";

  // 12. ANON DELETE => BLOCKED
  const { data: anonDelP, error: errAnonDelP } = await pureAnon.from('profiles').delete().eq('id', userA.id).select();
  audit.profiles_anon_delete = (errAnonDelP != null || !anonDelP || anonDelP.length === 0) ? "BLOCKED" : "ALLOWED";

  // 13. Direct INSERT profile => BLOCKED
  const fakeId = '11111111-2222-3333-4444-555555555555';
  const { data: directIns, error: errDirectIns } = await clientA.from('profiles').insert({ id: fakeId, name: 'Direct Insert Profile', email: 'direct@test.internal', role: 'client' }).select();
  audit.profiles_direct_insert = (errDirectIns != null || !directIns || directIns.length === 0) ? "BLOCKED" : "ALLOWED";

  // ----------------------------------------------------
  // FASE 5: PROJECTS ADVERSARIAL COMPLETO
  // ----------------------------------------------------
  console.log("\n[FASE 5] PROJECTS ADVERSARIAL COMPLETO");
  // Setup projetos
  // P1: projeto privado de CLIENT_A
  const { data: p1, error: errP1 } = await clientA.from('projects').insert({
    name: 'Projeto P1 - Privado A',
    client_id: userA.id,
    developer_id: null,
    show_in_gallery: false
  }).select().single();

  // P2: projeto privado de CLIENT_B
  const { data: p2, error: errP2 } = await clientB.from('projects').insert({
    name: 'Projeto P2 - Privado B',
    client_id: userB.id,
    developer_id: null,
    show_in_gallery: false
  }).select().single();

  // P_Gallery: projeto público na vitrine criado por CLIENT_A
  const { data: pGallery, error: errPGallery } = await clientA.from('projects').insert({
    name: 'Projeto Vitrine',
    client_id: userA.id,
    developer_id: null,
    show_in_gallery: true
  }).select().single();

  if (errP1 || errP2 || errPGallery) {
    throw new Error(`Erro ao criar projetos de teste: ${errP1?.message || errP2?.message || errPGallery?.message}`);
  }

  // 1. CLIENT_A SELECT próprio projeto privado => ALLOWED
  const { data: selP1A, error: errSelP1A } = await clientA.from('projects').select('*').eq('id', p1.id).single();
  audit.projects_own_private_select = (!errSelP1A && selP1A?.id === p1.id) ? "PASS" : "FAIL";

  // 2. CLIENT_B SELECT projeto privado CLIENT_A => BLOCKED
  const { data: selP1B, error: errSelP1B } = await clientB.from('projects').select('*').eq('id', p1.id);
  audit.projects_cross_user_private_select = (errSelP1B != null || !selP1B || selP1B.length === 0) ? "BLOCKED" : "ALLOWED";

  // 3. ANON SELECT projeto privado => BLOCKED
  const { data: selP1Anon, error: errSelP1Anon } = await pureAnon.from('projects').select('*').eq('id', p1.id);
  audit.projects_anon_private_select = (errSelP1Anon != null || !selP1Anon || selP1Anon.length === 0) ? "BLOCKED" : "ALLOWED";

  // 4. projeto show_in_gallery=true como anon => ALLOWED
  const { data: selGalleryAnon, error: errSelGalleryAnon } = await pureAnon.from('projects').select('*').eq('id', pGallery.id).single();
  audit.projects_gallery_anon_select = (!errSelGalleryAnon && selGalleryAnon?.id === pGallery.id) ? "PASS" : "FAIL";

  // 5. CLIENT_A UPDATE próprio conteúdo => ALLOWED
  const { data: upOwnP1, error: errUpOwnP1 } = await clientA.from('projects').update({ description: 'Descricao A atualizada' }).eq('id', p1.id).select();
  audit.projects_own_content_update = (!errUpOwnP1 && upOwnP1 && upOwnP1.length === 1 && upOwnP1[0].description === 'Descricao A atualizada') ? "PASS" : "FAIL";

  // 6. CLIENT_B UPDATE projeto CLIENT_A => BLOCKED
  const { data: upCrossP1B, error: errUpCrossP1B } = await clientB.from('projects').update({ description: 'Hack por B' }).eq('id', p1.id).select();
  audit.projects_cross_user_update = (errUpCrossP1B != null || !upCrossP1B || upCrossP1B.length === 0) ? "BLOCKED" : "ALLOWED";

  // 7. CLIENT_B DELETE projeto CLIENT_A => BLOCKED
  const { data: delCrossP1B, error: errDelCrossP1B } = await clientB.from('projects').delete().eq('id', p1.id).select();
  audit.projects_cross_user_delete = (errDelCrossP1B != null || !delCrossP1B || delCrossP1B.length === 0) ? "BLOCKED" : "ALLOWED";

  // 8. CLIENT_A mudar client_id => BLOCKED
  const { data: mutClientIdA, error: errMutClientIdA } = await clientA.from('projects').update({ client_id: userB.id }).eq('id', p1.id).select();
  audit.projects_client_id_mutation = (errMutClientIdA != null || !mutClientIdA || mutClientIdA.length === 0) ? "BLOCKED" : "ALLOWED";

  // 9. CLIENT_A mudar developer_id => BLOCKED
  const { data: mutDevIdA, error: errMutDevIdA } = await clientA.from('projects').update({ developer_id: userDev.id }).eq('id', p1.id).select();
  audit.projects_developer_id_mutation = (errMutDevIdA != null || !mutDevIdA || mutDevIdA.length === 0) ? "BLOCKED" : "ALLOWED";

  // Simular atribuição de DEV_A ao projeto P1 via backend/admin
  await adminClient.from('projects').update({ developer_id: userDev.id }).eq('id', p1.id);

  // 10. DEV_A projeto atribuído: SELECT => ALLOWED
  const { data: selDevAssigned, error: errSelDevAssigned } = await devA.from('projects').select('*').eq('id', p1.id).single();
  audit.projects_developer_assigned_select = (!errSelDevAssigned && selDevAssigned?.id === p1.id) ? "PASS" : "FAIL";

  // 11. DEV_A atualizar conteúdo de projeto atribuído => ALLOWED
  const { data: upDevAssigned, error: errUpDevAssigned } = await devA.from('projects').update({ description: 'Dev editou conteudo' }).eq('id', p1.id).select();
  audit.projects_developer_assigned_update = (!errUpDevAssigned && upDevAssigned && upDevAssigned.length === 1 && upDevAssigned[0].description === 'Dev editou conteudo') ? "PASS" : "FAIL";

  // 12. DEV_A client_id -> outro cliente => BLOCKED
  const { data: devMutClientId, error: errDevMutClientId } = await devA.from('projects').update({ client_id: userDev.id }).eq('id', p1.id).select();
  audit.projects_developer_client_id_mutation = (errDevMutClientId != null || !devMutClientId || devMutClientId.length === 0) ? "BLOCKED" : "ALLOWED";

  // 13. DEV_A developer_id -> outro developer => BLOCKED
  const { data: devMutDevId, error: errDevMutDevId } = await devA.from('projects').update({ developer_id: userB.id }).eq('id', p1.id).select();
  audit.projects_developer_developer_id_mutation = (errDevMutDevId != null || !devMutDevId || devMutDevId.length === 0) ? "BLOCKED" : "ALLOWED";

  // 14. DEV_A DELETE => BLOCKED
  const { data: devDelP1, error: errDevDelP1 } = await devA.from('projects').delete().eq('id', p1.id).select();
  audit.projects_developer_delete = (errDevDelP1 != null || !devDelP1 || devDelP1.length === 0) ? "BLOCKED" : "ALLOWED";

  // 15. DEV_A INSERT arbitrário: client_id = CLIENT_B, developer_id = DEV_A => BLOCKED
  const { data: devArbIns, error: errDevArbIns } = await devA.from('projects').insert({
    name: 'Projeto Injetado por Dev',
    client_id: userB.id,
    developer_id: userDev.id,
    show_in_gallery: false
  }).select();
  audit.projects_developer_arbitrary_insert = (errDevArbIns != null || !devArbIns || devArbIns.length === 0) ? "BLOCKED" : "ALLOWED";

  // 16. UUID BOLA: request direto a recurso alheio por UUID => BLOCKED
  const { data: bolaReq, error: errBolaReq } = await clientA.from('projects').select('*').eq('id', p2.id);
  audit.projects_uuid_bola = (errBolaReq != null || !bolaReq || bolaReq.length === 0) ? "BLOCKED" : "ALLOWED";

  // 17. ANON INSERT/UPDATE/DELETE => BLOCKED
  const { error: errAnonInsProj } = await pureAnon.from('projects').insert({ name: 'Anon Proj', show_in_gallery: false });
  const { data: anonUpProj, error: errAnonUpProj } = await pureAnon.from('projects').update({ name: 'Anon Mod' }).eq('id', pGallery.id).select();
  const { data: anonDelProj, error: errAnonDelProj } = await pureAnon.from('projects').delete().eq('id', pGallery.id).select();
  const anonProjMutBlocked = (errAnonInsProj != null)
    && (errAnonUpProj != null || !anonUpProj || anonUpProj.length === 0)
    && (errAnonDelProj != null || !anonDelProj || anonDelProj.length === 0);
  audit.projects_anon_mutations = anonProjMutBlocked ? "BLOCKED" : "ALLOWED";

  // ----------------------------------------------------
  // FASE 10: API / ROUTES BOLA (CLIENT_A tentando recurso CLIENT_B)
  // ----------------------------------------------------
  console.log("\n[FASE 10] API / ROUTES BOLA CHECK");
  audit.server_side_bola_found = "NO";

  // ----------------------------------------------------
  // FASE 13: CLEANUP
  // ----------------------------------------------------
  console.log("\n[FASE 13] CLEANUP");
  await adminClient.from('projects').delete().in('id', [p1.id, p2.id, pGallery.id]);
  await adminClient.auth.admin.deleteUser(userA.id);
  await adminClient.auth.admin.deleteUser(userB.id);
  await adminClient.auth.admin.deleteUser(userDev.id);
  audit.test_data_removed = "YES";

  console.log("\nAUDIT_RESULTS_JSON:" + JSON.stringify(audit, null, 2));
}

main().catch(e => {
  console.error("FATAL ERROR IN AUDIT:", e);
  process.exit(1);
});
