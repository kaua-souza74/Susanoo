"use client";

import { ProgressiveImage } from "@/components/ui/progressive-image";
import { useState } from "react";
import { supabase } from "@/lib/supabase";
import { getPrivateAttachmentUrls, type SecureAttachment } from "@/lib/chat/attachments-client";

export function PrivateAttachmentImage({ attachment, className, onClick }: { attachment: SecureAttachment; className?: string; onClick?: (url: string) => void }) {
  const [url, setUrl] = useState(attachment.url);
  const [refreshed, setRefreshed] = useState(false);
  const [failed, setFailed] = useState(false);
  const refreshOnce = async () => {
    if (refreshed) { setFailed(true); return; }
    setRefreshed(true);
    const { data: { session }, error } = await supabase.auth.getSession();
    if (error || !session?.access_token) { setFailed(true); return; }
    try {
      const [fresh] = await getPrivateAttachmentUrls(session.access_token, [attachment.id]);
      if (!fresh?.url) { setFailed(true); return; }
      setUrl(fresh.url);
    } catch { setFailed(true); }
  };
  if (failed) return <span role="status" className="text-xs opacity-60">Anexo privado indisponível.</span>;
  return <ProgressiveImage src={url} alt={attachment.original_name || "Anexo"} referrerPolicy="no-referrer" onClick={onClick ? () => onClick(url) : undefined} onError={() => void refreshOnce()} className={className} />;
}
