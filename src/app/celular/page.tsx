import { Suspense } from "react";
import { AppCelular } from "@/components/celular/AppCelular";

export default function PaginaCelular() {
  return (
    <Suspense fallback={<div className="cel cel--carregando" role="status">Carregando o app…</div>}>
      <AppCelular />
    </Suspense>
  );
}
