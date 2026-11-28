/* Service worker do Tô saindo: só recebe o aviso de saída (Web Push) e abre o app ao tocar. Não guarda nada em cache. */

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (evento) => evento.waitUntil(self.clients.claim()));

self.addEventListener("push", (evento) => {
  let dados = {};
  try {
    dados = evento.data ? evento.data.json() : {};
  } catch {
    dados = {};
  }
  // O conteúdo vem do nosso servidor, mas é tratado como texto puro e com limite de tamanho.
  const titulo = typeof dados.titulo === "string" ? dados.titulo.slice(0, 80) : "Tô saindo";
  const corpo = typeof dados.corpo === "string" ? dados.corpo.slice(0, 300) : "Seu aviso de saída está pronto.";
  evento.waitUntil(
    self.registration.showNotification(titulo, {
      body: corpo,
      icon: "/icone.svg",
      badge: "/icone.svg",
      // Mesma tag = a reavaliação ("Mudou") substitui o aviso anterior da rota em vez de empilhar.
      tag: typeof dados.tag === "string" ? dados.tag.slice(0, 80) : "to-saindo",
      renotify: true,
      data: { url: "/" },
    }),
  );
});

self.addEventListener("notificationclick", (evento) => {
  evento.notification.close();
  evento.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((janelas) => {
      for (const janela of janelas) {
        if ("focus" in janela) return janela.focus();
      }
      return self.clients.openWindow("/");
    }),
  );
});
