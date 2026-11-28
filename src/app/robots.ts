import type { MetadataRoute } from "next";
import { SITE } from "@/lib/site";

/** Só as páginas públicas entram na busca; as rotas de API (dados, coleta, conta, push) ficam de fora. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: "/api/" },
    sitemap: `${SITE}/sitemap.xml`,
  };
}
