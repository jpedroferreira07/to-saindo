import { z } from "zod";

/** Serviços de push dos navegadores. O servidor só aceita inscrição desses hosts (evita usar o worker para chamar endereço qualquer). */
const HOSTS_PUSH = [
  /(^|\.)fcm\.googleapis\.com$/,
  /(^|\.)push\.services\.mozilla\.com$/,
  /(^|\.)notify\.windows\.com$/,
  /(^|\.)push\.apple\.com$/,
];

export function endpointPermitido(endpoint: string): boolean {
  try {
    const url = new URL(endpoint);
    return url.protocol === "https:" && HOSTS_PUSH.some((h) => h.test(url.hostname));
  } catch {
    return false;
  }
}

/** Corpo de POST /api/push/inscrever: o que `PushSubscription.toJSON()` devolve. */
export const InscricaoSchema = z.object({
  endpoint: z.string().max(2000).refine(endpointPermitido, "Serviço de push não suportado"),
  keys: z.object({ p256dh: z.string().min(1).max(300), auth: z.string().min(1).max(100) }),
});
export type Inscricao = z.infer<typeof InscricaoSchema>;

export const CorpoRemocaoSchema = z.object({ endpoint: z.string().max(2000) });

/** A chave pública VAPID vem em base64url; o navegador quer bytes. */
export function chaveParaBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const pad = "=".repeat((4 - (base64url.length % 4)) % 4);
  const bin = atob((base64url + pad).replace(/-/g, "+").replace(/_/g, "/"));
  const bytes = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

/** Este aparelho consegue receber push? (No iPhone só com o app instalado na tela inicial.) */
export function suportaPush(): boolean {
  return typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

export type ResultadoPush = { ok: true } | { ok: false; motivo: "sem-suporte" | "negado" | "sem-chave" | "falha"; mensagem: string };

/**
 * Pede a permissão (chamar só por clique, depois da primeira rota), inscreve o aparelho e manda a inscrição ao servidor.
 * `token` é o token da sessão do Supabase.
 */
export async function ativarAviso(token: string): Promise<ResultadoPush> {
  if (!suportaPush()) {
    return { ok: false, motivo: "sem-suporte", mensagem: "Este aparelho não recebe avisos do navegador. No iPhone, adicione o app à tela inicial primeiro." };
  }
  const chave = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  if (!chave) return { ok: false, motivo: "sem-chave", mensagem: "Avisos ainda não estão configurados neste ambiente." };
  try {
    const permissao = await Notification.requestPermission();
    if (permissao !== "granted") {
      return { ok: false, motivo: "negado", mensagem: "Sem problema: o cartão \"Seu trajeto de hoje\" mostra o mesmo aviso quando você abre o app." };
    }
    const registro = await navigator.serviceWorker.register("/sw.js");
    await navigator.serviceWorker.ready;
    const inscricao =
      (await registro.pushManager.getSubscription()) ??
      (await registro.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chaveParaBytes(chave) }));
    const resposta = await fetch("/api/push/inscrever", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(inscricao.toJSON()),
    });
    if (!resposta.ok) throw new Error(`servidor respondeu ${resposta.status}`);
    return { ok: true };
  } catch (erro) {
    console.error("[push]", erro);
    return { ok: false, motivo: "falha", mensagem: "Não consegui ativar os avisos agora. Tente de novo em instantes." };
  }
}

/** Desliga os avisos neste aparelho e avisa o servidor. */
export async function desativarAviso(token: string): Promise<void> {
  if (!suportaPush()) return;
  const registro = await navigator.serviceWorker.getRegistration("/sw.js");
  const inscricao = await registro?.pushManager.getSubscription();
  if (!inscricao) return;
  await fetch("/api/push/inscrever", {
    method: "DELETE",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ endpoint: inscricao.endpoint }),
  });
  await inscricao.unsubscribe();
}
