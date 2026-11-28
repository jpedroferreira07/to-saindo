/**
 * Roda `fn` quando o navegador está sossegado (ou ao fim do limite), para o que não é da primeira tela não disputar a
 * linha de execução com a hidratação e o primeiro desenho. Devolve a função que cancela.
 * shortcut: sem requestIdleCallback (Safari) cai num atraso fixo curto; basta para não competir com a hidratação.
 */
export function quandoOcioso(fn: () => void, limiteMs = 2500): () => void {
  if (typeof window.requestIdleCallback === "function") {
    const id = window.requestIdleCallback(fn, { timeout: limiteMs });
    return () => window.cancelIdleCallback(id);
  }
  const id = window.setTimeout(fn, 400);
  return () => window.clearTimeout(id);
}
