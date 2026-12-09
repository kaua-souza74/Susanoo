"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, Check, KeyRound, Loader2, LogOut, ShieldCheck, UserRound } from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";
import { supabase } from "@/lib/supabase";
import { persistOwnProfile } from "@/lib/profile-persistence.mjs";

const AVATAR_BUCKET = "avatars";
const MAX_AVATAR_BYTES = 5 * 1024 * 1024;

type Form = { name: string; bio: string; avatar_url: string };
type Account = { id: string; email: string; createdAt?: string; lastSignIn?: string; provider?: string };

/** Square-crop and resize to a 400px JPEG so avatars stay light. */
async function toAvatarJpeg(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const side = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 400;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Não foi possível processar a imagem.");
  ctx.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, 400, 400);
  bitmap.close();
  return new Promise((resolve, reject) => canvas.toBlob(blob => (blob ? resolve(blob) : reject(new Error("Falha ao gerar a imagem."))), "image/jpeg", 0.88));
}

function formatDate(value?: string) {
  if (!value) return "—";
  return new Date(value).toLocaleString("pt-BR", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

export default function AdminProfilePage() {
  const [account, setAccount] = useState<Account | null>(null);
  const [form, setForm] = useState<Form>({ name: "", bio: "", avatar_url: "" });
  const [saved, setSaved] = useState<Form>({ name: "", bio: "", avatar_url: "" });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [toast, setToast] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [password, setPassword] = useState({ next: "", confirm: "" });
  const [changingPassword, setChangingPassword] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const notify = (kind: "ok" | "error", text: string) => {
    setToast({ kind, text });
    window.setTimeout(() => setToast(current => (current?.text === text ? null : current)), 3500);
  };

  useEffect(() => {
    let mounted = true;
    (async () => {
      const { data: { session } } = await supabase.auth.getSession();
      const user = session?.user;
      if (!user || !mounted) { setLoading(false); return; }
      const { data } = await supabase.from("profiles").select("name, bio, avatar_url").eq("id", user.id).maybeSingle();
      const initial: Form = {
        name: data?.name || user.user_metadata?.name || "",
        bio: data?.bio || user.user_metadata?.bio || "",
        avatar_url: data?.avatar_url || user.user_metadata?.avatar_url || "",
      };
      if (!mounted) return;
      setAccount({ id: user.id, email: user.email || "", createdAt: user.created_at, lastSignIn: user.last_sign_in_at, provider: user.app_metadata?.provider });
      setForm(initial);
      setSaved(initial);
      setLoading(false);
    })();
    return () => { mounted = false; };
  }, []);

  const dirty = form.name !== saved.name || form.bio !== saved.bio;

  const saveProfile = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!account) return;
    if (!form.name.trim()) return notify("error", "Informe um nome.");
    setSaving(true);
    try {
      const next = { ...form, name: form.name.trim(), bio: form.bio.trim() };
      await persistOwnProfile(supabase, account.id, { name: next.name, bio: next.bio }, { name: next.name, bio: next.bio || null });
      setForm(next);
      setSaved(next);
      window.dispatchEvent(new Event("accountIdentityChanged"));
      notify("ok", "Perfil atualizado.");
    } catch (error) {
      notify("error", error instanceof Error ? error.message : "Não foi possível salvar.");
    } finally {
      setSaving(false);
    }
  };

  const uploadAvatar = async (file: File) => {
    if (!account) return;
    if (!/^image\/(jpeg|png|webp|avif)$/.test(file.type) || file.size > MAX_AVATAR_BYTES) {
      return notify("error", "Use JPG, PNG, WebP ou AVIF de até 5 MB.");
    }
    const previous = form.avatar_url;
    const preview = URL.createObjectURL(file);
    setForm(prev => ({ ...prev, avatar_url: preview }));
    setUploading(true);
    try {
      const blob = await toAvatarJpeg(file);
      const path = `${account.id}/avatars/${crypto.randomUUID()}.jpg`;
      const storage = supabase.storage.from(AVATAR_BUCKET);
      const { error } = await storage.upload(path, blob, { contentType: "image/jpeg" });
      if (error) throw new Error("Não foi possível enviar a imagem.");
      const url = storage.getPublicUrl(path).data.publicUrl;
      await persistOwnProfile(supabase, account.id, { avatar_url: url }, { avatar_url: url });
      setForm(prev => ({ ...prev, avatar_url: url }));
      setSaved(prev => ({ ...prev, avatar_url: url }));
      window.dispatchEvent(new Event("accountIdentityChanged"));
      notify("ok", "Foto atualizada.");
    } catch (error) {
      setForm(prev => ({ ...prev, avatar_url: previous }));
      notify("error", error instanceof Error ? error.message : "Erro ao enviar a foto.");
    } finally {
      URL.revokeObjectURL(preview);
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const removeAvatar = async () => {
    if (!account) return;
    setUploading(true);
    try {
      await persistOwnProfile(supabase, account.id, { avatar_url: "" }, { avatar_url: null });
      setForm(prev => ({ ...prev, avatar_url: "" }));
      setSaved(prev => ({ ...prev, avatar_url: "" }));
      window.dispatchEvent(new Event("accountIdentityChanged"));
      notify("ok", "Foto removida.");
    } catch (error) {
      notify("error", error instanceof Error ? error.message : "Não foi possível remover.");
    } finally {
      setUploading(false);
    }
  };

  const changePassword = async (event: React.FormEvent) => {
    event.preventDefault();
    if (password.next.length < 8) return notify("error", "A senha precisa ter pelo menos 8 caracteres.");
    if (password.next !== password.confirm) return notify("error", "As senhas não coincidem.");
    setChangingPassword(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: password.next });
      if (error) throw new Error(/reauth|recent/i.test(error.message) ? "Por segurança, entre novamente antes de trocar a senha." : "Não foi possível alterar a senha.");
      setPassword({ next: "", confirm: "" });
      notify("ok", "Senha alterada.");
    } catch (error) {
      notify("error", error instanceof Error ? error.message : "Não foi possível alterar a senha.");
    } finally {
      setChangingPassword(false);
    }
  };

  const signOut = async () => {
    try {
      await fetch("/api/admin/session", { method: "DELETE", cache: "no-store" });
      await supabase.auth.signOut();
    } finally {
      window.location.replace("/admin/login");
    }
  };

  const input = "h-9 w-full rounded-lg border border-surface-border bg-background px-3 text-sm text-foreground outline-none transition-colors placeholder:text-foreground/30 focus:border-foreground/30";

  if (loading) {
    return (
      <div className="flex flex-1 items-center justify-center text-foreground/40" role="status" aria-label="Carregando perfil">
        <Loader2 className="h-5 w-5 animate-spin" />
      </div>
    );
  }

  return (
    <div className="custom-scrollbar flex-1 overflow-y-auto">
      <div className="mx-auto w-full max-w-3xl px-4 pb-16 pt-2 sm:px-8">
        <h1 className="text-xl font-semibold tracking-[-0.02em]">Meu perfil</h1>
        <p className="mt-1 text-sm text-foreground/45">Como você aparece para a equipe e os dados de acesso da sua conta.</p>

        {/* Identidade */}
        <motion.section initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="mt-8 rounded-xl border border-surface-border">
          <div className="flex items-center gap-4 border-b border-surface-border p-5">
            <div className="relative">
              <button type="button" onClick={() => fileRef.current?.click()} disabled={uploading} aria-label="Trocar foto de perfil" className="group relative h-16 w-16 overflow-hidden rounded-full bg-foreground/[0.08] text-foreground/50">
                {form.avatar_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={form.avatar_url} alt={`Foto de perfil de ${form.name || "administrador"}`} className="h-full w-full object-cover" />
                ) : (
                  <span className="flex h-full w-full items-center justify-center text-lg font-semibold uppercase">{form.name ? form.name.slice(0, 2) : <UserRound className="h-6 w-6" />}</span>
                )}
                <span className={`absolute inset-0 flex items-center justify-center bg-black/55 text-white transition-opacity ${uploading ? "opacity-100" : "opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100"}`}>
                  {uploading ? <Loader2 className="h-5 w-5 animate-spin" /> : <Camera className="h-5 w-5" />}
                </span>
              </button>
              <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/avif" hidden onChange={event => { const file = event.target.files?.[0]; if (file) void uploadAvatar(file); }} />
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">{saved.name || "Sem nome"}</p>
              <p className="mt-0.5 flex items-center gap-1.5 text-xs text-foreground/45"><ShieldCheck className="h-3.5 w-3.5 text-emerald-500" /> Administrador</p>
            </div>
            <div className="flex gap-2">
              <button type="button" onClick={() => fileRef.current?.click()} disabled={uploading} className="h-8 rounded-lg border border-surface-border px-3 text-xs font-medium transition-colors hover:bg-foreground/5 disabled:opacity-50">Trocar foto</button>
              {form.avatar_url && <button type="button" onClick={() => void removeAvatar()} disabled={uploading} className="h-8 rounded-lg px-3 text-xs text-foreground/50 transition-colors hover:bg-red-500/10 hover:text-red-500 disabled:opacity-50">Remover</button>}
            </div>
          </div>

          <form onSubmit={saveProfile} className="space-y-4 p-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1.5 block text-xs font-medium text-foreground/60">Nome</span>
                <input className={input} value={form.name} maxLength={80} onChange={event => setForm(prev => ({ ...prev, name: event.target.value }))} placeholder="Seu nome" />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs font-medium text-foreground/60">E-mail</span>
                <input className={`${input} cursor-not-allowed text-foreground/50`} value={account?.email ?? ""} readOnly aria-readonly="true" />
              </label>
            </div>
            <label className="block">
              <span className="mb-1.5 flex justify-between text-xs font-medium text-foreground/60"><span>Bio</span><span className="tabular-nums text-foreground/30">{form.bio.length}/280</span></span>
              <textarea className={`${input} h-auto min-h-20 resize-y py-2`} value={form.bio} maxLength={280} onChange={event => setForm(prev => ({ ...prev, bio: event.target.value }))} placeholder="Uma frase sobre você e sua função na equipe" />
            </label>
            <div className="flex items-center justify-end gap-2">
              <AnimatePresence>
                {dirty && (
                  <motion.button initial={{ opacity: 0, x: 6 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 6 }} type="button" onClick={() => setForm(prev => ({ ...prev, name: saved.name, bio: saved.bio }))} className="h-9 rounded-lg px-3 text-sm text-foreground/50 hover:text-foreground">
                    Descartar
                  </motion.button>
                )}
              </AnimatePresence>
              <button type="submit" disabled={!dirty || saving} className="flex h-9 items-center gap-2 rounded-lg bg-foreground px-4 text-sm font-medium text-background transition-opacity hover:opacity-90 disabled:opacity-35">
                {saving && <Loader2 className="h-4 w-4 animate-spin" />} Salvar alterações
              </button>
            </div>
          </form>
        </motion.section>

        {/* Segurança */}
        <motion.section initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 }} className="mt-6 rounded-xl border border-surface-border">
          <div className="border-b border-surface-border p-5">
            <h2 className="flex items-center gap-2 text-sm font-semibold"><KeyRound className="h-4 w-4 text-foreground/45" /> Senha</h2>
            <p className="mt-1 text-xs text-foreground/45">Use pelo menos 8 caracteres. Você continuará conectado neste dispositivo.</p>
          </div>
          <form onSubmit={changePassword} className="grid gap-4 p-5 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
            <input type="text" autoComplete="username" value={account?.email ?? ""} readOnly hidden />
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium text-foreground/60">Nova senha</span>
              <input type="password" autoComplete="new-password" className={input} value={password.next} onChange={event => setPassword(prev => ({ ...prev, next: event.target.value }))} />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium text-foreground/60">Confirmar senha</span>
              <input type="password" autoComplete="new-password" className={input} value={password.confirm} onChange={event => setPassword(prev => ({ ...prev, confirm: event.target.value }))} />
            </label>
            <button type="submit" disabled={changingPassword || !password.next || !password.confirm} className="flex h-9 items-center justify-center gap-2 rounded-lg border border-surface-border px-4 text-sm font-medium transition-colors hover:bg-foreground/5 disabled:opacity-35">
              {changingPassword && <Loader2 className="h-4 w-4 animate-spin" />} Alterar senha
            </button>
          </form>
        </motion.section>

        {/* Sessão */}
        <motion.section initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }} className="mt-6 rounded-xl border border-surface-border">
          <dl className="grid gap-px overflow-hidden rounded-t-xl bg-surface-border sm:grid-cols-3">
            {[
              ["Último acesso", formatDate(account?.lastSignIn)],
              ["Conta criada", formatDate(account?.createdAt)],
              ["Método de acesso", account?.provider === "email" ? "E-mail e senha" : account?.provider ?? "—"],
            ].map(([label, value]) => (
              <div key={label} className="bg-background p-4">
                <dt className="text-xs text-foreground/45">{label}</dt>
                <dd className="mt-1 text-sm">{value}</dd>
              </div>
            ))}
          </dl>
          <div className="flex items-center justify-between gap-3 border-t border-surface-border p-4">
            <p className="text-xs text-foreground/45">Encerra a sessão administrativa neste navegador.</p>
            <button type="button" onClick={() => void signOut()} className="flex h-8 items-center gap-2 rounded-lg px-3 text-xs font-medium text-red-500 transition-colors hover:bg-red-500/10">
              <LogOut className="h-3.5 w-3.5" /> Sair da conta
            </button>
          </div>
        </motion.section>
      </div>

      <AnimatePresence>
        {toast && (
          <motion.div
            role={toast.kind === "error" ? "alert" : "status"}
            initial={{ opacity: 0, y: 12, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 8 }}
            className={`fixed inset-x-0 bottom-6 z-[200] mx-auto flex w-fit items-center gap-2 rounded-lg border px-3.5 py-2.5 text-sm shadow-xl ${toast.kind === "ok" ? "border-surface-border bg-background text-foreground" : "border-red-500/30 bg-background text-red-500"}`}
          >
            {toast.kind === "ok" && <Check className="h-4 w-4 text-emerald-500" />} {toast.text}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
