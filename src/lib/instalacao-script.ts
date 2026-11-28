/**
 * Roda antes do React (layout do /celular): registra o service worker e guarda o pedido de instalação do Chrome.
 * O Chrome dispara "beforeinstallprompt" logo no carregamento; se ninguém estiver ouvindo, o botão Instalar nunca aparece.
 * É uma constante do código, nunca entrada de usuário.
 */
export const SCRIPT_INSTALACAO = `(function(){try{window.addEventListener("beforeinstallprompt",function(e){e.preventDefault();window.__tsPedidoInstalar=e;document.dispatchEvent(new Event("ts-instalar"))});window.addEventListener("appinstalled",function(){window.__tsPedidoInstalar=null;document.dispatchEvent(new Event("ts-instalar"))});if("serviceWorker" in navigator){navigator.serviceWorker.register("/sw.js").catch(function(){})}}catch(e){}})()`;
