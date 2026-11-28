import type { SupabaseClient } from "@supabase/supabase-js";
import { sendNotification, setVapidDetails } from "web-push";
import { horaDoRio } from "../src/lib/eventos";
import type { Recomendacao, Rota } from "./tipos";

/** Conteúdo do aviso. O texto do resumo já cita fonte, horário e confiança (validado antes de gravar). */
export function montarAviso(rota: Pick<Rota, "id">, rec: Recomendacao, versao: 1 | 2): { titulo: string; corpo: string; tag: string } {
  const hora = horaDoRio(rec.sair_as);
  return {
    titulo: versao === 2 ? `Mudou: saia às ${hora}` : `Saia às ${hora}`,
    corpo: rec.resumo,
    // Mesma tag por rota: a reavaliação substitui o aviso anterior em vez de empilhar.
    tag: `rota-${rota.id.slice(0, 8)}`,
  };
}

let configurado = false;
function configurar(): void {
  if (configurado) return;
  const publica = process.env.VAPID_PUBLIC_KEY;
  const privada = process.env.VAPID_PRIVATE_KEY;
  const assunto = process.env.VAPID_SUBJECT;
  if (!publica || !privada || !assunto) throw new Error("VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY e VAPID_SUBJECT precisam estar configuradas");
  setVapidDetails(assunto, publica, privada);
  configurado = true;
}

export interface ResultadoPush {
  enviados: number;
  removidos: number;
  falhas: number;
}

/**
 * Manda o aviso a todos os aparelhos da pessoa. Inscrição expirada (404/410) é apagada.
 * Não lança por falha de um aparelho: o resumo continua disponível no cartão do app.
 */
export async function enviarPush(db: SupabaseClient, userId: string, aviso: { titulo: string; corpo: string; tag: string }): Promise<ResultadoPush> {
  configurar();
  const { data, error } = await db.from("push_subscriptions").select("id, endpoint, p256dh, auth").eq("user_id", userId);
  if (error) throw new Error(`Ler inscrições: ${error.message}`);
  const r: ResultadoPush = { enviados: 0, removidos: 0, falhas: 0 };
  const carga = JSON.stringify(aviso);
  for (const s of data ?? []) {
    try {
      await sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, carga, { TTL: 3600, urgency: "high", timeout: 10_000 });
      r.enviados += 1;
    } catch (erro) {
      const status = (erro as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) {
        await db.from("push_subscriptions").delete().eq("id", s.id);
        r.removidos += 1;
      } else {
        r.falhas += 1;
        console.warn(`[worker] push falhou (${status ?? "sem status"})`);
      }
    }
  }
  return r;
}
