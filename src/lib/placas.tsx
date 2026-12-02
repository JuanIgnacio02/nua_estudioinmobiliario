import "server-only";
import { ImageResponse } from "next/og";
import sharp from "sharp";
import {
  OPERATION_LABELS,
  TYPE_LABELS,
  carouselPhotos,
  isRental,
  priceDrop,
  propertyImages,
  saleStatus,
  type Property,
  type PropertyType,
} from "./properties";
import { asJpeg, googleFont, loadPhoto, logoDataUrl, type Font } from "./og";

/*
 * Placas para Instagram, según el diseño de la diseñadora: la foto de fondo
 * desenfocada, encima la misma foto en una tarjeta redondeada con borde
 * blanco, el tipo y la dirección abajo a la izquierda y el logo centrado.
 *
 * - Feed 4:5 (1080×1350): la portada lleva el texto; las demás fotos salen
 *   como láminas del carrusel (misma tarjeta, sin texto).
 * - Historia 9:16 (1080×1920): todo dentro de la zona que Instagram no tapa
 *   (~250 px arriba por la barra y ~250 px abajo por la caja de respuesta).
 */

export type PlacaFormat = "feed" | "historia";

export const PLACA_SIZES: Record<
  PlacaFormat,
  { width: number; height: number }
> = {
  feed: { width: 1080, height: 1350 },
  historia: { width: 1080, height: 1920 },
};

type Layout = {
  card: { x: number; y: number; w: number; h: number; radius: number };
  logo: { w: number; y: number };
  pad: number;
  headline: number;
  address: number;
};

const LAYOUTS: Record<PlacaFormat, Layout> = {
  // Proporciones del diseño original (1312×1636), llevadas a 1080 de ancho.
  feed: {
    card: { x: 112, y: 247, w: 856, h: 852, radius: 46 },
    logo: { w: 190, y: 1196 },
    pad: 56,
    headline: 46,
    address: 28,
  },
  historia: {
    card: { x: 90, y: 330, w: 900, h: 1125, radius: 48 },
    logo: { w: 200, y: 1546 },
    pad: 60,
    headline: 50,
    address: 30,
  },
};

const BORDER = 5;
/** Proporción del wordmark (viewBox 69×28). */
const LOGO_RATIO = 28 / 69;

/* Para concordar "vendida/vendido" con el tipo. */
const FEMININE = new Set<PropertyType>([
  "casa",
  "casa-quinta",
  "cabana",
  "finca",
  "oficina",
  "cochera",
  "llave-de-negocio",
]);

/** "Terreno / Lote" → "Terreno", "Local comercial" → "Local". */
function shortType(type: PropertyType) {
  return TYPE_LABELS[type].split(" / ")[0].replace(/ comercial$/, "");
}

/** "CASA EN VENTA", o "CASA VENDIDA" / "DEPARTAMENTO RESERVADO" según el estado. */
function headline(p: Property) {
  const type = shortType(p.type);
  const a = FEMININE.has(p.type) ? "a" : "o";
  const status = saleStatus(p);
  if (status === "reservada") return `${type} reservad${a}`.toUpperCase();
  if (status === "vendida")
    return `${type} ${isRental(p.operation) ? "alquilad" : "vendid"}${a}`.toUpperCase();
  return `${type} en ${OPERATION_LABELS[p.operation].toLowerCase()}`.toUpperCase();
}

/**
 * "Esmeralda 1650" en negrita y la zona al lado: "Esmeralda 1650, Cuadro Benegas".
 * Las direcciones cargadas suelen venir como "Calle 123 — Barrio".
 */
function addressParts(p: Property): { strong: string; rest: string } {
  const street = (p.location ?? "").split(/\s+[—–-]\s+/)[0].trim();
  const zone = p.zone?.trim() ?? "";
  const city = p.city?.trim() ?? "";
  const inStreet = (s: string) =>
    !s || street.toLowerCase().includes(s.toLowerCase());
  const rest = !inStreet(zone) ? zone : !inStreet(city) ? city : "";
  if (!street)
    return {
      strong: zone || city,
      rest: zone && city && zone !== city ? city : "",
    };
  return { strong: rest ? `${street},` : street, rest };
}

/** La foto como fondo: chica, desenfocada y un poco más oscura (se estira al armar la placa). */
async function blurredBackground(input: Buffer, w: number, h: number) {
  const jpg = await sharp(input)
    .rotate()
    .resize(Math.round(w / 6), Math.round(h / 6), { fit: "cover" })
    .blur(5)
    .modulate({ brightness: 0.8, saturation: 0.92 })
    .jpeg({ quality: 75 })
    .toBuffer();
  return `data:image/jpeg;base64,${jpg.toString("base64")}`;
}

async function cardPhoto(input: Buffer, w: number, h: number) {
  const jpg = await sharp(input)
    .rotate()
    .resize(w, h, { fit: "cover" })
    .jpeg({ quality: 88, mozjpeg: true })
    .toBuffer();
  return `data:image/jpeg;base64,${jpg.toString("base64")}`;
}

/** Montserrat, la tipografía del diseño de las placas. */
async function placaFonts(text: string): Promise<Font[]> {
  const fonts = await Promise.all([
    googleFont("Montserrat", 700, text),
    googleFont("Montserrat", 500, text),
  ]);
  return fonts.filter((f): f is Font => f !== null);
}

const Chevron = ({ size }: { size: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24">
    <path
      d="M8.5 3.5 17 12l-8.5 8.5"
      fill="none"
      stroke="#ffffff"
      strokeWidth="2.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

/**
 * @param cover  índice de la foto elegida como portada.
 * @param slide  lámina del carrusel (0 = portada con texto). Solo feed.
 */
export async function renderPlaca(
  p: Property,
  format: PlacaFormat,
  cover: number,
  slide = 0,
): Promise<Response> {
  const size = PLACA_SIZES[format];
  const L = LAYOUTS[format];
  const story = format === "historia";
  const photos = carouselPhotos(propertyImages(p), cover);
  const index = story
    ? 0
    : Math.min(Math.max(slide, 0), Math.max(photos.length - 1, 0));
  const src = photos[index] ?? p.image;
  const isCover = index === 0;
  // La flecha invita a deslizar: solo en el feed y si hay una lámina después.
  const hasNext = !story && index < photos.length - 1;

  const title = headline(p);
  const { strong, rest } = addressParts(p);
  const drop = saleStatus(p) === "disponible" ? priceDrop(p) : null;
  const pill = isCover && drop ? "BAJÓ DE PRECIO" : null;

  const innerW = L.card.w - BORDER * 2;
  const innerH = L.card.h - BORDER * 2;
  const input = src ? await loadPhoto(src) : null;
  const [bg, photo, fonts] = await Promise.all([
    input
      ? blurredBackground(input, size.width, size.height).catch(() => null)
      : null,
    input ? cardPhoto(input, innerW, innerH).catch(() => null) : null,
    placaFonts(title + strong + rest + (pill ?? "")),
  ]);

  // Títulos largos ("COMPLEJO DE CABAÑAS EN VENTA") bajan de tamaño.
  const headlineSize =
    title.length > 26
      ? Math.round(L.headline * 0.72)
      : title.length > 19
        ? Math.round(L.headline * 0.84)
        : L.headline;
  const logoH = Math.round(L.logo.w * LOGO_RATIO);

  return asJpeg(
    new ImageResponse(
      <div
        style={{
          position: "relative",
          width: "100%",
          height: "100%",
          display: "flex",
          background: "#5b6146",
          fontFamily: "Montserrat",
        }}
      >
        {bg && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={bg}
            width={size.width}
            height={size.height}
            alt=""
            style={{ position: "absolute", left: 0, top: 0 }}
          />
        )}

        {/* Tarjeta: borde blanco + sombra, con la foto adentro. */}
        <div
          style={{
            position: "absolute",
            left: L.card.x,
            top: L.card.y,
            width: L.card.w,
            height: L.card.h,
            display: "flex",
            padding: BORDER,
            borderRadius: L.card.radius,
            background: "rgba(255,255,255,0.92)",
            boxShadow: "0 28px 70px rgba(10,12,6,0.42)",
          }}
        >
          <div
            style={{
              position: "relative",
              display: "flex",
              width: innerW,
              height: innerH,
              borderRadius: L.card.radius - BORDER,
              overflow: "hidden",
              background: "#3d4230",
            }}
          >
            {photo && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={photo}
                width={innerW}
                height={innerH}
                alt=""
                style={{ borderRadius: L.card.radius - BORDER }}
              />
            )}

            {/* Degradado para que el texto blanco se lea sobre cualquier foto. */}
            {isCover && (
              <div
                style={{
                  position: "absolute",
                  left: 0,
                  bottom: 0,
                  width: innerW,
                  height: Math.round(innerH * 0.48),
                  display: "flex",
                  borderBottomLeftRadius: L.card.radius - BORDER,
                  borderBottomRightRadius: L.card.radius - BORDER,
                  backgroundImage:
                    "linear-gradient(to bottom, rgba(14,16,10,0) 0%, rgba(14,16,10,0.28) 45%, rgba(14,16,10,0.62) 100%)",
                }}
              />
            )}
            {isCover && (
              <div
                style={{
                  position: "absolute",
                  left: L.pad - BORDER,
                  right: L.pad - BORDER,
                  bottom: Math.round(L.pad * 0.85),
                  display: "flex",
                  alignItems: "flex-end",
                  justifyContent: "space-between",
                  color: "#ffffff",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    maxWidth: innerW - L.pad * 2 - 70,
                  }}
                >
                  {pill && (
                    <div
                      style={{
                        display: "flex",
                        alignSelf: "flex-start",
                        marginBottom: 18,
                        padding: "9px 20px",
                        borderRadius: 999,
                        background: "#b0413e",
                        fontSize: Math.round(L.address * 0.72),
                        fontWeight: 700,
                        letterSpacing: 2,
                      }}
                    >
                      {pill}
                    </div>
                  )}
                  <div
                    style={{
                      display: "flex",
                      fontSize: headlineSize,
                      fontWeight: 700,
                      letterSpacing: 1,
                      lineHeight: 1.08,
                      textShadow: "0 2px 14px rgba(0,0,0,0.25)",
                    }}
                  >
                    {title}
                  </div>
                  <div
                    style={{
                      display: "flex",
                      flexWrap: "wrap",
                      marginTop: 8,
                      fontSize: L.address,
                      lineHeight: 1.25,
                      textShadow: "0 2px 12px rgba(0,0,0,0.25)",
                    }}
                  >
                    {/* El espacio va pegado a la parte en negrita: si la zona baja de
                        renglón, arranca alineada a la izquierda. */}
                    <span style={{ fontWeight: 700 }}>{rest ? `${strong}\u00a0` : strong}</span>
                    {rest && (
                      <span style={{ fontWeight: 500 }}>
                        {rest}
                      </span>
                    )}
                  </div>
                </div>
                {hasNext && (
                  <div style={{ display: "flex", marginBottom: 6 }}>
                    <Chevron size={Math.round(L.headline * 1.15)} />
                  </div>
                )}
              </div>
            )}

            {/* En las demás láminas, la flecha va en un círculo para verse sobre cualquier foto. */}
            {!isCover && hasNext && (
              <div
                style={{
                  position: "absolute",
                  right: L.pad - BORDER,
                  bottom: L.pad - BORDER,
                  width: 64,
                  height: 64,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  borderRadius: 999,
                  background: "rgba(14,16,10,0.32)",
                }}
              >
                <Chevron size={34} />
              </div>
            )}
          </div>
        </div>

        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={logoDataUrl()}
          width={L.logo.w}
          height={logoH}
          alt=""
          style={{
            position: "absolute",
            left: (size.width - L.logo.w) / 2,
            top: L.logo.y,
          }}
        />
      </div>,
      { ...size, fonts },
    ),
    90,
  );
}
