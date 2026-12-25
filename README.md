# Tô saindo

Mapa colaborativo do estado do Rio de Janeiro (capital, Baixada, Niterói, interior e litoral) que mostra o que está acontecendo em cada cidade e bairro (tiroteio, assalto, trânsito, acidente, transporte, chuva, alagamento, árvore caída, luz queimada, buraco) e avisa a hora de sair de casa. Agentes de IA conferem os reportes das pessoas, planejam o trajeto do dia e respondem perguntas, sempre com fonte, horário e nível de confiança.

**Deploy:** https://to-saindo.vercel.app

**Aplicativo (celular):** https://to-saindo.vercel.app/celular

**Repositório:** https://github.com/jpedroferreira07/to-saindo

## Time

- **Nome do time:** 3 Builders
- **Integrantes:** Bernardo Paes Nemirovsky Borges, João Pedro Ferreira Afonso e Bernardo Ribeiro Eliziario
- **Trilha:** Aberta
- **Evento:** Builders Day Rio, 28/11/2026

## Problema

**Quem tem a dor:** quem mora ou circula no estado do Rio de Janeiro e precisa decidir se, quando e por onde sair: quem vai ao trabalho de carro, moto, bike, ônibus, BRT, metrô, VLT, trem ou barca.

**Como resolve hoje:** antes de sair, a pessoa abre vários apps (mapa, clima, tiroteios, notícias) e grupos de WhatsApp do bairro. A informação vem espalhada, sem horário e sem fonte, e boa parte é boato ou repetição. Zeladoria (árvore caída, luz queimada, buraco) quase nunca aparece em lugar nenhum.

**Quanto custa:** minutos todo dia juntando informação em vários lugares, atraso por não saber do problema no caminho e exposição a risco por agir em cima de boato. Os dados existem (o Fogo Cruzado registrou 236 ocorrências em 30 dias na região metropolitana, cerca de 8 por dia, e o Alerta Rio atualiza 33 estações de chuva a cada 15 minutos), mas ninguém junta tudo num lugar só e diz o quanto dá para confiar.

## Resumo da solução

Um app web (instalável no celular como PWA) com:

1. **Mapa e Feed** com as ocorrências ativas do estado do Rio de Janeiro, vindas de fontes oficiais (Alerta Rio na capital, Cemaden nas outras cidades, avisos do INMET, risco por município do Cemaden-RJ e interdições do Centro de Operações Rio), de dados reconhecidos (Fogo Cruzado), de jornais de todo o estado e de reportes das pessoas. Filtro por cidade (os 92 municípios), por bairro, por tipo e "perto de mim".
2. **Reportar:** qualquer pessoa marca no mapa o que viu. O reporte entra como "não confirmado" e o **agente de triagem** classifica, reescreve sem dados pessoais e decide publicar ou recusar.
3. **Como chegar:** rota de A até B pelas ruas, com as ocorrências a até 500 m do caminho.
4. **Seu trajeto de hoje:** a pessoa cria uma conta e cadastra rotas padrão (ex.: Casa → Trabalho, chegar às 8h, de segunda a sexta). Antes do horário, o **agente de rotas** analisa o caminho, compara alternativas e manda uma **notificação push** com a hora de sair, o caminho e o porquê.
5. **Assistente:** uma aba em que a pessoa pergunta ("como está a Tijuca agora?") e o **agente assistente** responde só com as ocorrências do feed, citando fonte e horário.

Regras que valem em tudo: toda ocorrência mostra fonte, horário e confiança (Oficial, Confirmado, Não confirmado ou Exemplo); ocorrências expiram (trânsito 2 h, tiroteio 3 h, chuva 6 h, árvore 24 h, luz e buraco 72 h; vindas de notícia, tiroteio, assalto e acidente duram 6 h, trânsito e alagamento 12 h); o app nunca rotula bairro ou comunidade como "perigoso", fala do evento, do local e do horário.

## Como testar (para o jurado)

**Sem login (2 minutos):**
1. Abra https://to-saindo.vercel.app e entre no app.
2. Na aba **Mapa**, escolha um bairro (ex.: Tijuca) ou toque em "perto de mim". Toque num balão para ver fonte, horário e confiança.
3. Abra a aba **Feed** e filtre por tipo.
4. Toque em **Como chegar**, informe origem e destino (ex.: "Maracanã" → "Centro") e veja a rota e a lista "No caminho".
5. Toque em **Reportar**, escolha "Árvore caída", escreva "Árvore caída bloqueando uma faixa" e confirme o local. O reporte aparece no mapa e no feed como "não confirmado". Quando o worker roda a triagem, o título, o tipo e a severidade são corrigidos pelo agente (ou o reporte sai do mapa, com o motivo, se for recusado). Teste também um texto ofensivo ou sem relação com a cidade para ver a recusa.
6. Na aba **Assistente**, pergunte "O que está acontecendo no Centro agora?".

**Com conta (rotina diária):**
1. Toque no ícone de pessoa e crie uma conta com e-mail e senha.
2. Informe nome e CEP (endereços de qualquer cidade do estado do Rio de Janeiro) e crie a rota Casa → Trabalho com a hora de chegada.
3. Permita as notificações quando o app pedir (no iPhone, só com o app instalado na tela inicial; no Android funciona direto no Chrome).
4. Na demo, o time força uma rodada do worker (`npm run worker:uma-vez`) e o celular recebe o push "Saia às 7h05 pela ..., porque ...". O mesmo texto aparece no cartão **Seu trajeto de hoje**.

Se for preciso, o acesso de demonstração é enviado aos jurados por canal privado.

> Os agentes rodam num worker numa máquina do time, ligado durante a avaliação (veja Arquitetura). Se o worker estiver desligado, o app continua funcionando: o reporte fica publicado como "não confirmado" e o assistente responde com uma resposta local.

## Arquitetura e abordagem

```
Navegador (Next.js, PWA)
  ├─ Mapa, Feed, Reportar, Como chegar, Assistente, Conta
  └─ Supabase Realtime: ocorrência nova aparece sem recarregar
        │
Rotas de API (Vercel)                     Fontes externas
  /api/ocorrencias  /api/reportes          Alerta Rio (chuva, XML)
  /api/rota         /api/geocodificar      Fogo Cruzado (API v2)
  /api/cep/[cep]    /api/coletar           Notícias (RSS)
  /api/assistente   /api/push/inscrever    OpenRouteService (rotas)
  /api/conta                               Nominatim / ViaCEP (endereço)
        │
Supabase (Postgres + Auth + Realtime, RLS em todas as tabelas)
  events, reports, confirmations, profiles, routes,
  push_subscriptions, recommendations, assistant_questions
        │
Worker (máquina do time, worker/index.ts)
  ├─ a cada 5 min: agente de rotas → recomendação → Web Push
  ├─ a cada 5 min: agente de triagem dos reportes pendentes
  └─ a cada 2,5 s: agente assistente responde a fila de perguntas
```

### Como os agentes atuam

Os três agentes rodam com o SDK do **pi** (`@earendil-works/pi-coding-agent`) e o modelo **Claude Haiku 5.5** (`claude-haiku-5-5`, configurável por `AGENTE_MODELO`). As ferramentas nativas do pi (ler arquivo, bash, editar) ficam **desligadas** (`noTools: "builtin"`): cada agente só chama as ferramentas que nós escrevemos, e toda saída passa por validação com zod antes de ir para o banco.

**1. Agente de rotas** (`worker/agente.ts`, `worker/rodada.ts`)
Recebe uma tarefa real: "avalie o trajeto de hoje e salve a recomendação". Ele decide os passos usando as ferramentas:
- `rotas_do_usuario`: a rota padrão, a hora de chegada e a rota mais rápida (OpenRouteService);
- `ocorrencias_no_caminho` e `chuva_no_caminho`: o que está ativo perto da rota;
- `calcular_rota`: se achar ocorrência grave (severidade 2 ou 3), calcula uma alternativa evitando esses pontos (`avoid_polygons`) e compara;
- `salvar_recomendacao`: grava a escolha, a folga e um resumo de até 280 caracteres.

O servidor revisa o que o agente entrega: os números (hora de sair, duração, caminho) são calculados pelo sistema e não pelo modelo; se o resumo citar uma hora diferente da calculada, uma ocorrência que não está no caminho ou uma referência interna, a ferramenta devolve o erro e o agente corrige. Há limite de 8 chamadas de ferramenta, 2 rotas alternativas e 20 s por rodada. Se surgir ocorrência grave nova depois do aviso, ele reavalia uma vez e manda "Mudou: ...". O agente nunca recebe o nome nem as coordenadas da pessoa, só referências ("r1", "r2").

**Plano B por regra** (`worker/regra.ts`): se o agente falhar, estourar o tempo ou o login for bloqueado, o worker escolhe a rota mais rápida que evita ocorrências graves num raio de 500 m, com folga fixa, e o push sai do mesmo jeito. A recomendação grava quem a gerou (`agente` ou `regra`).

**2. Agente de triagem** (`worker/triagem.ts`)
A rota `/api/reportes` aplica as regras fixas (texto de 5 a 280 caracteres, ponto dentro do estado do Rio de Janeiro, limite de 5 reportes por aparelho a cada 10 min e por IP, junção de reportes iguais a até ~300 m nas últimas 2 h) e publica o reporte como "não confirmado", com título neutro e **sem o texto livre**. O agente de triagem lê os pendentes e decide `publicar` ou `recusar`: corrige o tipo, escreve um título neutro, reescreve a descrição removendo nomes, placas, telefones e qualquer descrição física de suspeito, e dá a severidade. Recusa ofensa, spam, piada ou acusação a pessoa identificável, com um motivo educado. Só depois da triagem a descrição aparece no app.

**3. Agente assistente** (`worker/assistente.ts`)
Responde perguntas da aba Assistente usando só as ocorrências ativas do feed como contexto. Nunca diz que um lugar é seguro, avisa quando a ocorrência é de exemplo e entrega a resposta por uma ferramenta (`enviar_resposta`). Pergunta sem resposta em 2 minutos cai na resposta local do app.

**Proteção contra injeção:** texto de reporte, pergunta e campos das fontes entram no prompt marcados como dados de terceiros, e o prompt manda ignorar qualquer instrução dentro deles.

### Onde entra a decisão humana

- A **pessoa** decide o que reportar e onde; dois reportes independentes do mesmo evento viram "confirmado".
- A **pessoa** decide se sai e por onde: o agente recomenda hora e caminho, explica o porquê e diz que o tempo não inclui trânsito em tempo real.
- O selo de confiança e a fonte ficam sempre visíveis, para a pessoa julgar o quanto confiar.
- O **time** acompanha os logs do worker (decisões, recusas, falhas e consumo de tokens) e pode forçar ou repetir uma rodada.

### Segurança e privacidade

- RLS ligado em todas as tabelas: `events` só tem leitura pública das ocorrências ativas; `reports` nunca é lido pelo navegador; perfil, rotas e inscrições de push só podem ser lidos e alterados pelo próprio dono (`auth.uid()`).
- Chaves (Supabase service role, OpenRouteService, Fogo Cruzado, VAPID privada) ficam só no servidor e no worker. No navegador, só a URL e a chave pública do Supabase.
- Toda entrada de API é validada com zod; endereço e CEP restritos ao estado do Rio de Janeiro.
- Conta por e-mail e senha no Supabase Auth (a senha não passa pelo nosso código). Sem CPF nem documento. "Apagar minha conta" remove perfil, rotas, inscrições e a conta (`DELETE /api/conta`).

### Stack

Next.js 16 (App Router), React 19, TypeScript, MapLibre GL com estilo do OpenFreeMap, GSAP, Supabase (Postgres, Auth, Realtime), Web Push com VAPID, zod, pi SDK com Claude, Vitest. Deploy na Vercel.

## Como a IA foi usada para construir

Cada integrante trabalhou com um assistente de código (Claude Code) na sua parte: dados e coletores, agente e rotas, e front-end. Os planos do dia (`docs/PLANO-APP.md`) foram escritos como especificação para os assistentes: contratos de rota, tabelas, regras de texto e testes mínimos. Toda mudança passou por lint, typecheck e testes antes do commit, e os prompts e ferramentas dos agentes foram ajustados a partir de rodadas reais (por exemplo, a checagem de hora do resumo nasceu de um teste em que o modelo errou a conta).

## O que veio pronto (não feito no dia)

**Bibliotecas e serviços:** Next.js, React, MapLibre GL, OpenFreeMap (estilo do mapa, © OpenStreetMap contributors), Supabase, `@earendil-works/pi-coding-agent` (SDK do pi), Claude (Anthropic), `typebox`, `zod`, `web-push`, `gsap`, `qrcode`, Vitest, ESLint, Remotion (vídeo da demo).

**Dados e APIs públicas:** Alerta Rio (chuva na capital, `Chuvas.xml`), Cemaden (chuva nas outras cidades, estações pluviométricas do estado), INMET (avisos meteorológicos), Cemaden-RJ/Defesa Civil (risco de deslizamento e hidrológico por município), Centro de Operações Rio (interdições, estágio e nível de calor da capital), Fogo Cruzado (API v2, com conta, estado inteiro), RSS de jornais regionais (O São Gonçalo, O Fluminense, Enfoco, G1 Região Serrana e Região dos Lagos, Tribuna de Petrópolis, RC24h, Diário do Vale, Terceira Via), buscas do Google Notícias por região e Agência Brasil, IBGE (municípios e malha), OpenRouteService (rotas), Nominatim/OpenStreetMap (endereços), ViaCEP (CEP), Data.Rio (bairros).

**Preparado antes do evento, sem código:** ideia, pesquisa e teste das fontes de dados, direção visual e escolha dos sons de transporte (arquivos com licença livre em `public/sons/`). Todo o código, os prompts e as migrações do banco foram feitos em 28/11.

## Como rodar localmente

Requisitos: Node.js 20 ou mais novo e um projeto no Supabase.

```bash
npm install
cp .env.example .env.local   # preencha as variáveis (nenhuma chave entra no Git)
```

Aplique as migrações de `supabase/migrations/` no seu projeto Supabase (em ordem). Depois:

```bash
npm run dev          # app em http://localhost:3000
```

**Worker dos agentes** (roda fora da Vercel):

```bash
npx pi               # uma vez: /login e escolha Anthropic (o login fica em ~/.pi/agent/auth.json)
npm run worker       # rodada a cada 5 min + assistente a cada 2,5 s, até Ctrl+C
npm run worker:uma-vez   # uma rodada forçada (demo), ignora dia e janela de horário
```

Para usar uma chave da Claude API em vez do login, defina `AGENTE_AUTH=chave` e `ANTHROPIC_API_KEY` no `.env.local`.

**Verificação:**

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

Sem Supabase configurado, ou com o servidor fora do ar, o app diz que está sem conexão e mostra a última lista real guardada no aparelho, com a hora dela. Ocorrência fictícia nunca aparece no lugar de dado real.

## Estrutura

```
src/app/            páginas (app, versão /celular) e rotas de API
src/components/     mapa, feed, reporte, rota, conta, assistente
src/lib/            tipos de ocorrência, bairros, geometria, coletores, servidor
worker/             agentes (rotas, triagem, assistente), push, plano B, testes
supabase/migrations tabelas, RLS e Realtime
public/             PWA (manifest, service worker), ícones, sons, fundos
docs/               plano, fontes de dados, Fogo Cruzado, direção visual
```

## Documentação

- [docs/PLANO-APP.md](docs/PLANO-APP.md): plano do app (telas, agentes, dados, contratos das rotas).
- [docs/FONTES.md](docs/FONTES.md): fontes de dados, endereços e testes.
- [docs/FOGOCRUZADO.md](docs/FOGOCRUZADO.md): como a API de tiroteios entra no projeto.
- [docs/EVENTOS-EXEMPLO.md](docs/EVENTOS-EXEMPLO.md): eventos fictícios da demo, sempre marcados como exemplo.

## Vídeo de apresentação

Em pouco mais de 1 minuto, com narração e legenda, o vídeo mostra como uma pessoa usa o app: mapa, feed, rota, reporte e assistente.

[![Capa do vídeo de demonstração do Tô saindo: rota da Barra ao Centro com uma ocorrência no caminho](docs/video/capa.jpg)](https://cdn.jsdelivr.net/gh/jpedroferreira07/to-saindo@main/docs/video/to-saindo-demo.mp4)

- ▶️ [Assistir ao vídeo](https://cdn.jsdelivr.net/gh/jpedroferreira07/to-saindo@main/docs/video/to-saindo-demo.mp4) (toca direto no navegador; o GitHub não reproduz MP4 na página do arquivo)
- ⬇️ [Baixar o vídeo em MP4](docs/video/to-saindo-demo.mp4?raw=true) (8,6 MB, 1920×1080)
- 💬 [Baixar a legenda em WebVTT](docs/video/to-saindo-demo.vtt?raw=true) (português do Brasil)

## Atribuições

Mapa © OpenStreetMap contributors, estilo OpenFreeMap. Dados de chuva: Alerta Rio (Prefeitura do Rio) e Cemaden. Avisos de tempo: INMET. Risco por município: Cemaden-RJ (Defesa Civil do Estado). Interdições, estágio e calor: Centro de Operações Rio (COR). Dados de tiroteios: Instituto Fogo Cruzado. Sons de transporte com licença livre em `public/sons/`.
