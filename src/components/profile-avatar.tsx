"use client";

import { useEffect, useState } from "react";

const avatarKey = (accountId: string) => "bancolead:avatar:" + accountId;
const avatarEvent = "bancolead:avatar-changed";

export function ProfileAvatar({ photo, fallbackPhoto, accountId, email, className }: {
  photo?: string | null; fallbackPhoto?: string | null; accountId: string; email: string; className: string;
}) {
  const [localPhoto, setLocalPhoto] = useState<string | null>(null);
  const [failed, setFailed] = useState<string[]>([]);
  useEffect(() => {
    const sync = () => {
      try {
        const saved = accountId ? localStorage.getItem(avatarKey(accountId)) : null;
        setLocalPhoto(saved?.startsWith("data:image/jpeg;base64,") ? saved : null);
      } catch { setLocalPhoto(null); }
    };
    sync();
    window.addEventListener(avatarEvent, sync);
    window.addEventListener("storage", sync);
    return () => { window.removeEventListener(avatarEvent, sync); window.removeEventListener("storage", sync); };
  }, [accountId]);
  const source = [localPhoto, photo, fallbackPhoto].find(value => value && !failed.includes(value));
  return <span className={className} aria-hidden="true">
    {source ? <img src={source} alt="" decoding="async" onError={() => setFailed(old => [...old, source])} /> : (email || "U").trim().slice(0, 1).toUpperCase()}
  </span>;
}

async function resizePhoto(file: File): Promise<string> {
  if (!file.type.startsWith("image/") || file.size > 10 * 1024 * 1024)
    throw new Error("Escolha uma imagem de até 10 MB.");
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error("Não foi possível abrir esta imagem."));
      image.src = url;
    });
    const side = Math.min(image.naturalWidth, image.naturalHeight);
    if (!side) throw new Error("Imagem inválida.");
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 256;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Não foi possível preparar a imagem.");
    ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, 256, 256);
    ctx.drawImage(image, (image.naturalWidth-side)/2, (image.naturalHeight-side)/2, side, side, 0, 0, 256, 256);
    return canvas.toDataURL("image/jpeg", 0.85);
  } finally { URL.revokeObjectURL(url); }
}

export function ProfilePhotoEditor({ photo, fallbackPhoto, accountId, email }: { photo: string | null; fallbackPhoto: string | null; accountId: string; email: string }) {
  const [message, setMessage] = useState("");
  const [hasLocal, setHasLocal] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    try { setHasLocal(Boolean(localStorage.getItem(avatarKey(accountId)))); } catch { /* indisponível */ }
  }, [accountId]);
  async function choose(file?: File) {
    if (!file) return;
    setBusy(true); setMessage("");
    try {
      const data = await resizePhoto(file);
      localStorage.setItem(avatarKey(accountId), data);
      setHasLocal(true); window.dispatchEvent(new Event(avatarEvent));
      setMessage("Foto atualizada neste dispositivo.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Não foi possível salvar a foto."); }
    finally { setBusy(false); }
  }
  function restore() {
    try {
      localStorage.removeItem(avatarKey(accountId)); setHasLocal(false);
      window.dispatchEvent(new Event(avatarEvent)); setMessage("Foto local removida.");
    } catch { setMessage("Não foi possível remover a foto local."); }
  }
  return <div className="profile-photo-editor">
    <ProfileAvatar photo={photo} fallbackPhoto={fallbackPhoto} accountId={accountId} email={email} className="settings-avatar" />
    <div>
      <label className="photo-choose"> {busy ? "Preparando foto…" : "Escolher foto"}
        <input type="file" accept="image/*" disabled={busy} onChange={event => {
          const file = event.currentTarget.files?.[0]; void choose(file); event.currentTarget.value = "";
        }} />
      </label>
      {hasLocal && <button type="button" className="photo-restore" onClick={restore}>Usar foto da conta</button>}
      <small>Uma foto escolhida aqui fica neste dispositivo.</small>
      {message && <p role="status">{message}</p>}
    </div>
  </div>;
}
