"use client";

import dynamic from "next/dynamic";
import { preconnect } from "react-dom";
import type { Property } from "@/lib/properties";

const PropertiesMap = dynamic(() => import("./PropertiesMap"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center bg-mint-100/40 text-sm text-sage-500">
      Cargando mapa…
    </div>
  ),
});

export default function PropertyMapEmbed({
  slug,
  properties,
}: {
  slug: string;
  properties: Property[];
}) {
  // Los mosaicos del mapa vienen de Esri: abrir la conexión ya, mientras
  // carga el código del mapa (en el celular eran ~0,3 s de espera).
  preconnect("https://server.arcgisonline.com");
  return <PropertiesMap properties={properties} focusSlug={slug} />;
}
