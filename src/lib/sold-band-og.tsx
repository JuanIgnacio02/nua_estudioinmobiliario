import "server-only";

/**
 * Cartel de "VENDIDA" / "ALQUILADA" cruzado sobre la foto, para las imágenes
 * que se generan (placas de Instagram y la imagen al compartir el link).
 * Mismo dibujo que el de la web (components/SoldBand). Se llama como función
 * y se pone dentro del contenedor de la foto, que corta lo que sobresale.
 */
export function soldBandOg({
  label,
  width,
  height,
  top = 0,
  fontSize,
  angle = -12,
}: {
  label: string;
  /** Tamaño del área sobre la que se centra la banda. */
  width: number;
  height: number;
  top?: number;
  fontSize: number;
  angle?: number;
}) {
  const spacing = Math.round(fontSize * 0.36);
  return (
    <div
      style={{
        position: "absolute",
        left: 0,
        top,
        width,
        height,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "center",
          flexShrink: 0,
          width: Math.round(width * 1.7),
          transform: `rotate(${angle}deg)`,
          background: "rgba(36,41,15,0.88)",
          borderTop: "2px solid rgba(235,239,225,0.35)",
          borderBottom: "2px solid rgba(235,239,225,0.35)",
          paddingTop: Math.round(fontSize * 0.32),
          paddingBottom: Math.round(fontSize * 0.32),
          // El espaciado deja aire después de la última letra: se compensa.
          paddingLeft: spacing,
          color: "#eef0e6",
          fontFamily: "Fraunces",
          fontSize,
          letterSpacing: spacing,
          lineHeight: 1,
        }}
      >
        {label.toUpperCase()}
      </div>
    </div>
  );
}
