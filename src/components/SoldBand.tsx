/**
 * Cartel de "Vendida" / "Alquilada" cruzado sobre la foto, como el cartel de
 * la inmobiliaria en la reja. Antes era una etiqueta chica en una esquina y
 * pasaba desapercibida. No intercepta clics: la foto se sigue pudiendo abrir.
 */
export default function SoldBand({
  label,
  size = "card",
}: {
  label: string;
  /** "card": tarjetas de los listados. "hero": foto principal de la ficha. */
  size?: "card" | "hero";
}) {
  const hero = size === "hero";
  return (
    // Sin z-index: va justo después de la foto, así los botones y etiquetas
    // que vienen después en el HTML quedan por encima.
    <div className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden bg-moss-900/20">
      <span
        // En la ficha la foto es muy ancha: con menos inclinación tapa menos.
        className={`w-[160%] shrink-0 ${hero ? "-rotate-[6deg]" : "-rotate-[12deg]"} border-y border-mint-50/30 bg-moss-900/85 text-center font-display uppercase text-mint-50 shadow-[0_18px_40px_-18px_rgba(0,0,0,0.6)] ${
          hero
            ? "py-4 text-3xl tracking-[0.4em] sm:py-6 sm:text-5xl lg:py-7 lg:text-6xl"
            : "py-3 text-2xl tracking-[0.35em]"
        }`}
      >
        {/* El espaciado deja aire a la derecha de la última letra: se compensa
            con la misma sangría a la izquierda para que quede centrado. */}
        <span className={hero ? "pl-[0.4em]" : "pl-[0.35em]"}>{label}</span>
      </span>
    </div>
  );
}
