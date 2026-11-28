import { describe, expect, it } from "vitest";
import { montarAviso } from "../../worker/push";
import { chaveParaBytes, endpointPermitido, InscricaoSchema } from "./push";

describe("inscrição de push", () => {
  it.each([
    "https://fcm.googleapis.com/fcm/send/abc",
    "https://updates.push.services.mozilla.com/wpush/v2/abc",
    "https://wns2-par02p.notify.windows.com/w/?token=abc",
    "https://web.push.apple.com/abc",
  ])("aceita serviço de push conhecido: %s", (url) => expect(endpointPermitido(url)).toBe(true));

  it.each([
    "http://fcm.googleapis.com/fcm/send/abc", // sem https
    "https://evil.example.com/fcm.googleapis.com",
    "https://fcm.googleapis.com.evil.com/x",
    "http://169.254.169.254/latest/meta-data",
    "nao é url",
  ])("recusa endereço fora da lista: %s", (url) => expect(endpointPermitido(url)).toBe(false));

  it("valida o corpo completo", () => {
    const ok = { endpoint: "https://fcm.googleapis.com/fcm/send/abc", keys: { p256dh: "BPk", auth: "xyz" } };
    expect(InscricaoSchema.safeParse(ok).success).toBe(true);
    expect(InscricaoSchema.safeParse({ ...ok, keys: { p256dh: "BPk" } }).success).toBe(false);
    expect(InscricaoSchema.safeParse({ ...ok, endpoint: "https://x.com/y" }).success).toBe(false);
  });

  it("converte a chave VAPID de base64url para bytes", () => {
    expect(Array.from(chaveParaBytes("AQID"))).toEqual([1, 2, 3]);
    expect(Array.from(chaveParaBytes("-_8"))).toEqual([251, 255]);
  });
});

describe("conteúdo do aviso", () => {
  const rec = {
    rota_id: "11111111-1111-4111-8111-111111111111", sair_as: "2026-11-30T07:05:00-03:00", caminho: "Linha Amarela",
    duracao_min: 38, folga_min: 15, resumo: "Saia às 07h05 pela Linha Amarela. Acidente (G1 Rio, 06h40, confirmado) na Avenida Brasil.", ocorrencias_consideradas: [],
  };
  it("versão 1 e versão 2 (Mudou) com a mesma tag para substituir o aviso anterior", () => {
    const um = montarAviso({ id: rec.rota_id }, rec, 1);
    const dois = montarAviso({ id: rec.rota_id }, { ...rec, resumo: `Mudou: ${rec.resumo}` }, 2);
    expect(um.titulo).toBe("Saia às 07h05");
    expect(dois.titulo).toBe("Mudou: saia às 07h05");
    expect(um.tag).toBe(dois.tag);
    expect(um.corpo).toMatch(/G1 Rio, 06h40, confirmado/);
  });
});
