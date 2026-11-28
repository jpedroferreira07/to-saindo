"use client";

import { useEffect, useRef, useState } from "react";
import { quandoOcioso } from "@/lib/ocioso";
import { Icone } from "./icones";

type Visao = "demo" | "meu";

/** O app abre direto no mapa com esse endereço (a abertura é pulada quando a URL já traz a aba). */
const CAMINHO_APP = "/?aba=mapa";
/** Depois disso sem o app carregar, mostramos o plano B com o link para abrir em tela cheia. */
const TEMPO_LIMITE_MS = 15_000;

const PASSOS_DEMO = [
  { icone: "busca", texto: "Escolha um bairro ou busque um endereço." },
  { icone: "rota", texto: "Toque em Como chegar e trace uma rota de A até B." },
  { icone: "mais", texto: "Toque em Reportar e veja o agente conferir o aviso." },
] as const;

/**
 * Celular navegável: o app de verdade dentro de uma moldura, para a pessoa testar sem instalar nada.
 * O app só carrega depois do toque (o mapa não pesa na abertura) e, quando o PWA estiver pronto, ele aparece aqui sem mudar nada.
 */
export function AparelhoDemo() {
  const [visao, setVisao] = useState<Visao>("demo");
  const [ligado, setLigado] = useState(false);
  const [carregado, setCarregado] = useState(false);
  const [demorou, setDemorou] = useState(false);
  const [rodada, setRodada] = useState(0);
  const [qr, setQr] = useState<string | null>(null);
  const [erroQr, setErroQr] = useState(false);
  const [hora, setHora] = useState("");
  const [endereco, setEndereco] = useState("");
  const caixa = useRef<HTMLDivElement>(null);

  // Relógio do Rio na barra de status (só no navegador, para não divergir do HTML do servidor).
  useEffect(() => {
    const formatar = () => new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" }).format(new Date());
    const atualizar = () => setHora(formatar());
    const primeira = window.setTimeout(atualizar, 0);
    const id = window.setInterval(atualizar, 30_000);
    return () => {
      window.clearTimeout(primeira);
      window.clearInterval(id);
    };
  }, []);

  // Plano B: o app não carregou a tempo (rede ruim ou bloqueio do navegador).
  useEffect(() => {
    if (!ligado || carregado) return;
    const id = window.setTimeout(() => setDemorou(true), TEMPO_LIMITE_MS);
    return () => window.clearTimeout(id);
  }, [ligado, carregado, rodada]);

  // QR code do endereço desta página, gerado só quando a pessoa abre "No seu celular".
  useEffect(() => {
    if (visao !== "meu" || qr || erroQr) return;
    const alvo = `${window.location.origin}${CAMINHO_APP}`;
    let vivo = true;
    import("qrcode")
      .then((m) => m.toDataURL(alvo, { margin: 1, width: 240, errorCorrectionLevel: "M", color: { dark: "#0e1116", light: "#ffffff" } }))
      .then((url) => {
        if (!vivo) return;
        setEndereco(alvo);
        setQr(url);
      })
      .catch(() => vivo && setErroQr(true));
    return () => {
      vivo = false;
    };
  }, [visao, qr, erroQr]);

  // A moldura entra inclinada e se alinha com a rolagem (estado inicial vindo do JS: sem o JS, o celular aparece normal).
  useEffect(() => {
    const el = caixa.current;
    if (!el) return;
    let limpar = () => {};
    let vivo = true;
    // Com o navegador sossegado: a inclinação do celular não pode atrasar a primeira tela.
    const cancelarEspera = quandoOcioso(() => void (async () => {
      try {
        const [{ gsap }, { ScrollTrigger }] = await Promise.all([import("gsap"), import("gsap/ScrollTrigger")]);
        if (!vivo) return;
        gsap.registerPlugin(ScrollTrigger);
        // Quem rola é a abertura (.boasvindas, overflow-y: auto), não a janela: sem o scroller certo o gatilho nunca andava.
        const scroller = el.closest<HTMLElement>(".boasvindas") ?? undefined;
        const ctx = gsap.context(() => {
          gsap.fromTo(
            el,
            { rotateY: -14, rotateX: 5, y: 40, transformPerspective: 1000 },
            { rotateY: 0, rotateX: 0, y: 0, ease: "none", scrollTrigger: { trigger: el, scroller, start: "top 90%", end: "top 35%", scrub: 0.6 } },
          );
        }, el);
        limpar = () => ctx.revert();
      } catch {
        // sem animação o celular continua inteiro e funcional
      }
    })());
    return () => {
      vivo = false;
      cancelarEspera();
      limpar();
    };
  }, []);

  /** Setas, Home e End trocam de aba, como no padrão de abas do app. */
  function teclasDasAbas(e: React.KeyboardEvent<HTMLButtonElement>) {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
    e.preventDefault();
    const proxima: Visao = e.key === "ArrowLeft" || e.key === "Home" ? "demo" : "meu";
    setVisao(proxima);
    document.getElementById(`ap-aba-${proxima}`)?.focus();
  }

  function reiniciar() {
    setCarregado(false);
    setDemorou(false);
    setRodada((r) => r + 1);
    setLigado(true);
  }

  return (
    <div className="ap">
      <div className="ap__texto">
        <p className="bv-olho">Teste agora</p>
        <h2 id="bv-celular-t" className="bv-titulo bv-titulo--grande">
          O app de verdade, <span>dentro do celular</span>
        </h2>
        <p className="bv-secao__apoio">Sem baixar nada. Mexa no mapa, trace uma rota e reporte um aviso: é o mesmo app que vai para o seu aparelho.</p>

        <div className="ap__abas" role="tablist" aria-label="Onde testar">
          <button type="button" role="tab" id="ap-aba-demo" aria-controls="ap-painel" className="ap__aba" aria-selected={visao === "demo"} tabIndex={visao === "demo" ? 0 : -1} onClick={() => setVisao("demo")} onKeyDown={teclasDasAbas}>
            Aparelho demo
          </button>
          <button type="button" role="tab" id="ap-aba-meu" aria-controls="ap-painel" className="ap__aba" aria-selected={visao === "meu"} tabIndex={visao === "meu" ? 0 : -1} onClick={() => setVisao("meu")} onKeyDown={teclasDasAbas}>
            No seu celular
          </button>
        </div>

        <div id="ap-painel" role="tabpanel" aria-labelledby={`ap-aba-${visao}`}>
        {visao === "demo" ? (
          <>
            <ol className="ap__passos">
              {PASSOS_DEMO.map((p, i) => (
                <li key={p.texto}>
                  <span className="ap__passo-icone">
                    <Icone id={p.icone} />
                  </span>
                  <span>
                    <span className="ap__passo-n">0{i + 1}</span> {p.texto}
                  </span>
                </li>
              ))}
            </ol>
            <div className="ap__acoes">
              {ligado && (
                <button type="button" className="botao botao--contorno" onClick={reiniciar}>
                  Reiniciar a demo
                </button>
              )}
              <a className="botao botao--led" href={CAMINHO_APP} target="_blank" rel="noopener noreferrer">
                <Icone id="mapa" />
                Abrir em tela cheia
              </a>
            </div>
          </>
        ) : (
          <div className="ap__meu">
            <div className="ap__qr">
              {qr ? (
                // eslint-disable-next-line @next/next/no-img-element -- data URL gerada no navegador: não há o que otimizar
                <img src={qr} width={168} height={168} alt={`QR code que abre o app em ${endereco}`} />
              ) : erroQr ? (
                <p role="alert">Não deu para gerar o QR code. Abra o endereço direto no celular.</p>
              ) : (
                <p role="status">Gerando o QR code…</p>
              )}
            </div>
            <div>
              <p className="ap__apoio">Aponte a câmera do celular para o código. O endereço é {endereco || "o desta página"}.</p>
              <h3 className="ap__subtitulo">Colocar na tela inicial</h3>
              <ul className="ap__lista">
                <li>
                  <strong>Android (Chrome):</strong> menu ⋮ e Instalar app.
                </li>
                <li>
                  <strong>iPhone (Safari):</strong> Compartilhar e Adicionar à Tela de Início.
                </li>
              </ul>
              <p className="ap__apoio">O aviso de saída por notificação só chega com o app instalado na tela inicial. No iPhone, isso é obrigatório.</p>
            </div>
          </div>
        )}
        </div>
      </div>

      <div className="ap__palco" ref={caixa}>
        <div className="ap__aparelho">
          <span className="ap__botao ap__botao--a" aria-hidden="true" />
          <span className="ap__botao ap__botao--b" aria-hidden="true" />
          <div className="ap__tela">
            <div className="ap__status" aria-hidden="true">
              <span>{hora}</span>
              <span className="ap__ilha" />
              <span>5G</span>
            </div>

            {ligado ? (
              <div className="ap__app">
                <iframe
                  key={rodada}
                  className="ap__iframe"
                  src={CAMINHO_APP}
                  title="Tô saindo funcionando dentro do celular"
                  allow="geolocation"
                  onLoad={() => setCarregado(true)}
                />
                {!carregado && !demorou && (
                  <p className="ap__carregando" role="status">
                    Abrindo o app…
                  </p>
                )}
                {demorou && !carregado && (
                  <div className="ap__falha" role="alert">
                    <p>O app demorou para abrir aqui dentro.</p>
                    <a className="botao botao--led botao--pequeno" href={CAMINHO_APP} target="_blank" rel="noopener noreferrer">
                      Abrir em tela cheia
                    </a>
                  </div>
                )}
              </div>
            ) : (
              <div className="ap__bloqueio">
                {/* eslint-disable-next-line @next/next/no-img-element -- SVG estático da marca */}
                <img className="ap__simbolo" src="/marca/tosaindo-simbolo-para-fundo-escuro.svg" width={56} height={56} alt="" />
                <p className="ap__hora" aria-hidden="true">
                  {hora || "--:--"}
                </p>
                <div className="ap__aviso">
                  <p className="ap__aviso-topo">
                    <span>Tô saindo</span>
                    <span className="selo-exemplo">Exemplo</span>
                  </p>
                  <p className="ap__aviso-titulo">Saia às 7h05</p>
                  <p className="ap__aviso-texto">Acidente registrado às 6h40 perto de Bonsucesso (G1) e chuva moderada na Penha (Alerta Rio, 6h50).</p>
                </div>
                <button type="button" className="botao botao--led ap__abrir" onClick={() => setLigado(true)}>
                  Toque para abrir o app
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
