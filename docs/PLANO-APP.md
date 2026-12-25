# Tô saindo · Plano do app (versão 3, Builders Day 28/11/2026)

> **Leia este arquivo inteiro antes de escrever qualquer código.** Ele substitui o plano anterior (avisos por WhatsApp/Telegram e cena 3D). Quando este arquivo e outro documento de `docs/` discordarem, **este vale**. `docs/FONTES.md` continua valendo para as URLs e os testes das fontes.

> **Versão 3.1 (28/11, 12h35):** entrou a **rotina diária Casa → Trabalho** com conta (e-mail e senha), rotas padrão, agente que decide horário e caminho e **notificação push**. O agente roda pelo **PiAgent com a assinatura do Claude** (decisão do time). Tudo isso está na **seção 14**, que vale mais que as seções anteriores onde houver conflito.

---

## 1. O que mudou (depois da conversa com o mentor)

| Antes | Agora |
|---|---|
| A conversa no WhatsApp/Telegram era o produto | **O app web é o produto.** Sem bot, sem WhatsApp, sem Telegram |
| Site de entrada com cena 3D | **App com 2 abas: Mapa e Feed**, visão de cima como Google Maps ou Waze |
| Só fontes oficiais e notícias | Fontes oficiais + notícias + **reportes dos usuários**, com triagem por agente de IA |
| Zeladoria fora do escopo | **Zeladoria entra**: árvore caída, luz queimada |
| Rota alternativa por link | **Navegação de A até B dentro do app**, com as ocorrências do caminho |

Continua igual: **só a cidade do Rio de Janeiro**, toda ocorrência com **fonte, horário e confiança**, e **nunca rotular bairro ou comunidade como perigoso** (falamos de eventos datados que expiram).

---

## 2. O produto em uma frase

Um mapa colaborativo do Rio que mostra, em tempo real, o que está acontecendo em cada bairro (árvore caída, luz queimada, trânsito, assalto, tiroteio, chuva) e deixa qualquer pessoa reportar o que viu, com um agente de IA que confere, classifica e junta os reportes antes de publicar.

**Para quem:** quem mora ou circula no Rio e quer saber como está o bairro ou o caminho antes de sair.
**Próximo passo (só no pitch, não construir hoje):** visão agregada para a Secretaria de Segurança e a Prefeitura (onde há mais ocorrências por tipo e período). Ver seção 12.

---

## 3. Escopo de hoje

### Mínimo funcional (pronto até 15:00, senão corta)
1. **Aba Mapa**: mapa do Rio (limitado à cidade), busca no topo, escolha de bairro, balões de ocorrência com ícone por tipo, atualização em tempo real.
2. **Navegação A → B**: duas buscas (origem e destino), rota desenhada no mapa e lista das ocorrências perto da rota.
3. **Aba Feed**: lista de alertas em texto, mais novos primeiro, com filtro por tipo e por bairro.
4. **Reportar**: botão fixo que abre o formulário (tipo, ponto no mapa, descrição curta); o agente faz a triagem e o reporte aparece no mapa e no feed.
5. **Dados reais** de pelo menos 2 fontes (Alerta Rio e Fogo Cruzado) + reportes. Plano B: eventos de exemplo rotulados como exemplo.

### Extras (só se sobrar tempo, nesta ordem)
1. "Eu também vi" num reporte (confirmação por outros usuários).
2. Notícias do G1 classificadas e geolocalizadas pelo agente.
3. Resumo do bairro gerado pelo agente no topo do feed ("Agora na Tijuca: 2 ocorrências de trânsito, chuva moderada").
4. Modo de transporte na navegação (carro, bike, a pé).

### Fora de hoje (decidido)
Foto no reporte, WhatsApp e Telegram, app nativo, mapa de calor, painel da Secretaria, CPF. (Login e notificação push **entraram** na versão 3.1: ver seção 14.)

---

## 4. Telas e fluxos

### 4.1 Estrutura geral (mobile first)
- Barra de abas embaixo no celular (no topo no desktop): **Mapa** | **Feed**.
- Botão flutuante **"Reportar"** visível nas duas abas.
- Seletor de bairro compartilhado entre as abas: escolher Tijuca no mapa já filtra o feed por Tijuca (estado global, guardado na URL `?bairro=tijuca` para dar para compartilhar).

### 4.2 Aba Mapa
- **Mapa**: visão de cima, ruas legíveis, centralizado no Rio. **Limitado à cidade**: `maxBounds` aproximado `[[-43.80, -23.09], [-43.09, -22.74]]` (lng, lat) e zoom mínimo ~10.
- **Busca no topo**: campo único que aceita bairro, endereço ou ponto conhecido ("Maracanã"). Primeiro procura na lista local de bairros (`src/lib/bairros.ts`), depois no geocodificador (rota `/api/geocodificar`), sempre restrito ao Rio. Resultado: o mapa voa até o lugar.
- **Escolha de bairro**: pela busca, por uma lista de bairros ou pelo botão "Usar minha localização" (só com permissão; se negar, segue sem). Com bairro escolhido, o mapa mostra os balões daquele bairro e um resumo curto ("5 ocorrências ativas").
- **Balões**: um por ocorrência ativa, com o ícone do tipo (seção 6). Clique abre um cartão: título, tipo, bairro, "registrado às 14h05", fonte, confiança, link da fonte quando houver. Muitos balões juntos viram um grupo com o número (cluster).
- **Tempo real**: ocorrência nova aparece sem recarregar (seção 8.3), com uma animação curta; some sozinha quando expira.
- **Navegação A → B**: botão "Como chegar" abre a segunda busca (origem e destino; origem pode ser "minha localização"). Mostra a rota desenhada, distância e tempo estimado (sem trânsito em tempo real, dizer isso na tela) e a lista "No caminho: 2 ocorrências" com as que estão a até ~500 m da rota. Sem rota alternativa automática hoje.

### 4.3 Aba Feed
- Lista de cartões em forma de alerta, mais novos primeiro. Cada cartão: ícone, título, bairro, há quanto tempo e a hora exata, fonte, selo de confiança, botão "Ver no mapa".
- **Filtros**: chips por tipo (seleção múltipla) e seletor de bairro. Filtros também ficam na URL.
- Item novo em tempo real: aviso "3 novos alertas" no topo, sem pular a lista enquanto a pessoa lê.
- Estado vazio honesto: "Nenhuma ocorrência ativa na Tijuca agora." Erro de rede: mensagem e botão "Tentar de novo".

### 4.4 Reportar
1. **Tipo**: grade de ícones (seção 6). Opcional: dá para pular e o agente deduz pelo texto.
2. **Local**: alfinete no centro do mapa que a pessoa arrasta; começa na localização dela ou no bairro escolhido. Fora do Rio, o botão de enviar fica bloqueado com a explicação.
3. **Descrição**: até 280 caracteres. Dica no campo: "O que você viu e onde? Não escreva nomes, placas ou descrição de pessoas."
4. **Enviar** → `POST /api/reportes` → o agente faz a triagem (seção 7) → resposta na tela:
   - "Publicado como não confirmado. Obrigado!"
   - "Já tinha um reporte disso aqui perto. Contamos o seu como confirmação."
   - "Não publicamos: <motivo curto>." (sem expor regra interna)

---

## 5. Stack e o que já existe no repositório

- **Next.js 16 (App Router) + React 19 + TypeScript**, deploy na Vercel. Já instalado.
- **Mapa: MapLibre GL JS** com estilo vetorial gratuito do **OpenFreeMap** (sem chave). Leaflet é o plano B se o MapLibre travar. Mostrar "© OpenStreetMap contributors" e "OpenFreeMap".
- **Banco e tempo real: Supabase** (Postgres + Realtime), região São Paulo, plano grátis.
- **Agente: Claude via pi, com o login da assinatura (sem chave de API)**. `claude-haiku-5-5` para triagem e classificação (rápido e barato); `claude-sonnet-5-5` só para o resumo do bairro, se entrar.
- **Rotas: OpenRouteService** (`https://api.heigit.org/openrouteservice/v2/directions/...`, chave já existe). **Endereços: Nominatim** com `viewbox` + `bounded=1`, máximo 1 requisição por segundo, cache, chamado só pelo servidor.
- **Geometria: turf.js** (ponto no bairro, distância até a rota).
- **Validação: zod** em toda entrada de rota de API e em toda saída do agente.
- **Testes: vitest** (já configurado; `npm test`).

Bibliotecas a instalar: `maplibre-gl`, `@supabase/supabase-js`, `@turf/turf`, `zod`. **Ler a documentação atual de cada uma antes de usar** (as APIs mudam entre versões).

### Reaproveitar (não reescrever)
- `src/lib/eventos.ts`: tipo `Evento`, `estaAtivo`, `horaDoRio`, `eventosExemplo` (plano B), `lerLinhaDoBanco` (validação). **Estender** com os tipos novos da seção 6.
- `src/lib/bairros.ts`: `BAIRROS`, `normalizar`, `resolverBairro`, `posicaoDoBairro`.
- `src/lib/trajeto.ts` e `src/lib/geo.ts`: lógica de "evento perto do trajeto" (adaptar para a linha da rota real do ORS).
- `src/components/icones.tsx`: `IconeCategoria`, `IconeConfianca`, `IconePin` (adicionar os ícones novos no mesmo estilo).
- `docs/design/DIRECAO-VISUAL.md`: cores e fontes continuam (cores B, Doto + Sora). A cena 3D, os sons e o `Letreiro` saem do caminho principal.

---

## 6. Tipos de ocorrência e ícones

Cada tipo tem **ícone próprio + cor da categoria + rótulo em texto**. Nunca indicar tipo ou confiança só pela cor.

| Categoria (cor) | Tipo (`tipo`) | Ícone sugerido | Expira em | Fontes |
|---|---|---|---|---|
| Segurança | `tiroteio` | alvo / disparo | 3 h | Fogo Cruzado, usuário |
| Segurança | `assalto` | bolsa / mão | 3 h | usuário |
| Mobilidade | `transito` | carro com fila | 2 h | notícia, usuário |
| Mobilidade | `acidente` | carro batido / triângulo | 2 h | notícia, usuário |
| Mobilidade | `transporte` | ônibus / trem | 3 h | operadoras, notícia, usuário |
| Clima | `chuva` | nuvem com gotas | 6 h | Alerta Rio |
| Clima | `alagamento` | ondas | 6 h | notícia, usuário |
| Zeladoria | `arvore_caida` | árvore tombada | 24 h | usuário |
| Zeladoria | `luz_queimada` | poste / lâmpada apagada | 72 h | usuário |
| Zeladoria | `buraco` | buraco na pista | 72 h | usuário |
| Geral | `outro` | balão com "!" | 6 h | usuário |

A validade conta a partir da **hora do ocorrido**. Evento expirado some do mapa e do feed.

**Confiança** (selo com ícone + texto):
- `oficial`: veio de fonte oficial (Alerta Rio, operadora).
- `confirmado`: fonte jornalística ou de dados reconhecida (Fogo Cruzado, G1) ou **2+ reportes independentes** do mesmo evento.
- `relato`: um reporte isolado. Rótulo na tela: **"não confirmado"**.

---

## 7. O agente de IA (fluxo agêntico, 20% da nota)

O agente é o que torna o mapa colaborativo confiável. Ele roda **no servidor**, nunca no navegador.

### 7.1 Triagem de reporte (obrigatório)
Entrada: texto do usuário, tipo escolhido (ou vazio), lat/lng, horário.
Ferramentas (tool use) que o agente pode chamar:
- `bairro_do_ponto(lat, lng)` → nome do bairro (turf + polígonos do Data.Rio, ou bairro mais próximo da lista local).
- `ocorrencias_proximas(lat, lng, raio_m, tipo, desde)` → eventos ativos parecidos, para detectar duplicata.

Saída **estruturada e validada com zod**:
```json
{
  "decisao": "publicar | juntar | recusar",
  "tipo": "arvore_caida",
  "titulo": "Árvore caída bloqueando uma faixa",
  "severidade": 1,
  "evento_existente_id": null,
  "motivo": "texto curto para o usuário, só quando recusar"
}
```
Regras do prompt:
1. `recusar` quando: ofensa, spam, piada, fora do Rio, sem relação com a cidade, ou acusação a pessoa identificável.
2. **Remover dados pessoais** do título: nomes, placas, telefones, e **nenhuma descrição física de suspeito** (cor de pele, roupa, idade) em assalto ou tiroteio. Isso evita estigma e perfilamento.
3. Título neutro, curto, sem sensacionalismo, sem dizer "área perigosa".
4. `juntar` quando há ocorrência ativa do mesmo tipo a até ~300 m nas últimas 2 h: soma uma confirmação; com 2+ reportes vira `confirmado`.
5. Na dúvida entre publicar e recusar, publica como `relato` (não confirmado).
6. Se a API do Claude falhar ou passar de ~8 s: salvar o reporte como `pendente`, publicar como `relato` com o tipo escolhido pelo usuário e título genérico do tipo (sem o texto livre), e registrar o erro. O app não pode travar por causa do agente.

### 7.2 Classificação de notícias (extra 2)
Coletor lê o RSS do G1 Rio a cada 10 min → o agente decide se é ocorrência na cidade, extrai tipo, bairro ou via, e devolve lat/lng aproximado (via geocodificador) → evento `confirmado` com link da notícia. Notícia que não é ocorrência é descartada.

### 7.3 Resumo do bairro (extra 3)
Sonnet recebe as ocorrências ativas de um bairro e escreve 1 ou 2 frases factuais, citando fonte e horário. Cache de 5 min por bairro para não gastar.

### Custos
Limite de gasto configurado no console da API para o dia. Triagem com Haiku, `max_tokens` baixo, sem histórico de conversa.

---

## 8. Dados

### 8.1 Tabelas (Supabase)
**events** (o que aparece no mapa e no feed):
`id uuid`, `tipo text`, `categoria text`, `titulo text`, `descricao text null`, `lat float8`, `lng float8`, `bairro text`, `inicio timestamptz` (hora do ocorrido), `expira_em timestamptz`, `fonte text` ("Alerta Rio", "Fogo Cruzado", "G1 Rio", "Usuários"), `url text null`, `origem text` (`oficial` | `noticia` | `usuario`), `confianca text` (`oficial` | `confirmado` | `relato`), `severidade int` (1 a 3), `confirmacoes int default 1`, `id_externo text null` (id na fonte, para não duplicar), `exemplo bool default false`, `criado_em timestamptz default now()`.
Índices: `(expira_em)`, `(bairro, expira_em)`, único em `(fonte, id_externo)`.

**reports** (entrada bruta dos usuários, nunca lida pelo navegador):
`id uuid`, `texto text`, `tipo_sugerido text null`, `lat`, `lng`, `dispositivo_hash text` (hash de um id aleatório guardado no localStorage), `status text` (`pendente` | `publicado` | `juntado` | `recusado`), `event_id uuid null`, `motivo text null`, `criado_em`.

### 8.2 Segurança (RLS)
- RLS ligado nas duas tabelas.
- `events`: leitura pública só de linhas com `expira_em > now()`. Nenhuma escrita pelo navegador.
- `reports`: nenhum acesso pelo navegador. Só o servidor, com a chave de serviço.
- Chave de serviço do Supabase, chave da Claude API, chave do ORS e senha do Fogo Cruzado: **só em variáveis de ambiente do servidor**. No navegador, só a URL do Supabase e a chave pública (anon). Atualizar o `.env.example` com os nomes (sem valores).

### 8.3 Tempo real
O navegador assina **Supabase Realtime** (`postgres_changes` na tabela `events`, eventos INSERT e UPDATE). Plano B se o Realtime falhar: recarregar `/api/ocorrencias` a cada 30 s.

### 8.4 Coletores
Rota `/api/coletar` (protegida por um segredo no cabeçalho) que busca as fontes e grava em `events` sem duplicar (`fonte` + `id_externo`). Chamada a cada 5 a 10 min pelo Vercel Cron ou, na demo, por um notebook. Alerta Rio: só estações com chuva acima de "fraca" viram evento. Fogo Cruzado: só a cidade do Rio. Detalhes e URLs em `docs/FONTES.md` e `docs/FOGOCRUZADO.md`.

---

## 9. Contratos das rotas de API

Todas validam a entrada com zod e respondem JSON. Erro: `{ "erro": "mensagem curta" }` com o status HTTP certo.

| Rota | Entrada | Saída |
|---|---|---|
| `GET /api/ocorrencias?bairro=&tipos=a,b&bbox=` | filtros opcionais | `Evento[]` ativos, mais novos primeiro (máx. 300) |
| `POST /api/reportes` | `{ texto, tipo?, lat, lng, dispositivo }` | `{ decisao, evento?, motivo? }` |
| `POST /api/reportes/:id/confirmar` (extra) | `{ dispositivo }` | `{ confirmacoes, confianca }` |
| `GET /api/geocodificar?q=` | texto (2 a 120 caracteres) | `[{ nome, lat, lng, bairro? }]` só dentro do Rio |
| `POST /api/rota` | `{ origem: [lng,lat], destino: [lng,lat], modo? }` | `{ geometria (GeoJSON LineString), distancia_m, duracao_s, ocorrencias: Evento[] }` |
| `POST /api/coletar` | cabeçalho `x-segredo` | `{ inseridos, ignorados, erros }` |
| `GET /api/bairros/:nome/resumo` (extra) | nome do bairro | `{ texto, gerado_em }` |

**Proteção contra abuso** em `/api/reportes`: máximo 5 reportes por dispositivo a cada 10 min e por IP; texto de 5 a 280 caracteres; lat/lng dentro do Rio; o mesmo dispositivo não confirma o próprio reporte nem confirma duas vezes.

---

## 10. Divisão do time e horário

São 3 pessoas, cada uma com seu assistente de IA. Cada pessoa só mexe nas pastas dela; o que for compartilhado (tipos em `src/lib/eventos.ts`) muda só com aviso no grupo.

| Pessoa | Responsável por | Pastas |
|---|---|---|
| **1. Dados** | Supabase (tabelas, RLS, Realtime), coletores (Alerta Rio, Fogo Cruzado, G1), `/api/ocorrencias`, `/api/coletar`, cron | `src/app/api/ocorrencias`, `src/app/api/coletar`, `src/lib/coletores/`, `supabase/` |
| **2. Agente e rotas** | Triagem de reportes, classificação de notícias, `/api/reportes`, `/api/geocodificar`, `/api/rota`, testes do agente | `src/app/api/reportes`, `src/app/api/geocodificar`, `src/app/api/rota`, `src/lib/agente/` |
| **3. Front (Bernardo)** | Abas, mapa, busca, balões, navegação, feed, formulário de reporte, acessibilidade, deploy | `src/app/(app)/`, `src/components/` |

**Enquanto a API não existir, o front usa `eventosExemplo()`** e respostas falsas com o mesmo formato dos contratos da seção 9. Ninguém espera ninguém.

| Horário | Marco |
|---|---|
| até 11:30 | Ler este plano; instalar bibliotecas; criar o projeto no Supabase e as tabelas; `.env.example` atualizado |
| 11:30 a 12:30 | Cada um no seu bloco, com dados de exemplo |
| **12:30** | **Integração 1**: front lendo `/api/ocorrencias` real; reporte chegando no banco |
| 12:30 a 15:00 | Triagem pelo agente, Realtime, navegação A → B, filtros do feed |
| **15:00** | **Integração 2 e corte**: o que não funciona sai. Só correção de bug daqui em diante |
| 15:00 a 16:00 | Testes dos fluxos, deploy na Vercel, README com prints e atribuições |
| 16:00 a 16:30 | Ensaio da demo |
| **17:30** | **Prazo duro: nenhum commit depois disso** (desclassifica). Último push seguro ~17:20 |

---

## 11. Regras de qualidade (valem para todo código)

- **Nunca** subir chave, senha ou `.env` para o Git. O repositório é público.
- Commits pequenos, em português, no formato `feat(escopo): mensagem`. Cada um mexe só nas suas pastas.
- Antes de commitar: `npm run lint`, `npm run typecheck` e `npm test` limpos. Antes do deploy: `npm run build`.
- **Testes mínimos** (vitest): validação da saída do agente (zod), expiração por tipo, deduplicação de reporte (~300 m / 2 h), "evento perto da rota" (~500 m), limite do Rio.
- Toda entrada de usuário e toda resposta de API externa é **não confiável**: validar antes de usar.
- Tratamento de erro em toda chamada externa (ORS, Nominatim, Claude, fontes), com mensagem útil na tela e plano B.
- **Acessibilidade (WCAG 2.1 AA)**: contraste, navegação por teclado nas abas, filtros e formulário; ícones com texto alternativo; **o feed é a alternativa acessível ao mapa**; foco visível; botão de reportar com rótulo.
- Horários sempre no fuso do Rio (`America/Sao_Paulo`), formato "registrado às 14h05". Nunca escrever "acontecendo agora" para dado que pode ter atraso (Fogo Cruzado).
- Dado de exemplo sempre marcado como exemplo na tela.
- **Linguagem**: falar do evento, do local e do horário. Nunca "bairro perigoso", "área de risco", "evite a comunidade X".

---

## 12. Pitch (o que contar aos jurados)

1. **Problema**: no Rio, para saber se dá para sair, a pessoa abre 4 apps e 2 grupos de WhatsApp, e metade é boato.
2. **Demo**: escolher um bairro → ver os balões → abrir o feed filtrado → traçar uma rota e ver as ocorrências do caminho → reportar uma árvore caída pelo celular do jurado → o balão aparece no telão em tempo real, já classificado pelo agente.
3. **Diferencial**: o agente de IA confere cada reporte (tipo, bairro, duplicata, dados pessoais) e mostra fonte, horário e confiança em tudo. Colaborativo sem virar boato.
4. **Impacto e próximo passo**: os mesmos dados, agregados por tipo e período, viram um painel para a Secretaria de Segurança e a Prefeitura (onde falta iluminação, onde caem mais árvores, onde há mais ocorrências), sem mancha permanente sobre comunidades.
5. **Honestidade**: dizer quais fontes estão ao vivo e quais dados são de exemplo.

---

## 13. Checklist de pronto

- [ ] Mapa limitado ao Rio, com busca e escolha de bairro
- [ ] Balões com ícone por tipo e cartão com fonte, horário e confiança
- [ ] Ocorrência nova aparece sem recarregar
- [ ] Navegação A → B com a rota e as ocorrências do caminho
- [ ] Feed com filtro por tipo e por bairro
- [ ] Reporte de ponta a ponta com triagem do agente (publicar, juntar, recusar)
- [ ] Plano B do agente e das fontes funcionando
- [ ] RLS ligado e nenhuma chave no navegador ou no Git
- [ ] Lint, typecheck, testes e build limpos
- [ ] Deploy na Vercel e README com prints e atribuições

---

## 14. Rotina diária: conta, rotas padrão e aviso de saída (versão 3.1)

### 14.1 O que é
A pessoa cria uma conta, informa onde mora e cadastra rotas padrão (ex.: **Casa → Trabalho, chegar às 8h, de segunda a sexta**). Todo dia, antes do horário, **o agente analisa o trajeto** (tempo da rota, ocorrências ativas no caminho, chuva) e manda uma **notificação push**: a hora de sair, qual caminho pegar e um resumo curto do porquê.

Exemplo: *"Saia às 7h05 pela Linha Amarela. A Av. Brasil tem acidente registrado às 6h40 perto de Bonsucesso (G1) e chuva moderada na Penha (Alerta Rio, 6h50). A Linha Amarela leva 38 min sem trânsito; deixei 15 min de folga."*

### 14.2 Cadastro e conta
- **Conta: e-mail e senha pelo Supabase Auth.** A senha nunca passa pelo nosso código nem fica nas nossas tabelas (o Supabase guarda só o hash). Para a demo: desligar a confirmação por e-mail em Authentication → Providers → Email, ou usar contas criadas antes.
- **Perfil (onboarding em conversa com o agente, depois do cadastro):** nome, CEP e complemento/número da moradia. O CEP vira endereço pelo **ViaCEP** (`https://viacep.com.br/ws/<cep>/json/`, sem chave) e o endereço vira coordenada pelo `/api/geocodificar` (Nominatim). Fora da cidade do Rio: avisar e não salvar.
- **Não pedir CPF** (decidido). Nada de documento, cartão ou dado de saúde.
- **Rotas padrão** são criadas dentro do app: nome, origem (Casa ou outro endereço), destino, **hora de chegada**, dias da semana e meio (carro, moto, bike, a pé). A primeira, Casa → Trabalho, é sugerida no fim do onboarding.
- LGPD: tela curta de privacidade (o que guardamos e por quê) e **"Apagar minha conta"**, que remove perfil, rotas, inscrições de push e a conta no Auth.

### 14.3 Agente (PiAgent com a assinatura do Claude)
- **Decisão do time:** o agente do app roda pelo **PiAgent usando a assinatura do Claude**. Riscos aceitos e que todo mundo precisa conhecer: a assinatura é para uso pessoal, então esse uso pode contrariar os termos da Anthropic e ser bloqueado; o login da assinatura **não roda na Vercel**. Por isso o agente roda num **worker numa máquina do time**, ligada durante a demo, e **não** dentro das rotas da Vercel.
- **Plano B obrigatório:** se o PiAgent falhar ou for bloqueado, o worker monta o aviso por regra fixa (rota mais rápida que evita ocorrências de severidade 2+ num raio de 500 m, com folga fixa) e o texto vem de um modelo pronto. O push sai do mesmo jeito.
- **Ferramentas do agente** (o worker as expõe ao PiAgent): `rotas_do_usuario(user_id)`, `calcular_rota(origem, destino, modo, evitar?)` (ORS com `avoid_polygons`), `ocorrencias_no_caminho(geometria, raio_m)`, `chuva_no_caminho(geometria)`, `salvar_recomendacao(...)`.
- **Saída validada com zod:**
```json
{
  "rota_id": "uuid",
  "sair_as": "2026-11-29T07:05:00-03:00",
  "caminho": "Linha Amarela",
  "duracao_min": 38,
  "folga_min": 15,
  "resumo": "até 280 caracteres, citando fonte e horário de cada ocorrência",
  "ocorrencias_consideradas": ["uuid", "uuid"]
}
```
- Regras de texto: as mesmas da seção 7 e da seção 11 (fonte, horário e confiança em tudo; nunca "bairro perigoso"; sem dado, dizer que não tem). O tempo do ORS é **sem trânsito em tempo real**: dizer isso e por isso somar folga.

### 14.4 Quando roda e como avisa
- O worker roda **a cada 5 min**. Para cada rota ativa do dia, quando faltam **60 min** para o horário estimado de saída, gera a recomendação (uma por rota por dia). Se uma ocorrência nova de severidade 2+ cair no caminho depois disso, **reavalia uma vez** e manda "Mudou: ...".
- **Push (obrigatório):** Web Push com chaves VAPID (biblioteca `web-push`) + service worker em `public/sw.js`. O app pede permissão **só depois** que a pessoa cria a primeira rota (nunca na abertura). No iPhone o push só funciona com o app instalado na tela inicial (PWA): o app precisa de `manifest.webmanifest` e de uma dica "Adicionar à tela inicial". Na demo, usar um Android.
- Ao abrir o app, o cartão **"Seu trajeto de hoje"** mostra a mesma recomendação (alternativa para quem negou o push e para acessibilidade).

### 14.5 Tabelas novas (Supabase, todas com RLS: cada pessoa só vê e altera o que é dela, via `auth.uid()`)
- **profiles**: `user_id` (= `auth.users.id`), `nome`, `cep`, `complemento`, `endereco`, `casa_lat`, `casa_lng`, `criado_em`.
- **routes**: `id`, `user_id`, `nome`, `origem_nome`, `origem_lat`, `origem_lng`, `destino_nome`, `destino_lat`, `destino_lng`, `chegada` (hora), `dias` (array 0 a 6), `modo`, `ativa`, `criado_em`.
- **push_subscriptions**: `id`, `user_id`, `endpoint` (único), `p256dh`, `auth`, `criado_em`.
- **recommendations**: `id`, `route_id`, `user_id`, `dia` (date), `sair_as`, `caminho`, `duracao_min`, `folga_min`, `resumo`, `ocorrencias` (uuid[]), `gerada_por` (`agente` | `regra`), `enviada_em`, `criado_em`; único em `(route_id, dia, versao)`.
- O worker usa a chave secreta (service_role) e roda fora do navegador.

### 14.6 Rotas de API novas
| Rota | Quem chama | O que faz |
|---|---|---|
| `GET /api/cep/:cep` | app | Proxy do ViaCEP com validação (8 dígitos) e checagem de "Rio de Janeiro" |
| `POST /api/push/inscrever` | app (logado) | Salva a inscrição de push do aparelho |
| `DELETE /api/push/inscrever` | app (logado) | Remove a inscrição |
| `DELETE /api/conta` | app (logado) | Apaga perfil, rotas, inscrições e a conta |
Perfil e rotas são lidos e gravados direto pelo app com o cliente do Supabase logado (o RLS protege). Variáveis novas no `.env.example`: `VAPID_PUBLIC_KEY` (também como `NEXT_PUBLIC_VAPID_PUBLIC_KEY`), `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`.

### 14.7 Ordem e corte
1. Auth + perfil com CEP + rota padrão (app).
2. Worker com o plano B por regra + push funcionando de ponta a ponta.
3. PiAgent no worker substituindo a regra (resumo explicativo).
4. Reavaliação quando surge ocorrência nova.

**Corte às 15:00:** sem o passo 2 pronto, a demo mostra o cartão "Seu trajeto de hoje" no app e o push vira próximo passo. O passo 3 é o que mais pesa na nota do fluxo agêntico: priorizar logo depois do 2.

### 14.8 Demo (acrescentar ao roteiro da seção 12)
Criar a conta no celular do jurado → onboarding em conversa (nome, CEP, complemento) → rota Casa → Trabalho chegando às 8h → forçar a execução do worker → **o celular vibra** com "Saia às 7h05 pela Linha Amarela, porque..." → abrir e ver o cartão com as ocorrências consideradas no mapa.

### 14.9 PiAgent: o que foi verificado na documentação (28/11, 12h50)
O "PiAgent" é o **pi** (pi-mono, agente de código com SDK em TypeScript). Fontes: [SDK](https://unpkg.com/@earendil-works/pi-coding-agent@0.83.0/docs/sdk.md) e busca no [README](https://unpkg.com/@earendil-works/pi-coding-agent@0.83.0/README.md).
- **Pacote:** `@earendil-works/pi-coding-agent` (antes `@mariozechner/pi-coding-agent`; cuidado com tutoriais antigos). O SDK já vem no pacote principal.
- **Login com a assinatura:** no CLI do pi, `/login` e escolher Anthropic (Claude Pro/Max). As credenciais ficam em `~/.pi/agent/auth.json`, e o SDK as lê pelo `ModelRuntime.create()`. A página do SDK **não descreve o fluxo de login**: o login é feito uma vez no CLI e o SDK reaproveita o arquivo (a confirmar no teste abaixo).
- **Exemplo mínimo:** `const modelRuntime = await ModelRuntime.create(); const { session } = await createAgentSession({ sessionManager: SessionManager.inMemory(), modelRuntime });` e depois `await session.prompt("...")`.
- **Ferramentas nossas:** `defineTool({ name, label, description, parameters: Type.Object({...}), execute })` (pacote `typebox`), passadas em `customTools`.
- **Segurança:** o pi vem com `read`, `bash`, `edit` e `write`. No worker, desligar com `noTools: "builtin"`: o agente só pode chamar as nossas ferramentas, nunca rodar comando na máquina.
- **Resposta em texto:** `prompt()` não devolve o texto; ele vem por `session.subscribe` (`text_delta`) ou pelo evento `agent_end` (`event.messages`). A saída final é validada com zod.
- **Não consta na documentação:** versão mínima do Node e o fluxo de login OAuth.
- **Risco ainda não confirmado:** uma issue do pi relata que a assinatura Claude Pro deixou de valer em apps de terceiros e passou a cobrar "extra usage". Não consegui ler a issue. **Por isso o teste de 5 minutos abaixo vem antes de escrever o worker.**

**Ordem de configuração (decidida em 28/11, 12h55): primeiro o Supabase, depois o PiAgent.**
1. Supabase → Authentication → **Sign In / Providers** → **Email**: desligar **Confirm email** e, se quiser, subir **Minimum password length** para 8 (o app já exige 8). Salvar.
2. Criar uma conta de teste pelo app (ícone de pessoa no topo) e conferir que aparece em Authentication → Users.
3. Só então o teste do PiAgent abaixo.

**Teste de 5 minutos (quem vai rodar o worker):** instalar o pacote, rodar `pi`, fazer `/login` com Anthropic e pedir "responda apenas OK". Se responder sem erro de cobrança, seguimos com o worker; se pedir "extra usage" ou recusar, o agente usa a chave da Claude API (já prevista) e o plano B por regra continua valendo.

---

## 15. Front: visual e experiência (versão 3.2, 28/11 à tarde)

Registro do que o front ganhou depois da versão 3.1 e de como as ideias do back (conta, "Perto de mim", worker) se encaixaram. Onde houver conflito com as seções 4 e 5, **esta seção vale**.

### 15.1 Tela inicial e navegação
- O app abre numa **tela inicial em estilo de site** (menu fixo, letreiro de LED, números por categoria, "Tudo em um só lugar", "Para você", bairros, como funciona, confiança e chamada final). O **mapa só carrega depois** que a pessoa escolhe entrar. Links com `?aba=`, `?bairro=` ou `?tipos=` entram direto no app.
- A logo "TÔ SAINDO" volta para a tela inicial. Troca de tela e de aba usa uma **cortina com um ícone de transporte sorteado** (8 meios), na direção da troca: direita ao avançar, esquerda ao voltar. Com "reduzir movimento" a troca é direta.
- As seções entram **conforme a rolagem** (GSAP ScrollTrigger, carregado depois da primeira tela). Fundo com paralaxe suave.
- **Como você vai?** na tela inicial: escolher **metrô** troca o fundo do Rio à noite para o **corte do subsolo**. O meio escolhido vale também para o "Como chegar" do mapa, que mostra uma **cena animada** de cada meio (metrô por baixo da terra, barca na baía, trem, VLT, carro, moto, bike, ônibus).
- Em telas largas (1100 px ou mais) o **feed fica ao lado do mapa**. Ao escolher um bairro, o mapa **enquadra as ocorrências** dele.

### 15.2 Como a parte do back entrou no visual novo
- **Perto de mim** (`useMinhaRegiao`): é a mesma localização em tempo real em três lugares: a faixa do app, o filtro do mapa e do feed, e o **"Para você"** da tela inicial (que lista as ocorrências a até 5 km, com a distância). A permissão só é pedida quando a pessoa clica.
- **Conta** (login, perfil e rotas padrão): ícone de pessoa no menu da tela inicial e no topo do app; o painel carrega sob demanda.
- **Dados reais**: o front lê `/api/ocorrencias`; sem Supabase ou sem servidor, mostra a última lista real guardada no aparelho, com a hora, ou diz que está sem conexão.

### 15.3 Cores e acessibilidade
Clima azul-céu `#38bdf8`, segurança azul-royal `#6f7bff`, mobilidade verde `#3dbe63`, zeladoria laranja `#ff8a3d`, geral amarelo `#ffe14d` e rota magenta `#ff2bd6`, todas com contraste de pelo menos 4,5:1 sobre `#101215`. O tipo e a confiança nunca dependem só da cor (ícone e rótulo sempre). Animações respeitam `prefers-reduced-motion`.

### 15.4 Desempenho
Letreiro de LED a 30 quadros e parado fora da tela, sem blur de vidro, Feed, Rota e Reporte carregados sob demanda, imagem do subsolo baixada só quando usada e densidade de pixels do mapa limitada a 1,5. Para medir de verdade, usar `npm run build` e `npm start` (o modo `npm run dev` é bem mais lento).
