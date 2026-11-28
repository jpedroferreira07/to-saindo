/** Parte do tema que o servidor também usa (layout.tsx), separada do hook de cliente em tema.ts. */
export const CHAVE_TEMA = "tosaindo-tema";

/**
 * Roda no <head> antes do primeiro desenho, para a página nascer no tema certo (sem piscar).
 * É uma constante do código, nunca entrada de usuário.
 */
export const SCRIPT_TEMA_INICIAL = `(function(){try{var t=null;try{t=localStorage.getItem("${CHAVE_TEMA}")}catch(e){}if(t!=="claro"&&t!=="escuro"){t=window.matchMedia("(prefers-color-scheme: light)").matches?"claro":"escuro"}document.documentElement.dataset.tema=t}catch(e){document.documentElement.dataset.tema="escuro"}})()`;
