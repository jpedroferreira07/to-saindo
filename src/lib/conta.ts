import { z } from "zod";
import { dentroDoRetanguloDoEstado } from "./geo";
import { clienteNavegador } from "./supabase-cliente";

/* ---------- Validações (puras, testadas) ---------- */

export const SENHA_MIN = 8;
/** O Supabase (bcrypt) ignora o que passa de 72 bytes: melhor recusar do que aceitar uma senha cortada. */
export const SENHA_MAX = 72;

export function validarEmail(email: string): string | null {
  const e = email.trim();
  if (e.length === 0) return "Informe o e-mail.";
  if (e.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e)) return "Esse e-mail não parece válido.";
  return null;
}

export function validarSenha(senha: string, email = ""): string | null {
  if (senha.length < SENHA_MIN) return `A senha precisa de pelo menos ${SENHA_MIN} caracteres.`;
  if (new TextEncoder().encode(senha).length > SENHA_MAX) return `A senha pode ter no máximo ${SENHA_MAX} caracteres.`;
  if (email && senha.toLowerCase() === email.trim().toLowerCase()) return "A senha não pode ser igual ao e-mail.";
  return null;
}

export function validarNome(nome: string): string | null {
  const n = nome.trim();
  if (n.length < 2) return "Como podemos te chamar? Use pelo menos 2 letras.";
  if (n.length > 80) return "Use no máximo 80 caracteres no nome.";
  return null;
}

/** Só os números do CEP (até 8). */
export function soDigitosCep(texto: string): string {
  return texto.replace(/\D/g, "").slice(0, 8);
}

/** "20040020" → "20040-020", para mostrar enquanto a pessoa digita. */
export function mascararCep(texto: string): string {
  const d = soDigitosCep(texto);
  return d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d;
}

export const DIAS_SEMANA = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"] as const;
export const DIAS_UTEIS: readonly number[] = [1, 2, 3, 4, 5];

export const MODOS_ROTA = [
  { id: "carro", rotulo: "Carro" },
  { id: "moto", rotulo: "Moto" },
  { id: "bike", rotulo: "Bicicleta" },
  { id: "a_pe", rotulo: "A pé" },
] as const;
export type ModoRota = (typeof MODOS_ROTA)[number]["id"];

export interface PontoNomeado {
  nome: string;
  lat: number;
  lng: number;
}

export interface NovaRota {
  nome: string;
  origem: PontoNomeado | null;
  destino: PontoNomeado | null;
  /** "HH:MM", horário do Rio. */
  chegada: string;
  dias: readonly number[];
  modo: ModoRota;
}

export function validarRota(r: NovaRota): string | null {
  const nome = r.nome.trim();
  if (nome.length < 2 || nome.length > 60) return "Dê um nome à rota, de 2 a 60 caracteres.";
  if (!r.origem) return "Escolha de onde você sai.";
  if (!r.destino) return "Escolha para onde você vai.";
  for (const p of [r.origem, r.destino]) {
    if (!dentroDoRetanguloDoEstado(p.lat, p.lng)) return `"${p.nome}" fica fora do estado do Rio de Janeiro. O app cobre só o estado.`;
  }
  if (r.origem.lat === r.destino.lat && r.origem.lng === r.destino.lng) return "A saída e o destino são o mesmo lugar.";
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(r.chegada)) return "Informe a hora em que você quer chegar.";
  if (r.dias.length === 0) return "Marque pelo menos um dia da semana.";
  if (r.dias.some((d) => !Number.isInteger(d) || d < 0 || d > 6)) return "Dia da semana inválido.";
  return null;
}

/** Mensagens do Supabase Auth em português, sem revelar se o e-mail existe. */
export function traduzirErroAuth(mensagem: string): string {
  const m = mensagem.toLowerCase();
  if (m.includes("invalid login") || m.includes("invalid credentials")) return "E-mail ou senha incorretos.";
  if (m.includes("email not confirmed")) return "Confirme o e-mail pelo link que enviamos antes de entrar.";
  if (m.includes("already registered") || m.includes("already been registered")) return "Não foi possível criar a conta com esses dados. Tente entrar.";
  if (m.includes("rate limit") || m.includes("too many")) return "Muitas tentativas seguidas. Espere um pouco e tente de novo.";
  if (m.includes("password") && m.includes("weak")) return "Essa senha é fraca demais. Use uma mais longa e variada.";
  if (m.includes("network") || m.includes("fetch")) return "Sem conexão com o servidor. Confira a internet e tente de novo.";
  return "Não conseguimos concluir agora. Tente de novo em instantes.";
}

/* ---------- Dados da conta (Supabase, protegido por RLS) ---------- */

export interface Perfil {
  nome: string;
  cep: string;
  complemento: string | null;
  endereco: string;
  casa_lat: number;
  casa_lng: number;
}

export interface RotaSalva {
  id: string;
  nome: string;
  origem_nome: string;
  destino_nome: string;
  chegada: string;
  dias: number[];
  modo: ModoRota;
  ativa: boolean;
}

const esquemaPerfil = z.object({
  nome: z.string(),
  cep: z.string(),
  complemento: z.string().nullable(),
  endereco: z.string(),
  casa_lat: z.number(),
  casa_lng: z.number(),
});

const esquemaRota = z.object({
  id: z.string(),
  nome: z.string(),
  origem_nome: z.string(),
  destino_nome: z.string(),
  chegada: z.string(),
  dias: z.array(z.number()),
  modo: z.enum(["carro", "moto", "bike", "a_pe"]),
  ativa: z.boolean(),
});

const esquemaCep = z.object({
  cep: z.string(),
  logradouro: z.string(),
  bairro: z.string(),
  lat: z.number(),
  lng: z.number(),
  aproximado: z.boolean(),
});
export type EnderecoDoCep = z.infer<typeof esquemaCep>;

function cliente() {
  const c = clienteNavegador();
  if (!c) throw new Error("O login ainda não está configurado neste ambiente.");
  return c;
}

export async function consultarCep(cep: string): Promise<EnderecoDoCep> {
  const d = soDigitosCep(cep);
  if (d.length !== 8) throw new Error("O CEP tem 8 números.");
  const r = await fetch(`/api/cep/${d}`, { signal: AbortSignal.timeout(20_000) });
  const corpo: unknown = await r.json().catch(() => null);
  if (!r.ok) {
    const erro = z.object({ erro: z.string() }).safeParse(corpo);
    throw new Error(erro.success ? erro.data.erro : "Não consegui consultar o CEP agora.");
  }
  return esquemaCep.parse(corpo);
}

export async function criarConta(email: string, senha: string): Promise<{ logado: boolean }> {
  const { data, error } = await cliente().auth.signUp({ email: email.trim(), password: senha });
  if (error) throw new Error(traduzirErroAuth(error.message));
  // Sem sessão = o projeto exige confirmar o e-mail antes de entrar.
  return { logado: data.session !== null };
}

export async function entrar(email: string, senha: string): Promise<void> {
  const { error } = await cliente().auth.signInWithPassword({ email: email.trim(), password: senha });
  if (error) throw new Error(traduzirErroAuth(error.message));
}

export async function sair(): Promise<void> {
  await cliente().auth.signOut();
}

export async function carregarPerfil(): Promise<Perfil | null> {
  const { data, error } = await cliente().from("profiles").select("nome,cep,complemento,endereco,casa_lat,casa_lng").maybeSingle();
  if (error) throw new Error("Não consegui carregar seu perfil agora.");
  return data ? esquemaPerfil.parse(data) : null;
}

export async function salvarPerfil(userId: string, nome: string, complemento: string, e: EnderecoDoCep): Promise<void> {
  const { error } = await cliente()
    .from("profiles")
    .upsert(
      {
        user_id: userId,
        nome: nome.trim(),
        cep: e.cep,
        complemento: complemento.trim() || null,
        endereco: `${e.logradouro || "CEP " + e.cep}, ${e.bairro}`.slice(0, 200),
        casa_lat: e.lat,
        casa_lng: e.lng,
      },
      { onConflict: "user_id" },
    );
  if (error) throw new Error("Não consegui salvar seu perfil. Confira os dados e tente de novo.");
}

export async function listarRotas(): Promise<RotaSalva[]> {
  const { data, error } = await cliente()
    .from("routes")
    .select("id,nome,origem_nome,destino_nome,chegada,dias,modo,ativa")
    .order("criado_em", { ascending: true });
  if (error) throw new Error("Não consegui carregar suas rotas agora.");
  return z.array(esquemaRota).parse(data ?? []);
}

export async function criarRota(userId: string, r: NovaRota): Promise<void> {
  const invalido = validarRota(r);
  if (invalido || !r.origem || !r.destino) throw new Error(invalido ?? "Rota incompleta.");
  const { error } = await cliente().from("routes").insert({
    user_id: userId,
    nome: r.nome.trim(),
    origem_nome: r.origem.nome.slice(0, 120),
    origem_lat: r.origem.lat,
    origem_lng: r.origem.lng,
    destino_nome: r.destino.nome.slice(0, 120),
    destino_lat: r.destino.lat,
    destino_lng: r.destino.lng,
    chegada: r.chegada,
    dias: [...r.dias],
    modo: r.modo,
  });
  if (error) {
    if (/limite de 5 rotas/i.test(error.message)) throw new Error("Você já tem 5 rotas, o máximo por conta. Apague uma para criar outra.");
    throw new Error("Não consegui salvar a rota. Tente de novo.");
  }
}

export async function apagarRota(id: string): Promise<void> {
  const { error } = await cliente().from("routes").delete().eq("id", id);
  if (error) throw new Error("Não consegui apagar a rota agora.");
}

/** Apaga perfil, rotas, inscrições de push e a própria conta (o servidor remove o usuário do Auth). */
export async function apagarConta(): Promise<void> {
  const { data } = await cliente().auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("Entre na conta para apagá-la.");
  const r = await fetch("/api/conta", { method: "DELETE", headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(20_000) });
  if (!r.ok) throw new Error("Não consegui apagar a conta agora. Tente de novo.");
  await cliente().auth.signOut();
}
