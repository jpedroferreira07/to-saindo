/* Service worker do Tô saindo: recebe o aviso de saída (Web Push), abre o app ao tocar e mostra uma tela "sem internet"
   quando o app instalado abre offline (alguns navegadores só deixam instalar com esse tratamento). Não guarda nada em cache. */

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (evento) => evento.waitUntil(self.clients.claim()));

const SEM_INTERNET = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Tô saindo</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0E1116;color:#ECEFF3;font:16px/1.4 system-ui,sans-serif;text-align:center;padding:24px}
b{display:block;font-size:20px;margin-bottom:8px}button{margin-top:16px;min-height:48px;padding:0 24px;border:0;border-radius:999px;background:#FF5CB8;color:#0E1116;font:600 15px system-ui}</style></head>
<body><div><b>Sem internet agora</b>As ocorrências precisam de conexão para chegar.<br><button onclick="location.reload()">Tentar de novo</button></div></body></html>`;

self.addEventListener("fetch", (evento) => {
  if (evento.request.mode !== "navigate") return;
  evento.respondWith(
    fetch(evento.request).catch(() => new Response(SEM_INTERNET, { headers: { "Content-Type": "text/html; charset=utf-8" } })),
  );
});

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
      const url = evento.notification.data && typeof evento.notification.data.url === "string" && evento.notification.data.url.startsWith("/") ? evento.notification.data.url : "/";
      return self.clients.openWindow(url);
    }),
  );
});
