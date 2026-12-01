# Tô saindo no estado do Rio de Janeiro inteiro

Documento de projeto, 2026-12-01. Status: **rascunho para aprovação**. Vale junto com `docs/PLANO-APP.md`; onde os dois divergirem sobre escopo geográfico, este vale mais.

## 1. Por que

Depois do Builders Day, o app cobre só a cidade do Rio. Queremos que quem mora na Baixada (Duque de Caxias, Nova Iguaçu, Belford Roxo…), em Niterói, em São Gonçalo e no interior use o Tô saindo do mesmo jeito: ver o que está acontecendo na sua cidade, reportar, traçar rota e receber o aviso da hora de sair.

**Sucesso:** uma pessoa em Niterói abre o app, ele já mostra Niterói, e o mapa e o feed têm ocorrências reais da cidade dela (Fogo Cruzado, chuva do Cemaden, notícias de jornais locais), cada uma no município certo.

## 2. Objetivos, fora do escopo e o que seria fracasso

**Objetivos**
- Os 92 municípios do RJ (lista do IBGE) em todo o app: mapa, feed, filtros, reportes, conta, CEP, rota, agentes.
- Cada ocorrência tem **município** e, quando der, **bairro**.
- Mais fontes: Fogo Cruzado na Região Metropolitana inteira, chuva do Cemaden no estado, jornais regionais e buscas regionais no Google Notícias.

**Fora do escopo (agora)**
- Outros estados.
- Agente descobrindo o lugar da notícia (fica como melhoria futura; hoje o worker só roda com o PC do time ligado).
- Previsão do tempo (meteoblue foi avaliado e descartado; Open-Meteo fica como opção futura para o agente de rotas).
- Consertar o agendamento da coleta (ver seção 9).

**Fracasso, mesmo que "funcione"**
- Ocorrência no município errado (ex.: "Centro" de Macaé aparecendo no Centro da capital, ou notícia de Campo Grande/MS no bairro Campo Grande do Rio).
- O app rotular cidade, bairro ou comunidade como perigosa (regra que já vale hoje).
- A capital piorar: o que funciona hoje na cidade do Rio continua igual ou melhor.

## 3. Restrições

- Repositório público: nenhuma chave no Git; textos sem rastro de ferramenta de IA.
- Vercel no plano grátis: `/api/coletar` tem `maxDuration = 60`; todas as fontes precisam caber nisso (baixar em paralelo, timeout por fonte).
- Notícias de terceiros: guardar só título, link, nome do veículo e horário (como hoje). Nada de copiar o texto da matéria.
- Coletores, banco e worker foram escritos pelos colegas no hackathon; o Bernardo liberou a mudança e avisa o João Pedro e o Eliziario.
- Fontes testadas em 2026-12-01 (detalhe na seção 6).

## 4. Abordagens consideradas

1. **Município como primeiro nível (escolhida pelo Bernardo).** Cada ocorrência ganha município; o app filtra Cidade → Bairro; o limite vira o desenho do estado. Maior trabalho, mas é a única que resolve nomes repetidos ("Centro" existe em quase todas as cidades).
2. Só aumentar o retângulo e a lista de bairros. Rápido, mas mistura bairros homônimos de cidades diferentes. Descartada.
3. Agente (Haiku) lendo cada notícia e devolvendo cidade e bairro. Mais preciso para notícia, mas gasta tokens e depende do worker ligado. Fica como reforço futuro da abordagem 1.

## 5. Decisões do Bernardo

- Estado inteiro, de uma vez (não só a Região Metropolitana).
- Caminho 1 (município como primeiro nível).
- **Notícia sem município identificável é descartada** (precisão acima de quantidade).
- Chuva por Cemaden (estado) e Alerta Rio (capital); sem meteoblue.

## 6. Como fica (decisões de construção)

Itens marcados com *(minha escolha)* são propostas do Claude que o Bernardo pode trocar.

### 6.1 Lugares
- `src/lib/municipios.ts` gerado por script a partir da API do IBGE (`/api/v1/localidades/estados/33/municipios`): nome, código IBGE, slug, região, centro aproximado. Arquivo versionado; o script fica em `scripts/` para atualizar *(minha escolha)*.
- Desenho do estado e dos municípios: malha do IBGE (`/api/v3/malhas/estados/33?...&intrarregiao=municipio`, qualidade mínima, ~47 KB) salva em `public/` ou `src/lib/` *(minha escolha: `src/lib/malha-rj.json`, usado no servidor e no app)*.
- `dentroDoRio` vira `dentroDoEstado` (ponto dentro do desenho do estado) e surge `municipioDoPonto(lat, lng)`. Ponto-no-polígono com função própria e teste, sem dependência nova *(minha escolha)*.
- Bairros: a capital mantém a lista atual (`BAIRROS`). Nas outras cidades, o bairro vem da própria fonte (Fogo Cruzado, ViaCEP, Nominatim reverso) e, se não vier, o bairro é o nome do município *(minha escolha)*.
- Nominatim (busca e reverso) aceita qualquer município do RJ (`state = Rio de Janeiro`) e devolve o município junto.

### 6.2 Banco (migração nova)
- `events`: colunas `municipio` (texto) e `municipio_ibge` (inteiro), com padrão "Rio de Janeiro"/3304557 para as linhas antigas; índice `(municipio, expira_em)`.
- Checks de `lat`/`lng` passam para o retângulo do estado (aprox. lat -23,37 a -20,76; lng -44,89 a -40,95). O desenho exato é conferido no código.
- `reports`, `profiles`, `routes`: o que guarda local passa a aceitar o estado inteiro (conferir checks equivalentes).

### 6.3 Coletores
- **Fogo Cruzado:** parar de descartar as cidades fora da capital. Cobre 21 municípios da Região Metropolitana (240 ocorrências em 30 dias, 105 fora da capital). O município vem de `city.name`.
- **Cemaden (novo):** `https://resources.cemaden.gov.br/graficos/interativo/getJson2.php?uf=RJ`. 390 estações, ~190 com leitura no dia. Sem coordenada: a ocorrência fica no centro do município, com o nome da estação no título *(minha escolha)*. Mesma classificação de chuva do Alerta Rio (`classificarChuva`), usando `acc1hr` (às vezes vem como texto: converter). Estações da capital são ignoradas porque o Alerta Rio é mais detalhado *(minha escolha)*. Para não empilhar balões no mesmo ponto, vira **uma ocorrência por município**: a estação com mais chuva na última hora, com `id_externo` = código IBGE + hora da leitura *(minha escolha)*. Termos de uso do Cemaden: conferir antes de publicar.
- **Alerta Rio:** sem mudança (só capital).
- **Notícias:** uma lista de fontes em vez de uma URL só.
  - RSS de jornais (vivos em 2026-12-01): G1 Região Serrana, G1 Região dos Lagos, O São Gonçalo, O Fluminense, Enfoco (Baixada), Diário do Vale (Sul), Tribuna de Petrópolis, RC24h (Lagos), Terceira Via (Campos), Agência Brasil.
  - Google Notícias por região (Baixada, Leste, Serrana, Lagos, Norte, Sul, Noroeste) mais a busca atual da capital.
  - Filtro de data no nosso código (o Google ignora `when:1d` em buscas longas); só as últimas 24 h, como hoje.
  - Mesmos termos e regras de classificação de hoje (`REGRAS`), ampliados com "deslizamento".
  - Duplicatas: mesma URL ou mesmo título normalizado viram uma ocorrência.
  - **Localização:** a notícia precisa citar um dos 92 municípios (comparação sem acento, palavra inteira). Nomes ambíguos (ex.: Campo Grande, Belém, Mesquita, Queimados, Paraíba do Sul, Porto Real) só valem com contexto do RJ (fonte regional, "RJ", "Rio de Janeiro", "Baixada", "Fluminense") *(minha escolha; lista final com teste)*. Se citar mais de um município, vale o primeiro do título. Sem município: descarta.
  - Bairro da notícia: na capital, a regra atual (`BAIRROS`); nas outras cidades, o nome do município.
- Todas as fontes baixam em paralelo com timeout próprio; uma fonte fora do ar não derruba as outras (como hoje).

### 6.4 App
- Filtro na URL: `?cidade=niteroi&bairro=icarai` (o `bairro` sozinho continua valendo para a capital, para não quebrar links antigos) *(minha escolha)*.
- Seletor Cidade → Bairro no lugar do seletor de bairro, no site e no `/celular`, com busca por nome. Ao abrir: a cidade de onde a pessoa está (se ela permitir a localização); senão, Rio de Janeiro *(minha escolha)*.
- Mapa: limite e câmera inicial pelo estado; abre na cidade escolhida.
- "Perto de mim" e os avisos de 1 km funcionam igual em qualquer cidade.
- Textos: "Rio de Janeiro" no sentido de cidade vira "estado do Rio" onde for o caso (landing, SEO, mensagens de erro como "O app cobre só a cidade"). Cartão de ocorrência mostra "Bairro · Cidade" fora da capital.

- `/api/ocorrencias` e o Realtime passam a devolver também `municipio`; o filtro por cidade é feito no app (o volume do estado ainda é de centenas de linhas ativas).
- Resposta local do assistente (`src/lib/assistente.ts`) e o tipo `Regiao` (`fora-do-rio` vira `fora-do-estado`) acompanham a mudança.

### 6.5 Conta, CEP e rota
- CEP e endereço aceitam todo o RJ (ViaCEP já devolve a cidade). Rota A → B dentro do estado (OpenRouteService e OSRM já cobrem).

### 6.6 Agentes (worker)
- Prompts dos três agentes: "no Rio de Janeiro" vira "no estado do Rio de Janeiro"; o contexto de cada ocorrência inclui o município.
- Triagem: reporte precisa estar dentro do estado; o motivo de recusa fala "fora do estado do RJ".

## 7. Testes mínimos
- `municipioDoPonto`: pontos conhecidos (Icaraí → Niterói; Centro de Macaé → Macaé; mar → nenhum; Juiz de Fora/MG → nenhum).
- Notícias: título com município único; com homônimo sem contexto (descarta); com homônimo e "RJ" (aceita); sem município (descarta); duas fontes com a mesma notícia (uma ocorrência).
- Cemaden: `acc1hr` como número e como texto; estação da capital ignorada.
- Fogo Cruzado: ocorrência de São Gonçalo entra com município certo.
- Filtros: link antigo `?bairro=tijuca` continua funcionando.
- Lint, typecheck, testes e build passando; conferir no navegador o site e o `/celular` em Niterói e numa cidade do interior.

## 8. O que fica para quem constrói
- Ordem das tarefas e divisão em commits.
- Formato exato do arquivo de municípios e da malha.
- Lista final de nomes ambíguos (com teste).
- Visual do seletor Cidade → Bairro, dentro da identidade atual (`docs/design/`).

## 9. Fora deste projeto, mas registrado
- Agendamento da coleta: o cron do GitHub Actions quase não roda (6 execuções agendadas em ~2,5 dias). Outra coisa chama `/api/coletar` a cada 10 min; confirmar com o time o que é antes de mudar.
