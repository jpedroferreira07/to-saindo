import { BAIRROS, normalizar, type Bairro } from "./bairros";
import { estaAtivo, haQuanto, type Evento } from "./eventos";
import { maisNovosPrimeiro } from "./filtros";
import { TIPOS, type Categoria, type EventoTipo } from "./tipos";

/**
 * Assistente do app: responde no próprio aparelho, sem servidor e sem IA externa.
 * Entende a pergunta por palavras-chave e responde com as ocorrências que estão no feed agora
 * e com as informações do app. Nunca inventa ocorrência e nunca diz que um lugar "é seguro".
 */
export interface Resposta {
  texto: string;
  /** Ocorrências citadas na resposta (viram atalhos para abrir o detalhe). */
  eventos?: Evento[];
  /** Mostrar as perguntas de exemplo de novo (quando a pergunta não foi entendida). */
  sugerir?: boolean;
}

export const SUGESTOES = [
  "O que está acontecendo agora?",
  "Tem tiroteio em algum lugar?",
  "Como está Copacabana?",
  "Como faço um reporte?",
  "O que significa cada selo?",
] as const;

const PALAVRAS_TIPO: ReadonlyArray<{ tipos: EventoTipo[]; padrao: RegExp }> = [
  { tipos: ["tiroteio"], padrao: /\b(tiroteio|tiro|tiros|baleado|disparo)/ },
  { tipos: ["assalto"], padrao: /\b(assalto|roubo|arrastao|assaltad)/ },
  { tipos: ["transito"], padrao: /\b(transito|engarrafamento|congestionamento|interdic|interdit)/ },
  { tipos: ["acidente"], padrao: /\b(acidente|batida|colisao|atropel)/ },
  { tipos: ["transporte"], padrao: /\b(transporte|onibus|brt|metro|trem|supervia|vlt|barca)/ },
  { tipos: ["chuva"], padrao: /\b(chuva|chovendo|temporal)/ },
  { tipos: ["alagamento"], padrao: /\b(alagamento|alagad|enchente|bolsao)/ },
  { tipos: ["arvore_caida"], padrao: /\b(arvore)/ },
  { tipos: ["luz_queimada"], padrao: /\b(luz|poste|apagao|energia)/ },
  { tipos: ["buraco"], padrao: /\b(buraco|cratera)/ },
];

const PALAVRAS_CATEGORIA: ReadonlyArray<{ categoria: Categoria; padrao: RegExp }> = [
  { categoria: "seguranca", padrao: /\b(seguranca|violencia|perigo|perigoso|seguro|segura|tranquil)/ },
  { categoria: "mobilidade", padrao: /\b(mobilidade|caminho|trajeto|via|vias|rua|ruas|estrada)/ },
  { categoria: "clima", padrao: /\b(clima|tempo)\b/ },
  { categoria: "zeladoria", padrao: /\b(zeladoria|prefeitura|calcada)/ },
];

const INDICE_BAIRROS = BAIRROS.map((b) => ({ bairro: b, chave: normalizar(b.nome) }))
  .filter((i) => i.chave.length >= 3)
  .sort((a, b) => b.chave.length - a.chave.length);

function bairroNaPergunta(t: string): Bairro | null {
  for (const { bairro, chave } of INDICE_BAIRROS) {
    if (new RegExp(`\\b${chave}\\b`).test(t)) return bairro;
  }
  return null;
}

function plural(n: number, um: string, varios: string): string {
  return `${n} ${n === 1 ? um : varios}`;
}

function linha(e: Evento, agora: Date): string {
  const conf = e.confianca === "oficial" ? "oficial" : e.confianca === "confirmado" ? "confirmado" : "não confirmado";
  return `• ${e.titulo} — ${e.bairro}, ${haQuanto(e.inicio, agora)} (${e.fonte}, ${conf}${e.exemplo ? ", exemplo" : ""})`;
}

function listar(eventos: Evento[], agora: Date, max = 4): string {
  const mostrados = eventos.slice(0, max).map((e) => linha(e, agora));
  const resto = eventos.length - mostrados.length;
  return mostrados.join("\n") + (resto > 0 ? `\n…e mais ${resto}. Veja tudo na aba Feed.` : "");
}

/* ---------- Respostas sobre o app ---------- */

const SOBRE_APP: ReadonlyArray<{ padrao: RegExp; texto: string }> = [
  {
    padrao: /\b(190|193|emergencia|socorro|policia|bombeiro|samu)\b/,
    texto: "Em risco real, ligue 190 (polícia), 193 (bombeiros) ou 192 (SAMU). O Tô saindo avisa, mas não chama socorro.",
  },
  {
    padrao: /\b(reportar|reporte|reporto|avisar|denunciar|publicar|postar)\b/,
    texto:
      "Para reportar: toque em “Reportar”, escolha o tipo (ou deixe em branco), escreva o que viu e confira o local no mapa. O reporte entra como “não confirmado” e vira “confirmado” quando outras pessoas confirmam.",
  },
  {
    padrao: /\b(selo|selos|oficial|confirmad|nao confirmad|confianca|tracejad|confiavel)\b/,
    texto:
      "Cada ocorrência tem um selo de confiança:\n• Oficial: veio de órgão público (Alerta Rio).\n• Confirmado: veio de notícia ou foi confirmado por outras pessoas.\n• Não confirmado (borda tracejada): reporte de um usuário, ainda sem confirmação.\n• Exemplo: aviso fictício, só para demonstração.",
  },
  {
    padrao: /\b(fonte|fontes|de onde|origem|dados)\b/,
    texto:
      "As ocorrências vêm do Alerta Rio (chuva), do Fogo Cruzado (tiroteios), de notícias com link e de reportes de quem usa o app. Toda ocorrência mostra a fonte e o horário.",
  },
  {
    padrao: /\b(rota|como chegar|chegar|ir de|ir para|trajeto|caminho)\b/,
    texto:
      "No Mapa, toque em “Como chegar”, escolha origem e destino e o meio (carro, moto, bike ou a pé). A rota segue as ruas e mostra as ocorrências a até 500 m do caminho.",
  },
  {
    padrao: /\b(instalar|baixar|download|tela de inicio|app no celular)\b/,
    texto:
      "Para instalar: no Android (Chrome), toque em “Instalar” no cartão do mapa ou no menu ⋮ → Instalar app. No iPhone (Safari), toque em Compartilhar → Adicionar à Tela de Início.",
  },
  {
    padrao: /\b(expira|some|sumiu|quanto tempo|validade|dura)\b/,
    texto:
      "Cada ocorrência some sozinha depois de um tempo: trânsito e acidente em 2 h, tiroteio, assalto e transporte em 3 h, chuva e alagamento em 6 h, árvore caída em 24 h, luz queimada e buraco em 72 h. Notícias ficam até 24 h.",
  },
  {
    padrao: /\b(o que e|como funciona|para que serve|sobre o app|quem fez|tô saindo|to saindo)\b/,
    texto:
      "O Tô saindo mostra o que está acontecendo no Rio agora — tiroteio, trânsito, chuva, alagamento, árvore caída e mais — no mapa e no feed, sempre com fonte, horário e confiança. Também traça a rota de A até B e avisa o que tem no caminho.",
  },
];

/* ---------- Respondedor ---------- */

export function responder(pergunta: string, todos: readonly Evento[], agora: Date = new Date()): Resposta {
  const t = normalizar(pergunta);
  if (!t) return { texto: "Pode perguntar! Por exemplo: “Como está a Tijuca?”" };

  if (/^(oi|ola|bom dia|boa tarde|boa noite|e ai|opa|hey)\b/.test(t) && t.split(" ").length <= 3) {
    return { texto: "Oi! Eu respondo sobre o app e sobre as ocorrências do feed. Pergunte por um bairro, por um tipo (tiroteio, chuva, trânsito…) ou como usar o app." };
  }
  if (/\b(obrigad|valeu|brigad)/.test(t)) return { texto: "Por nada! Boa saída e se cuida." };

  const ativos = maisNovosPrimeiro(todos.filter((e) => estaAtivo(e, agora)));
  const bairro = bairroNaPergunta(t);
  const tipos = PALAVRAS_TIPO.filter((p) => p.padrao.test(t)).flatMap((p) => p.tipos);
  const categoria = tipos.length === 0 ? PALAVRAS_CATEGORIA.find((c) => c.padrao.test(t))?.categoria : undefined;
  const sobreFeed =
    bairro !== null ||
    tipos.length > 0 ||
    /\b(agora|hoje|acontecendo|ocorrencia|ocorrencias|novidade|novidades|ultim|recente|feed|noticia|noticias|quantas|quantos|alerta|alertas|perigo|seguro|segura|tranquil|resumo)/.test(t);

  // Perguntas sobre o app têm prioridade quando não citam bairro nem tipo de ocorrência.
  if (!bairro && tipos.length === 0) {
    const sobre = SOBRE_APP.find((s) => s.padrao.test(t));
    if (sobre) return { texto: sobre.texto };
  }

  if (!sobreFeed && !categoria) {
    return {
      texto:
        "Não entendi bem. Eu sei responder sobre as ocorrências do feed (por bairro ou por tipo) e sobre como usar o app. Tente um dos exemplos abaixo.",
      sugerir: true,
    };
  }

  let filtrados = ativos;
  if (bairro) filtrados = filtrados.filter((e) => normalizar(e.bairro) === normalizar(bairro.nome));
  if (tipos.length > 0) filtrados = filtrados.filter((e) => tipos.includes(e.tipo));
  else if (categoria) filtrados = filtrados.filter((e) => e.categoria === categoria);

  const onde = bairro ? ` em ${bairro.nome}` : " no Rio";
  const oQue =
    tipos.length > 0 ? tipos.map((x) => TIPOS[x].rotulo.toLowerCase()).join(" ou ") : categoria ? `ocorrência de ${categoria === "seguranca" ? "segurança" : categoria}` : "ocorrência";
  const perguntaSeguranca = /\b(seguro|segura|tranquil|perigo|perigoso|posso sair|posso ir)/.test(t);

  if (ativos.length === 0) {
    return { texto: "O feed está sem ocorrências ativas agora. Assim que algo for registrado, aparece no Mapa e no Feed com fonte e horário." };
  }

  if (filtrados.length === 0) {
    const aviso = perguntaSeguranca
      ? " Isso não garante que o lugar está seguro: só quer dizer que nada foi registrado. Fique atento e, em risco real, ligue 190."
      : "";
    return { texto: `Nenhuma ${oQue} registrada${onde} agora.${aviso}` };
  }

  const graves = filtrados.filter((e) => e.severidade >= 2).length;
  const cabeca =
    `${plural(filtrados.length, "ocorrência ativa", "ocorrências ativas")}${onde}` +
    (tipos.length > 0 || categoria ? ` (${oQue})` : "") +
    (graves > 0 ? `, ${plural(graves, "grave", "graves")}` : "") +
    ". As mais recentes:";
  const rodape = filtrados.some((e) => e.exemplo) ? "\n\nAvisos marcados como “exemplo” são fictícios." : "";
  return { texto: `${cabeca}\n${listar(filtrados, agora)}${rodape}`, eventos: filtrados.slice(0, 4) };
}
