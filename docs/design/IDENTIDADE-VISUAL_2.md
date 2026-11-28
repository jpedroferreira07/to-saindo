# Tô saindo · Identidade visual

> Versão 1 · 28/11/2026 · Builders Day 2026
> Substitui `docs/design/DIRECAO-VISUAL.md` (direção da versão 2, com cena 3D, letreiro de LED e sons). Onde os dois discordarem, vale este arquivo.
> Figma: https://www.figma.com/design/p5Iexs0fnKYT5LtAMcSkNp

---

## 1. Conceito

**"Você numa cor, a cidade nas outras."**

O app mostra o que está acontecendo no Rio e ajuda quem vai sair de casa. A identidade separa essas duas coisas:

- **A cidade** aparece nas cores de categoria (Segurança, Mobilidade, Clima, Zeladoria, Geral). São os balões, os ícones e os filtros.
- **Você** aparece em uma cor só, o magenta da marca: o botão Reportar, a aba ativa, o filtro selecionado, o seu alfinete e a sua rota.

O nome "Tô saindo" é a frase dita na porta de casa. Ela dá o tom e virou o símbolo da marca.

### Personalidade
**O painel da estação:** informa todo mundo do mesmo jeito, sem drama, com hora e fonte.

| É | Não é |
|---|---|
| Confiável | Oficial: não imita a Prefeitura nem usa logo de órgão |
| Carioca | Caricato: sem Cristo, calçadão ou gíria nos avisos |
| Direto quando é urgente | Alarmista: sem vermelho em tela cheia nem sirene |
| Colaborativo | Rede social: sem avatar, curtida ou foto |
| Preciso | Frio: o convite e as confirmações podem sorrir |

---

## 2. Logotipo

### Construção
O símbolo é o **"ô" do nome desmontado**:
- o **circunflexo** é uma seta para cima: sair, ir;
- o **ponto** é você no mapa.

No logotipo horizontal, o nome é escrito em **Sora Bold, em minúsculas** ("tô saindo"), como fala do dia a dia. Só o acento do "ô" fica em magenta, ligando o nome ao símbolo.

### Versões
| Versão | Quando usar | Arquivo |
|---|---|---|
| Horizontal, fundo escuro | Cabeçalho, README, slides | `public/marca/tosaindo-horizontal-para-fundo-escuro.svg` |
| Horizontal, fundo claro | Mesmos usos, em fundo claro | `public/marca/tosaindo-horizontal-para-fundo-claro.svg` |
| Só o nome | Quando o símbolo já aparece por perto | `public/marca/tosaindo-assinatura-*.svg` |
| Só o símbolo | Espaços pequenos, avatar, favicon | `public/marca/tosaindo-simbolo-*.svg` |
| Uma cor (branco ou preto) | Sobre foto ou sobre cor | `public/marca/` (versões `-branco` e `-preto`) |
| Ícone do app | Celular e navegador | `public/` e `src/app/` |

No Figma, o logotipo é o componente `logotipo/horizontal` e muda de cor sozinho entre o modo escuro e o claro.

### Regras
- **Respiro mínimo:** espaço livre em volta igual ao diâmetro do ponto do símbolo.
- **Tamanho mínimo:** logotipo horizontal com 20 px de altura. Abaixo disso, use só o símbolo, que foi testado até 16 px.
- **No cabeçalho do app:** 28 px de altura.
- **Não fazer:** escrever o nome em texto no lugar do logo, trocar a fonte, mudar as cores, separar o acento do "ô", esticar, girar, aplicar sombra ou contorno, colocar sobre fundo que tire o contraste.

### Ícone do app e favicon
- Fundo grafite `#0E1116` com o símbolo em magenta `#FF5CB8`.
- O símbolo ocupa metade da altura do ícone e fica dentro da zona segura do Android, que recorta o ícone em formas diferentes.
- Favicon em `.ico` (16, 32 e 48 px) e em `.svg`. Ícone para iPhone com 180 px.

---

## 3. Cores

As cores estão no arquivo `tokens.css` e nas variáveis "Cores" do Figma, com modos **Escuro** e **Claro**. O contraste foi calculado contra o fundo de cada modo e todas passam no WCAG AA (mínimo de 4,5:1).

### Marca (você)
| Papel | Escuro | Claro |
|---|---|---|
| Marca | `#FF5CB8` (6,7:1) | `#C0157A` (5,3:1) |
| Texto sobre a marca | `#0E1116` | `#FFFFFF` |

**Por que magenta:**
- nos aviões, a rota programada aparece numa linha magenta no painel, e "seguir a linha magenta" é exatamente o papel dessa cor aqui;
- no Brasil, o roxo já está ligado ao Nubank, o amarelo à 99 e o vermelho ao iFood, e o magenta não pertence a nenhum app de mobilidade;
- não se confunde com nenhuma categoria.

### Categorias (a cidade)
| Categoria | Tipos | Escuro | Claro | Por quê |
|---|---|---|---|---|
| Segurança | tiroteio, assalto | `#FF5F57` | `#C42B24` | Vermelho é lido como perigo na hora. Puxado para o laranja para não soar como sirene |
| Mobilidade | trânsito, acidente, transporte | `#FFA23A` | `#A35200` | É a cor de sinalização de obra e desvio. No trânsito, verde significa "livre" e passaria a mensagem errada |
| Clima | chuva, alagamento | `#4FA8FF` | `#1462C4` | Água |
| Zeladoria | árvore caída, luz queimada, buraco | `#3FC98A` | `#11784C` | Árvore e cuidado com a cidade, a categoria menos urgente |
| Geral | outro | `#A3ACB9` | `#5B6470` | "Outro" não deve chamar atenção |

O ícone dentro do balão é escuro (`#0E1116`) no modo escuro e branco no modo claro. Todas as combinações passam de 5:1.

### Base
| Papel | Escuro | Claro |
|---|---|---|
| Fundo | `#0E1116` | `#F6F5F2` |
| Superfície (cartões) | `#171B22` | `#FFFFFF` |
| Superfície 2 (campos, etiquetas) | `#20252E` | `#EDEBE6` |
| Borda | `#2A303A` | `#DEDBD4` |
| Texto | `#ECEFF3` | `#15181D` |
| Texto de apoio | `#9AA3AE` | `#5B6470` |

- **Escuro:** grafite levemente azulado em vez de preto puro, que cansa menos a vista.
- **Claro:** fundo off-white quente com cartões em branco puro, para o cartão se destacar sem precisar de sombra.

### Mapa base
A água e os parques ficam em tons **neutros**, porque o azul e o verde do mapa padrão competiriam com Clima e Zeladoria. Os balões devem ser os únicos elementos coloridos no mapa. O arquivo `mapa-estilo.ts` aplica isso no OpenFreeMap: também esconde ícones de comércio e prédios 3D.

| Papel | Escuro | Claro |
|---|---|---|
| Base | `#12161C` | `#ECEAE4` |
| Água | `#151D27` | `#DCE2E7` |
| Parque | `#161C1B` | `#E2E5DD` |
| Rua | `#222832` | `#FFFFFF` |
| Via principal | `#2F3744` | `#FFFFFF` |
| Rótulo | `#6B7480` | `#8A9099` |

### Regras de cor
1. **Tipo e confiança nunca só pela cor.** Sempre ícone + rótulo em texto. Em simulações de daltonismo, Segurança, Mobilidade e Zeladoria ficam parecidas.
2. **O magenta é só para "você"** e para a ação principal. Não use em avisos nem em categorias.
3. **Nada de mancha permanente sobre bairros** nem mapa de calor. Cor marca eventos com data, que expiram.

---

## 4. Tipografia

**Sora** (Google Fonts, gratuita, com acentos) em todo o app. O logotipo também é feito a partir da Sora. A Doto, da direção anterior, saiu da identidade.

| Estilo | Peso | Tamanho / linha | Uso |
|---|---|---|---|
| Título de tela | Bold | 22 / 28 | "Reportar", nome do bairro, "12 min" |
| Número em destaque | Bold | 22 / 26 | Contador "5 ocorrências ativas" (em magenta) |
| Título de cartão | SemiBold | 16 / 22 | Título da ocorrência |
| Corpo | Regular | 15 / 22 | Campos, textos longos |
| Apoio | Regular | 13 / 18 | Bairro, horário, fonte |
| Botão | SemiBold | 14 / 18 | Botões e seletores |
| Selo e filtro | SemiBold | 12 / 16 | Selos de confiança, filtros |
| Aba | SemiBold | 12 / 16 | Barra de abas |

- Tamanho mínimo: **11 px**, usado só nos créditos do mapa e nos nomes da grade de tipos do Reportar.
- Sempre em letras normais, nunca tudo em maiúsculas. A exceção é o nome do bairro desenhado no mapa.

---

## 5. Ícones

- **Grade:** 24 px, traço de 2 px, pontas e cantos arredondados, sem preenchimento.
- Cada tipo tem ícone próprio, sempre acompanhado do nome escrito.
- No Figma, os ícones estão em `ícone/*`, dentro de "Componentes".

### Tipos de ocorrência
| Tipo | Desenho |
|---|---|
| Tiroteio | Triângulo com "!": alerta neutro, sem mira nem arma |
| Assalto | Bolsa |
| Trânsito | Carro de frente |
| Acidente | Carro batido |
| Transporte | Ônibus |
| Chuva | Nuvem com gotas |
| Alagamento | Três ondas |
| Árvore caída | Árvore deitada sobre o chão |
| Luz queimada | Lâmpada riscada |
| Buraco | Pista com buraco |
| Outro | Círculo com "!" |

### Navegação e interface
Mapa, Feed, Reportar (+), Busca, Como chegar (rota), Minha localização, Confirmado (✓), Oficial (escudo com ✓), Não confirmado (?), Seta.

---

## 6. Elementos da marca

### Balão do mapa
- Formato de gota, 36 × 44 px, na cor da categoria, com borda de 2 px na cor do fundo para descolar do mapa.
- Ícone de 18 px dentro.
- **Não confirmado:** borda tracejada.
- **Selecionado:** 25% maior.
- **Grupo:** círculo com o número de ocorrências.

### Alfinete e rota (você)
- O alfinete do Reportar e o destino do Como chegar são gotas **magenta** com centro branco.
- A origem é um ponto magenta.
- A rota é uma linha magenta de 6 px com borda na cor do fundo.

### Selos de confiança
| Selo | Forma | Ícone |
|---|---|---|
| Oficial | Preenchido (texto principal) | Escudo com ✓ |
| Confirmado | Contorno contínuo | ✓ |
| Não confirmado | Contorno **tracejado**, cor de apoio | ? |
| Exemplo | Contorno tracejado sobre superfície 2 | sem ícone |

A diferença entre os selos está na **forma**, não só na cor. O selo "Exemplo" aparece em todo dado inventado para a demo.

### Cartão de ocorrência
Ícone do tipo, título, bairro, "há X min · registrado às 14h05", fonte, selo de confiança e "Ver no mapa". Nenhum desses itens é opcional.

**Cartão de notícia:** quando a ocorrência vem de uma notícia (ex.: G1 Rio), a **imagem principal da notícia** entra logo abaixo do título, em 16:9 com cantos de 12 px, com o crédito "Foto: <veículo>" embaixo. A imagem vem da própria notícia (RSS), sempre com crédito e link para a matéria. Reportes de usuários e dados oficiais não têm imagem.

### Tela de detalhe da ocorrência
Abre ao tocar num cartão ou num balão. A estrutura é a mesma para notícia, reporte de usuário e dado oficial:
1. Mapa do local no topo, com o balão em destaque.
2. Tipo e categoria, título, imagem principal (só para notícia) e selo de confiança.
3. Bloco de informações: registrado às, local, quando sai do mapa (validade do tipo) e fonte com link.
4. Descrição com uma nota sobre a origem do texto:
   - notícia: resumo escrito pela IA, com palavras próprias;
   - reporte: texto da pessoa revisado pela IA, sem nomes, placas ou descrição de pessoas;
   - dado oficial: o que a estação registrou.
5. Barra de ações fixa embaixo: "Ver no mapa". No reporte de usuário também aparece "Eu também vi".

---

## 7. Layout

| Item | Valor |
|---|---|
| Tela base (celular) | 390 px de largura, margens de 16 px |
| Espaços | 4 · 8 · 12 · 16 · 24 · 32 |
| Cantos | botões arredondados 999 · ícone do tipo 12 · campos 14 · cartões 16 · painéis 22 |
| Área mínima de toque | 44 × 44 px |
| Botões arredondados (seletor de bairro, "Como chegar", filtros) | 40 px de altura |
| Campo de busca | 48 px |
| Botão principal | 52 px, largura total |
| Barra de abas | 64 px + área segura do celular |

### Estrutura
- **Celular:** abas Mapa e Feed embaixo e botão "Reportar" flutuando à direita, acima da barra.
- **Computador:** abas no topo. Essa tela está sendo feita por outra pessoa do time.
- Os painéis sobem de baixo, com alça, cantos de 22 px e fundo da cor de fundo do app.

---

## 8. Movimento

- **Balão novo em tempo real:** cresce a partir da ponta em 260 ms.
- **Interações rápidas:** 150 ms.
- Quem desativou animações no celular (`prefers-reduced-motion`) vê tudo sem animação.
- A lista do Feed **não pula** enquanto a pessoa lê. Itens novos aparecem como o aviso "3 novos alertas".

---

## 9. Voz e escrita

**Tom:** carioca e confiável. Leve no convite, sóbrio e curto nos avisos.

| Use | Evite |
|---|---|
| "registrado às 14h05" | "acontecendo agora" (o dado pode ter atraso) |
| Falar do evento, do local e do horário | "bairro perigoso", "área de risco", "evite a comunidade X" |
| "Não publicamos: o texto não descreve uma ocorrência na cidade." | Expor regra interna ou culpar a pessoa |
| "Nenhuma ocorrência ativa na Tijuca agora." | Tela vazia sem explicação |
| "Não deu para carregar os alertas. Confira sua conexão e tente de novo." | "Erro 500" |
| Botões com verbo: "Enviar reporte", "Tentar de novo" | "OK", "Enviar" solto |

Na descrição do reporte, a dica é fixa: **"Não escreva nomes, placas ou descrição de pessoas."**

---

## 10. Acessibilidade

- Contraste AA em todos os textos e ícones dos dois modos.
- Contorno de foco magenta de 2 px em tudo que é clicável.
- O **Feed é a alternativa acessível ao mapa**: tudo que está no mapa também está no Feed, em texto.
- Ícones sempre com nome escrito, e botões só de ícone com rótulo para leitor de tela ("Fechar", "Voltar").

---

## 11. Onde está cada coisa

### No Figma
| Página | Conteúdo |
|---|---|
| Capa | Resumo do projeto e status |
| Fundamentos | Cores (variáveis com modos Escuro e Claro), tipografia, espaços e regras |
| Componentes | Ícones, balões, selos, cartões, barra de abas, logotipo e símbolo |
| Marca | Logotipo nos fundos, símbolo, área de proteção, ícone do app e o que não fazer |
| Celular · telas e protótipo | Abertura, Mapa e Feed, Reportar, Como chegar, Estados e Detalhe, com os fluxos do protótipo |
| Computador · em desenvolvimento | Tela de PC (outra pessoa do time) |
| Arquivo | Explorações de logotipo descartadas |

### No repositório
| O quê | Onde |
|---|---|
| Este guia | `docs/design/IDENTIDADE-VISUAL.md` |
| Logos (SVG) | `public/marca/` |
| Ícones do app e manifesto do PWA | `public/icon-*.png`, `public/icone.svg`, `public/manifest.webmanifest` |
| Imagem de compartilhamento de link | `src/app/opengraph-image.png` (convenção do Next.js) |
| Favicon e ícone do iPhone (convenção do Next.js) | `src/app/favicon.ico`, `src/app/icon.svg`, `src/app/apple-icon.png` |
| Cores e tipografia para o código | `src/styles/tokens.css` |
| Cores do mapa base | `src/lib/mapa-estilo.ts` |

## 12. Pendências
- **"Ver no mapa" no cartão:** é só texto, sem área de toque de 44 px. Precisa combinar com quem faz a tela de PC, porque o componente é o mesmo.
- **Rótulos do mapa no modo claro:** contraste de 2,9:1. Trocar para `#6E747D` (~4,5:1), também combinando com a tela de PC.
- **Laranja dos balões no modo claro:** decidir se continua o tom fechado (`#A35200`) ou se usa um laranja mais vivo só no balão.
- **Imagem nas notícias:** muda a decisão registrada no `COMPARACAO.md` (que era não usar imagens de notícia). Confirmar com o time: usar só a imagem que vem no RSS, sempre com crédito e link.
- **PWA:** usar `100dvh` e `env(safe-area-inset-*)` para que a barra de abas e o botão Reportar não fiquem atrás da barra do navegador.
