import { attachmentErrorResponse, assertMessageAccess, authenticateAttachmentRequest, CHAT_ATTACHMENT_BUCKET, validateImageMagic } from "@/lib/chat/attachments-server";

export const runtime = "nodejs";

async function cleanupObject(service: Awaited<ReturnType<typeof authenticateAttachmentRequest>>["service"], path: string, userId: string, reason: string) {
  const { error } = await service.storage.from(CHAT_ATTACHMENT_BUCKET).remove([path]);
  if (error) {
    console.error("Attachment compensation cleanup failed", { userId, path, reason, error: error.message });
    const { error: queueError } = await service.from("p0c83_attachment_orphan_cleanup").upsert({ bucket: CHAT_ATTACHMENT_BUCKET, storage_path: path, reason }, { onConflict: "bucket,storage_path" });
    if (queueError) console.error("Attachment orphan could not be queued", { path, error: queueError.message });
  }
}

export async function POST(request: Request) {
  try {
    const { user, service } = await authenticateAttachmentRequest(request);
    const body = await request.json();
    if (typeof body?.idempotency_key !== "string") return Response.json({ error: "Identificador de envio inválido." }, { status: 400 });
    const { data: reservation, error: reservationError } = await service.from("p0c83_attachment_upload_reservations")
      .select("*").eq("user_id", user.id).eq("idempotency_key", body.idempotency_key).maybeSingle();
    if (reservationError) throw new Error(`Could not load upload reservation: ${reservationError.message}`);
    if (!reservation) return Response.json({ error: "Envio não encontrado ou expirado." }, { status: 404 });
    await assertMessageAccess(service, user, reservation.message_id);
    if (reservation.status === "finalized") {
      const { data: prior, error: priorError } = await service.from("message_attachments").select("id,message_id,mime_type,size_bytes,original_name,created_at").eq("bucket", CHAT_ATTACHMENT_BUCKET).eq("storage_path", reservation.storage_path).maybeSingle();
      if (priorError) throw new Error(`Could not verify finalized attachment: ${priorError.message}`);
      if (prior) return Response.json({ attachment: prior });
      throw new Error("Finalized reservation has no metadata row");
    }
    if (reservation.status !== "pending" || new Date(reservation.expires_at).getTime() < Date.now()) {
      await cleanupObject(service, reservation.storage_path, user.id, "expired reservation");
      return Response.json({ error: "Envio expirado. Selecione o arquivo e tente novamente." }, { status: 410 });
    }
    const { data: alreadyInserted, error: existingError } = await service.from("message_attachments")
      .select("id,message_id,mime_type,size_bytes,original_name,created_at")
      .eq("bucket", CHAT_ATTACHMENT_BUCKET).eq("storage_path", reservation.storage_path).maybeSingle();
    if (existingError) throw new Error(`Could not check attachment idempotency: ${existingError.message}`);
    if (alreadyInserted) {
      const { error: markError } = await service.from("p0c83_attachment_upload_reservations").update({ status: "finalized" }).eq("id", reservation.id);
      if (markError) console.error("Could not mark idempotent attachment finalize", { attachmentId: alreadyInserted.id, error: markError.message });
      return Response.json({ attachment: alreadyInserted });
    }
    const { data: blob, error: downloadError } = await service.storage.from(CHAT_ATTACHMENT_BUCKET).download(reservation.storage_path);
    if (downloadError || !blob) return Response.json({ error: "O arquivo enviado não foi encontrado." }, { status: 404 });
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const valid = bytes.byteLength === Number(reservation.size_bytes) && bytes.byteLength <= 5 * 1024 * 1024
      && blob.type === reservation.mime_type && validateImageMagic(bytes.subarray(0, 12), reservation.mime_type);
    if (!valid) {
      await cleanupObject(service, reservation.storage_path, user.id, "file validation failed");
      const { error: statusError } = await service.from("p0c83_attachment_upload_reservations").update({ status: "failed" }).eq("id", reservation.id);
      if (statusError) console.error("Could not mark invalid upload reservation failed", { reservationId: reservation.id, error: statusError.message });
      return Response.json({ error: "O conteúdo do arquivo não passou na validação." }, { status: 415 });
    }
    const { data: attachment, error: insertError } = await service.from("message_attachments").insert({
      message_id: reservation.message_id, uploader_id: user.id, bucket: CHAT_ATTACHMENT_BUCKET,
      storage_path: reservation.storage_path, mime_type: reservation.mime_type,
      size_bytes: reservation.size_bytes, original_name: reservation.original_name,
    }).select("id,message_id,mime_type,size_bytes,original_name,created_at").single();
    if (insertError) {
      await cleanupObject(service, reservation.storage_path, user.id, "metadata insert failed");
      const { error: statusError } = await service.from("p0c83_attachment_upload_reservations").update({ status: "failed" }).eq("id", reservation.id);
      if (statusError) console.error("Could not mark failed metadata reservation", { reservationId: reservation.id, error: statusError.message });
      if (insertError.message.includes("maximum four attachments")) return Response.json({ error: "A mensagem já atingiu o limite de quatro imagens." }, { status: 409 });
      throw new Error(`Attachment metadata insert failed: ${insertError.message}`);
    }
    const { error: updateError } = await service.from("p0c83_attachment_upload_reservations").update({ status: "finalized" }).eq("id", reservation.id);
    if (updateError) console.error("Attachment reservation finalize marker failed", { attachmentId: attachment.id, error: updateError.message });
    return Response.json({ attachment });
  } catch (error) {
    return attachmentErrorResponse(error);
  }
}
