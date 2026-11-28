import type { NextConfig } from "next";

const cabecalhos = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // SAMEORIGIN + frame-ancestors: só o próprio site embute o app (o celular da abertura); outros sites continuam bloqueados.
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'self'" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(self), payment=()" },
];

const config: NextConfig = {
  // Teste no celular pelo túnel da Cloudflare (cloudflared tunnel --url http://localhost:3000). Só vale no npm run dev.
  allowedDevOrigins: ["*.trycloudflare.com"],
  reactStrictMode: true,
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: cabecalhos }];
  },
};

export default config;
