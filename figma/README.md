# Figma

Tudo o que foi desenhado no Figma do projeto, no arquivo **"Tô saindo — Identidade e telas"**.

**Ver no Figma:** https://www.figma.com/design/p5Iexs0fnKYT5LtAMcSkNp/T%C3%B4-saindo-%E2%80%94-Identidade-e-telas?node-id=26-2974&t=4gpFFskmRGomFyXR-1

As imagens abaixo foram exportadas do Figma em 28/11/2026 e servem como cópia de consulta. A versão que vale é sempre a do Figma.

## Páginas (`paginas/`)
| Arquivo | Página do Figma | O que tem |
|---|---|---|
| [1-capa.png](paginas/1-capa.png) | Capa | Resumo do projeto e status |
| [2-fundamentos.png](paginas/2-fundamentos.png) | Fundamentos | Cores (modos Escuro e Claro), tipografia, espaços e regras |
| [3-componentes.png](paginas/3-componentes.png) | Componentes | Ícones, balões, selos, cartões, barra de abas, logotipo e símbolo |
| [4-marca.png](paginas/4-marca.png) | Marca | Logotipo nos fundos, símbolo, área de proteção, ícone do app e o que não fazer |

## Telas do celular (`telas-celular/`)
Página "Celular · telas e protótipo", que é a do link acima. Cada imagem é uma seção, com as telas em modo escuro e claro.

| Arquivo | Seção |
|---|---|
| [0-abertura-e-reporte-publicado.png](telas-celular/0-abertura-e-reporte-publicado.png) | Abertura (3 telas) e reporte publicado (antes e depois do balão) |
| [1-mapa-e-feed.png](telas-celular/1-mapa-e-feed.png) | Mapa e Feed |
| [2-reportar.png](telas-celular/2-reportar.png) | Reportar, reportar fora do Rio e respostas |
| [3-como-chegar.png](telas-celular/3-como-chegar.png) | Como chegar |
| [4-estados.png](telas-celular/4-estados.png) | Estados: vazio, erro de rede, carregando e localização negada |
| [5-detalhe-escuro.png](telas-celular/5-detalhe-escuro.png) | Detalhe da ocorrência (notícia, reporte de usuário, dado oficial), escuro |
| [5-detalhe-claro-noticia.png](telas-celular/5-detalhe-claro-noticia.png), [reporte](telas-celular/5-detalhe-claro-reporte.png), [oficial](telas-celular/5-detalhe-claro-oficial.png) | Detalhe da ocorrência, claro |

## Logos (`marca/`)
Cópia dos SVGs do logotipo exportados da página Marca (os originais continuam em `public/marca/`): horizontal, só o nome (assinatura) e só o símbolo, para fundo escuro, fundo claro, branco e preto. Como usar cada um: [docs/design/IDENTIDADE-VISUAL.md](../docs/design/IDENTIDADE-VISUAL.md).

## O que ficou de fora
- **Computador · em desenvolvimento:** página de outra pessoa do time, ainda em andamento.
- **Arquivo:** explorações de logotipo descartadas.

## Também saiu do Figma e continua no lugar de sempre
O site usa estes arquivos nesses caminhos, por isso eles não estão nesta pasta:
- Ícones do app e do PWA: `public/icon-192.png`, `public/icon-512.png`, `public/icon-maskable-512.png`, `public/icone.svg`
- Favicon, ícone do iPhone e imagem de compartilhamento: `src/app/favicon.ico`, `src/app/icon.svg`, `src/app/apple-icon.png`, `src/app/opengraph-image.png`
- Logos originais: `public/marca/` (cópia em `marca/`)
- Cores e tipografia: `src/styles/tokens.css`; cores do mapa: `src/lib/mapa-estilo.ts`
