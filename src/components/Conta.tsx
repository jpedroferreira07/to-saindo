"use client";

import type { Session } from "@supabase/supabase-js";
import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from "react";
import type { Lugar } from "@/lib/api";
import {
  apagarConta,
  apagarRota,
  carregarPerfil,
  consultarCep,
  criarConta,
  criarRota,
  DIAS_SEMANA,
  DIAS_UTEIS,
  entrar,
  listarRotas,
  mascararCep,
  MODOS_ROTA,
  sair,
  salvarPerfil,
  SENHA_MIN,
  validarEmail,
  validarNome,
  validarRota,
  validarSenha,
  type EnderecoDoCep,
  type ModoRota,
  type Perfil,
  type PontoNomeado,
  type RotaSalva,
} from "@/lib/conta";
import { clienteNavegador } from "@/lib/supabase-cliente";
import { BuscaLocal } from "./BuscaLocal";
import { Icone } from "./icones";
import { TrajetoDeHoje } from "./TrajetoDeHoje";

interface Props {
  aberto: boolean;
  onFechar: () => void;
}

type Carga = "carregando" | "pronto";

/**
 * Conta da pessoa em um diálogo nativo: entrar ou criar conta (e-mail e senha), cadastro com nome, CEP e complemento,
 * e as rotas padrão (ex.: Casa → Trabalho, chegando às 8h). A senha nunca passa pelo nosso servidor: vai direto ao Supabase Auth.
 */
export function Conta({ aberto, onFechar }: Props) {
  const id = useId();
  const dialogo = useRef<HTMLDialogElement>(null);
  const [carga, setCarga] = useState<Carga>("carregando");
  const [sessao, setSessao] = useState<Session | null>(null);
  const [perfil, setPerfil] = useState<Perfil | null>(null);
  const [rotas, setRotas] = useState<RotaSalva[]>([]);
  const [aviso, setAviso] = useState("");
  // Sem as chaves públicas do Supabase não há login: decidido na renderização, sem efeito.
  const semServidor = clienteNavegador() === null;

  useEffect(() => {
    const d = dialogo.current;
    if (!d) return;
    if (aberto && !d.open) d.showModal();
    if (!aberto && d.open) d.close();
  }, [aberto]);

  const carregarDaConta = useCallback(async () => {
    try {
      const [p, r] = await Promise.all([carregarPerfil(), listarRotas()]);
      setPerfil(p);
      setRotas(r);
      setAviso("");
    } catch (e) {
      setAviso(e instanceof Error ? e.message : "Não consegui carregar sua conta agora.");
    }
  }, []);

  // Acompanha o login: ao entrar, busca perfil e rotas; ao sair, limpa tudo.
  useEffect(() => {
    const c = clienteNavegador();
    if (!c) return;
    let ativo = true;
    c.auth.getSession().then(({ data }) => {
      if (!ativo) return;
      setSessao(data.session);
      setCarga("pronto");
      if (data.session) void carregarDaConta();
    });
    const { data: inscricao } = c.auth.onAuthStateChange((_evento, nova) => {
      setSessao(nova);
      if (nova) void carregarDaConta();
      else {
        setPerfil(null);
        setRotas([]);
      }
    });
    return () => {
      ativo = false;
      inscricao.subscription.unsubscribe();
    };
  }, [carregarDaConta]);

  return (
    <dialog ref={dialogo} className="dialogo" aria-labelledby={`${id}-t`} onClose={onFechar} onCancel={onFechar}>
      <div className="folha__topo">
        <h2 id={`${id}-t`}>Minha conta</h2>
        <button type="button" className="botao-icone" onClick={onFechar} aria-label="Fechar">
          <Icone id="fechar" />
        </button>
      </div>

      {aviso && (
        <p className="retorno retorno--erro" role="alert">
          {aviso}
        </p>
      )}

      {semServidor && <p role="alert">O login ainda não está configurado neste ambiente.</p>}
      {!semServidor && carga === "carregando" && <p role="status">Carregando…</p>}
      {!semServidor && carga === "pronto" && !sessao && <EntrarOuCriar />}
      {!semServidor && carga === "pronto" && sessao && !perfil && <Cadastro userId={sessao.user.id} aoSalvar={carregarDaConta} />}
      {!semServidor && carga === "pronto" && sessao && perfil && (
        <MinhaConta
          sessao={sessao}
          perfil={perfil}
          rotas={rotas}
          aoMudarRotas={carregarDaConta}
          aoApagarConta={() => {
            setPerfil(null);
            setRotas([]);
          }}
        />
      )}
    </dialog>
  );
}

/* ---------- Entrar ou criar conta ---------- */

function EntrarOuCriar() {
  const id = useId();
  const [modo, setModo] = useState<"entrar" | "criar">("entrar");
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [erro, setErro] = useState("");
  const [info, setInfo] = useState("");
  const [enviando, setEnviando] = useState(false);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setErro("");
    setInfo("");
    const invalido = validarEmail(email) ?? (modo === "criar" ? validarSenha(senha, email) : senha ? null : "Informe a senha.");
    if (invalido) {
      setErro(invalido);
      return;
    }
    setEnviando(true);
    try {
      if (modo === "entrar") await entrar(email, senha);
      else {
        const { logado } = await criarConta(email, senha);
        if (!logado) setInfo("Conta criada. Enviamos um link de confirmação para o seu e-mail: abra-o e depois volte aqui para entrar.");
      }
      setSenha("");
    } catch (e2) {
      setErro(e2 instanceof Error ? e2.message : "Não conseguimos concluir agora.");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form onSubmit={enviar} noValidate>
      <div role="radiogroup" aria-label="Entrar ou criar conta" className="alternar">
        {(["entrar", "criar"] as const).map((m) => (
          <button key={m} type="button" role="radio" aria-checked={modo === m} className="tipo-opcao" onClick={() => setModo(m)}>
            <span>{m === "entrar" ? "Já tenho conta" : "Criar conta"}</span>
          </button>
        ))}
      </div>
      <div className="campo">
        <label htmlFor={`${id}-email`}>E-mail</label>
        <input id={`${id}-email`} type="email" autoComplete="email" inputMode="email" maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} />
      </div>
      <div className="campo">
        <label htmlFor={`${id}-senha`}>Senha</label>
        <input
          id={`${id}-senha`}
          type="password"
          autoComplete={modo === "entrar" ? "current-password" : "new-password"}
          maxLength={72}
          value={senha}
          onChange={(e) => setSenha(e.target.value)}
          aria-describedby={modo === "criar" ? `${id}-dica` : undefined}
        />
        {modo === "criar" && (
          <p id={`${id}-dica`} className="nota">
            Pelo menos {SENHA_MIN} caracteres. A senha vai direto para o serviço de login e nós nunca a vemos.
          </p>
        )}
      </div>
      <p className="retorno retorno--erro" role="alert">
        {erro}
      </p>
      {info && (
        <p className="nota" role="status">
          {info}
        </p>
      )}
      <div className="botoes">
        <button type="submit" className="botao botao--led" disabled={enviando}>
          {enviando ? "Aguarde…" : modo === "entrar" ? "Entrar" : "Criar conta"}
        </button>
      </div>
    </form>
  );
}

/* ---------- Cadastro: nome, CEP e complemento ---------- */

function Cadastro({ userId, aoSalvar }: { userId: string; aoSalvar: () => Promise<void> }) {
  const id = useId();
  const [nome, setNome] = useState("");
  const [cep, setCep] = useState("");
  const [complemento, setComplemento] = useState("");
  const [endereco, setEndereco] = useState<EnderecoDoCep | null>(null);
  const [buscando, setBuscando] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");

  async function buscarCep() {
    setErro("");
    setEndereco(null);
    setBuscando(true);
    try {
      setEndereco(await consultarCep(cep));
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não consegui consultar o CEP agora.");
    } finally {
      setBuscando(false);
    }
  }

  async function salvar(e: FormEvent) {
    e.preventDefault();
    setErro("");
    const invalido = validarNome(nome) ?? (endereco ? null : "Confira o CEP antes de continuar.");
    if (invalido || !endereco) {
      setErro(invalido ?? "Confira o CEP antes de continuar.");
      return;
    }
    setSalvando(true);
    try {
      await salvarPerfil(userId, nome, complemento, endereco);
      await aoSalvar();
    } catch (e2) {
      setErro(e2 instanceof Error ? e2.message : "Não consegui salvar agora.");
    } finally {
      setSalvando(false);
    }
  }

  return (
    <form onSubmit={salvar} noValidate>
      <p className="nota">Vamos conhecer você: com o endereço de casa criamos sua primeira rota e avisamos a que horas sair.</p>
      <div className="campo">
        <label htmlFor={`${id}-nome`}>Como podemos te chamar?</label>
        <input id={`${id}-nome`} autoComplete="given-name" maxLength={80} value={nome} onChange={(e) => setNome(e.target.value)} />
      </div>
      <div className="campo">
        <label htmlFor={`${id}-cep`}>CEP de casa</label>
        <div className="linha-campo">
          <input
            id={`${id}-cep`}
            inputMode="numeric"
            autoComplete="postal-code"
            placeholder="20040-020"
            value={cep}
            onChange={(e) => {
              setCep(mascararCep(e.target.value));
              setEndereco(null);
            }}
            aria-describedby={`${id}-cep-info`}
          />
          <button type="button" className="botao botao--contorno botao--pequeno" onClick={buscarCep} disabled={buscando || cep.length < 9}>
            {buscando ? "Buscando…" : "Buscar"}
          </button>
        </div>
        <p id={`${id}-cep-info`} className="nota" aria-live="polite">
          {endereco
            ? `${endereco.logradouro || "Endereço do CEP"}, ${endereco.bairro}${endereco.aproximado ? " (localização aproximada: usamos o centro do bairro)" : ""}`
            : "Atendemos o estado do Rio de Janeiro: informe o CEP de qualquer cidade do estado."}
        </p>
      </div>
      <div className="campo">
        <label htmlFor={`${id}-comp`}>Número e complemento (opcional)</label>
        <input id={`${id}-comp`} autoComplete="address-line2" maxLength={120} placeholder="Ex.: 120, apto 301" value={complemento} onChange={(e) => setComplemento(e.target.value)} />
      </div>
      <p className="retorno retorno--erro" role="alert">
        {erro}
      </p>
      <div className="botoes">
        <button type="submit" className="botao botao--led" disabled={salvando}>
          {salvando ? "Salvando…" : "Continuar"}
        </button>
        <button type="button" className="botao botao--contorno" onClick={() => void sair()}>
          Sair
        </button>
      </div>
    </form>
  );
}

/* ---------- Conta pronta: rotas padrão ---------- */

interface MinhaContaProps {
  sessao: Session;
  perfil: Perfil;
  rotas: RotaSalva[];
  aoMudarRotas: () => Promise<void>;
  aoApagarConta: () => void;
}

function MinhaConta({ sessao, perfil, rotas, aoMudarRotas, aoApagarConta }: MinhaContaProps) {
  const [criando, setCriando] = useState(rotas.length === 0);
  const [erro, setErro] = useState("");
  const [confirmando, setConfirmando] = useState(false);

  async function remover(r: RotaSalva) {
    setErro("");
    try {
      await apagarRota(r.id);
      await aoMudarRotas();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não consegui apagar agora.");
    }
  }

  async function removerConta() {
    setErro("");
    try {
      await apagarConta();
      aoApagarConta();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não consegui apagar a conta agora.");
    }
  }

  return (
    <div>
      <p>
        Olá, <strong>{perfil.nome}</strong>. <span className="nota">{perfil.endereco}</span>
      </p>

      <TrajetoDeHoje accessToken={sessao.access_token} quantidadeDeRotas={rotas.length} />

      <h3>Minhas rotas</h3>
      {rotas.length === 0 ? (
        <p className="nota">Você ainda não tem rotas. Crie a primeira: por exemplo, Casa → Trabalho.</p>
      ) : (
        <ul className="lista-rotas">
          {rotas.map((r) => (
            <li key={r.id}>
              <div>
                <strong>{r.nome}</strong>
                <p className="nota">
                  {r.origem_nome} → {r.destino_nome}
                  <br />
                  Chegar às {r.chegada.slice(0, 5)} · {r.dias.map((d) => DIAS_SEMANA[d]).join(", ")} · {MODOS_ROTA.find((m) => m.id === r.modo)?.rotulo}
                </p>
              </div>
              <button type="button" className="botao botao--contorno botao--pequeno" onClick={() => void remover(r)} aria-label={`Apagar a rota ${r.nome}`}>
                Apagar
              </button>
            </li>
          ))}
        </ul>
      )}

      {criando ? (
        <NovaRotaForm
          userId={sessao.user.id}
          perfil={perfil}
          aoCriar={async () => {
            await aoMudarRotas();
            setCriando(false);
          }}
          aoCancelar={rotas.length > 0 ? () => setCriando(false) : undefined}
        />
      ) : (
        <div className="botoes">
          <button type="button" className="botao botao--led botao--pequeno" onClick={() => setCriando(true)} disabled={rotas.length >= 5}>
            Nova rota
          </button>
          {rotas.length >= 5 && <span className="nota">Limite de 5 rotas por conta.</span>}
        </div>
      )}

      <p className="retorno retorno--erro" role="alert">
        {erro}
      </p>

      <hr className="separador" />
      <p className="nota">Conectada como {sessao.user.email}. Guardamos só seu nome, endereço de casa e rotas, para avisar a hora de sair.</p>
      <div className="botoes">
        <button type="button" className="botao botao--contorno botao--pequeno" onClick={() => void sair()}>
          Sair
        </button>
        {confirmando ? (
          <>
            <button type="button" className="botao botao--perigo botao--pequeno" onClick={() => void removerConta()}>
              Sim, apagar tudo
            </button>
            <button type="button" className="botao botao--contorno botao--pequeno" onClick={() => setConfirmando(false)}>
              Cancelar
            </button>
          </>
        ) : (
          <button type="button" className="link-botao" onClick={() => setConfirmando(true)}>
            Apagar minha conta
          </button>
        )}
      </div>
      {confirmando && (
        <p className="nota" role="status">
          Isso apaga sua conta, seu endereço e suas rotas de forma definitiva.
        </p>
      )}
    </div>
  );
}

/* ---------- Nova rota ---------- */

function NovaRotaForm({ userId, perfil, aoCriar, aoCancelar }: { userId: string; perfil: Perfil; aoCriar: () => Promise<void>; aoCancelar?: () => void }) {
  const id = useId();
  const casa: PontoNomeado = { nome: "Minha casa", lat: perfil.casa_lat, lng: perfil.casa_lng };
  const [nome, setNome] = useState("Casa → Trabalho");
  const [saiDeCasa, setSaiDeCasa] = useState(true);
  const [outraOrigem, setOutraOrigem] = useState<PontoNomeado | null>(null);
  const [destino, setDestino] = useState<PontoNomeado | null>(null);
  const [chegada, setChegada] = useState("08:00");
  const [dias, setDias] = useState<number[]>([...DIAS_UTEIS]);
  const [modo, setModo] = useState<ModoRota>("carro");
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);

  function alternarDia(d: number) {
    setDias((atual) => (atual.includes(d) ? atual.filter((x) => x !== d) : [...atual, d].sort()));
  }
  const comoPonto = (l: Lugar): PontoNomeado => ({ nome: l.nome, lat: l.lat, lng: l.lng });

  async function salvar(e: FormEvent) {
    e.preventDefault();
    setErro("");
    const rota = { nome, origem: saiDeCasa ? casa : outraOrigem, destino, chegada, dias, modo };
    const invalido = validarRota(rota);
    if (invalido) {
      setErro(invalido);
      return;
    }
    setSalvando(true);
    try {
      await criarRota(userId, rota);
      await aoCriar();
    } catch (e2) {
      setErro(e2 instanceof Error ? e2.message : "Não consegui salvar a rota.");
    } finally {
      setSalvando(false);
    }
  }

  return (
    <form onSubmit={salvar} noValidate className="caixa">
      <h3>Nova rota</h3>
      <div className="campo">
        <label htmlFor={`${id}-nome`}>Nome da rota</label>
        <input id={`${id}-nome`} maxLength={60} value={nome} onChange={(e) => setNome(e.target.value)} />
      </div>

      <fieldset className="caixa">
        <legend>De onde você sai?</legend>
        <label className="opcao">
          <input type="radio" name={`${id}-origem`} checked={saiDeCasa} onChange={() => setSaiDeCasa(true)} /> De casa ({perfil.endereco})
        </label>
        <label className="opcao">
          <input type="radio" name={`${id}-origem`} checked={!saiDeCasa} onChange={() => setSaiDeCasa(false)} /> De outro lugar
        </label>
        {!saiDeCasa && <BuscaLocal rotulo="Endereço de saída" placeholder="Bairro, endereço ou lugar" onEscolher={(l) => setOutraOrigem(comoPonto(l))} onLimpar={() => setOutraOrigem(null)} />}
      </fieldset>

      <BuscaLocal rotulo="Para onde você vai? (ex.: trabalho)" placeholder="Bairro, endereço ou lugar" onEscolher={(l) => setDestino(comoPonto(l))} onLimpar={() => setDestino(null)} />

      <div className="campo">
        <label htmlFor={`${id}-hora`}>Que horas você quer chegar?</label>
        <input id={`${id}-hora`} type="time" value={chegada} onChange={(e) => setChegada(e.target.value)} />
      </div>

      <fieldset className="caixa">
        <legend>Em quais dias?</legend>
        <div className="dias">
          {DIAS_SEMANA.map((rotulo, d) => (
            <label key={rotulo} className="opcao">
              <input type="checkbox" checked={dias.includes(d)} onChange={() => alternarDia(d)} /> {rotulo}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="campo">
        <label htmlFor={`${id}-modo`}>Como você vai?</label>
        <select id={`${id}-modo`} value={modo} onChange={(e) => setModo(e.target.value as ModoRota)}>
          {MODOS_ROTA.map((m) => (
            <option key={m.id} value={m.id}>
              {m.rotulo}
            </option>
          ))}
        </select>
      </div>

      <p className="retorno retorno--erro" role="alert">
        {erro}
      </p>
      <div className="botoes">
        <button type="submit" className="botao botao--led" disabled={salvando}>
          {salvando ? "Salvando…" : "Salvar rota"}
        </button>
        {aoCancelar && (
          <button type="button" className="botao botao--contorno" onClick={aoCancelar}>
            Cancelar
          </button>
        )}
      </div>
    </form>
  );
}
