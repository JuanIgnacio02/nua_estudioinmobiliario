import "server-only";
import { ImageResponse } from "next/og";
import sharp from "sharp";
import {
  OPERATION_LABELS,
  TYPE_LABELS,
  carouselPhotos,
  isNew,
  isRental,
  priceDrop,
  propertyImages,
  saleStatus,
  type Property,
  type PropertyType,
} from "./properties";
import { asJpeg, googleFont, loadPhoto, logoDataUrl, type Font } from "./og";

/*
 * Placas para Instagram. Base: el diseño de la diseñadora (foto en una
 * tarjeta redondeada con borde blanco sobre la misma foto de fondo, logo
 * centrado abajo). Terminación editorial:
 *
 * - Fondo: la foto desenfocada, teñida al verde de la marca, con viñeta y
 *   grano fino (como papel fotográfico), así no se ve "plano".
 * - Texto en un panel de vidrio esmerilado (un recorte desenfocado de la
 *   misma foto), con etiquetas de estado, el tipo en Fraunces itálica (la
 *   tipografía de títulos de la web) y la dirección con un pin.
 * - Botón circular con flecha y contador "01 / 05" en el carrusel.
 *
 * Feed 4:5 (1080×1350): la portada lleva el panel; las demás fotos salen como
 * láminas del carrusel. Historia 9:16 (1080×1920): todo dentro de la zona que
 * Instagram no tapa (~250 px arriba y abajo).
 */

export type PlacaFormat = "feed" | "historia";

export const PLACA_SIZES: Record<PlacaFormat, { width: number; height: number }> = {
  feed: { width: 1080, height: 1350 },
  historia: { width: 1080, height: 1920 },
};

type Layout = {
  top: number;
  card: { x: number; y: number; w: number; h: number; radius: number };
  logo: { w: number; y: number };
  panel: { inset: number; padX: number; padY: number; radius: number };
  type: number;
  address: number;
  chip: number;
  button: number;
};

const LAYOUTS: Record<PlacaFormat, Layout> = {
  feed: {
    top: 58,
    card: { x: 84, y: 112, w: 912, h: 1016, radius: 44 },
    logo: { w: 164, y: 1180 },
    panel: { inset: 22, padX: 34, padY: 30, radius: 30 },
    type: 70,
    address: 25,
    chip: 15,
    button: 76,
  },
  historia: {
    top: 262,
    card: { x: 72, y: 312, w: 936, h: 1184, radius: 46 },
    logo: { w: 172, y: 1548 },
    panel: { inset: 24, padX: 38, padY: 34, radius: 32 },
    type: 80,
    address: 27,
    chip: 16,
    button: 80,
  },
};

const WHITE = "#ffffff";
const MOSS_DARK = "#24290f";
const CELADON = "#acb297";
const BORDER = 4;
/** Proporción del wordmark (viewBox 69×28). */
const LOGO_RATIO = 28 / 69;
const TAGLINE = "ESTUDIO INMOBILIARIO";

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

type Chip = { text: string; bg: string; color: string; border?: string };

/** Etiquetas del panel: la operación o el estado, y "Nuevo" / "Bajó de precio". */
function chips(p: Property): Chip[] {
  const a = FEMININE.has(p.type) ? "A" : "O";
  const status = saleStatus(p);
  const glass = { bg: "rgba(255,255,255,0.14)", color: WHITE, border: "rgba(255,255,255,0.42)" };
  const list: Chip[] = [];
  if (status === "reservada") list.push({ text: `RESERVAD${a}`, bg: "#e0b25a", color: MOSS_DARK });
  else if (status === "vendida")
    list.push({ text: `${isRental(p.operation) ? "ALQUILAD" : "VENDID"}${a}`, bg: "#b0413e", color: WHITE });
  else {
    const op = p.operation === "temporal" ? "ALQUILER TEMPORAL" : `EN ${OPERATION_LABELS[p.operation].toUpperCase()}`;
    list.push({ text: op, ...glass });
    if (priceDrop(p)) list.push({ text: "BAJÓ DE PRECIO", bg: "#b0413e", color: WHITE });
    else if (isNew(p)) list.push({ text: "NUEVO", bg: CELADON, color: MOSS_DARK });
  }
  return list;
}

/**
 * "Esmeralda 1650" en negrita y la zona al lado: "Esmeralda 1650, Cuadro Benegas".
 * Las direcciones cargadas suelen venir como "Calle 123 — Barrio".
 */
function addressParts(p: Property): { strong: string; rest: string } {
  const street = (p.location ?? "").split(/\s+[—–-]\s+/)[0].trim();
  const zone = p.zone?.trim() ?? "";
  const city = p.city?.trim() ?? "";
  const inStreet = (s: string) => !s || street.toLowerCase().includes(s.toLowerCase());
  const rest = !inStreet(zone) ? zone : !inStreet(city) ? city : "";
  if (!street) return { strong: zone || city, rest: zone && city && zone !== city ? city : "" };
  return { strong: rest ? `${street},` : street, rest };
}

const dataUrl = (b: Buffer) => `data:image/jpeg;base64,${b.toString("base64")}`;

/**
 * Fondo a tamaño completo: la foto muy desenfocada y oscurecida, con grano
 * fino encima (el grano tiene que ser a resolución final, si no se ve borroso).
 */
async function background(input: Buffer, w: number, h: number) {
  const soft = await sharp(input)
    .rotate()
    .resize(Math.round(w / 8), Math.round(h / 8), { fit: "cover" })
    .blur(4)
    .modulate({ brightness: 0.95, saturation: 0.85 })
    .resize(w, h, { kernel: "cubic" })
    .toBuffer();
  const grain = await sharp({
    create: { width: w, height: h, channels: 3, background: "#808080", noise: { type: "gaussian", mean: 128, sigma: 22 } },
  })
    .greyscale()
    .png()
    .toBuffer();
  const out = await sharp(soft)
    .composite([{ input: grain, blend: "soft-light" }])
    .jpeg({ quality: 82, mozjpeg: true })
    .toBuffer();
  return dataUrl(out);
}

/** La foto de la tarjeta y, del mismo recorte, el fondo del panel de vidrio. */
async function cardImages(
  input: Buffer,
  w: number,
  h: number,
  panel: { left: number; top: number; width: number; height: number }
) {
  const photo = await sharp(input).rotate().resize(w, h, { fit: "cover" }).toBuffer();
  const [card, frosted] = await Promise.all([
    sharp(photo).jpeg({ quality: 88, mozjpeg: true }).toBuffer(),
    sharp(photo)
      .extract(panel)
      .blur(22)
      .modulate({ brightness: 0.62, saturation: 0.8 })
      .jpeg({ quality: 80 })
      .toBuffer(),
  ]);
  return { card: dataUrl(card), frosted: dataUrl(frosted) };
}

async function placaFonts(sans: string, serif: string): Promise<Font[]> {
  const fonts = await Promise.all([
    googleFont("Montserrat", 700, sans),
    googleFont("Montserrat", 600, sans),
    googleFont("Montserrat", 500, sans),
    googleFont("Fraunces", 500, serif, true),
  ]);
  return fonts.filter((f): f is Font => f !== null);
}

const Chevron = ({ size, color }: { size: number; color: string }) => (
  <svg width={size} height={size} viewBox="0 0 24 24">
    <path
      d="M9 4.5 16.5 12 9 19.5"
      fill="none"
      stroke={color}
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

const Pin = ({ size }: { size: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24">
    <path
      d="M12 21.5s-6.5-6.1-6.5-11.2a6.5 6.5 0 0 1 13 0c0 5.1-6.5 11.2-6.5 11.2Z"
      fill="none"
      stroke={CELADON}
      strokeWidth="2"
      strokeLinejoin="round"
    />
    <circle cx="12" cy="10.2" r="2.3" fill={CELADON} />
  </svg>
);

/** Botón circular blanco con la flecha: invita a deslizar el carrusel. */
const NextButton = ({ size }: { size: number }) => (
  <div
    style={{
      width: size,
      height: size,
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      flexShrink: 0,
      borderRadius: 999,
      background: WHITE,
      boxShadow: "0 10px 24px rgba(10,12,6,0.35)",
    }}
  >
    <Chevron size={Math.round(size * 0.46)} color={MOSS_DARK} />
  </div>
);

const pad2 = (n: number) => String(n).padStart(2, "0");

/**
 * @param cover  índice de la foto elegida como portada.
 * @param slide  lámina del carrusel (0 = portada con texto). Solo feed.
 */
export async function renderPlaca(
  p: Property,
  format: PlacaFormat,
  cover: number,
  slide = 0
): Promise<Response> {
  const size = PLACA_SIZES[format];
  const L = LAYOUTS[format];
  const story = format === "historia";
  const photos = carouselPhotos(propertyImages(p), cover);
  const index = story ? 0 : Math.min(Math.max(slide, 0), Math.max(photos.length - 1, 0));
  const src = photos[index] ?? p.image;
  const isCover = index === 0;
  const carousel = !story && photos.length > 1;
  // La flecha invita a deslizar: solo en el feed y si hay una lámina después.
  const hasNext = carousel && index < photos.length - 1;

  const type = shortType(p.type);
  const tags = chips(p);
  const { strong, rest } = addressParts(p);
  const place = (p.zone?.trim() || p.city).toUpperCase();
  const city = p.city?.trim().toUpperCase() ?? "";
  const topLeft = place === city ? `${city} · MENDOZA` : `${place} · ${city}`;
  const counter = carousel ? `${pad2(index + 1)} / ${pad2(photos.length)}` : "";

  const innerW = L.card.w - BORDER * 2;
  const innerH = L.card.h - BORDER * 2;
  // Alto del panel: etiquetas + tipo + dirección (la dirección puede ir en dos renglones).
  const addressLines = (strong + rest).length > 38 ? 2 : 1;
  const panelH = Math.round(
    L.panel.padY * 2 + L.chip * 2.3 + 16 + L.type * 1.02 + 14 + L.address * 1.3 * addressLines
  );
  const panelBox = {
    left: L.panel.inset,
    top: innerH - L.panel.inset - panelH,
    width: innerW - L.panel.inset * 2,
    height: panelH,
  };

  const input = src ? await loadPhoto(src) : null;
  const [bg, imgs, fonts] = await Promise.all([
    input ? background(input, size.width, size.height).catch(() => null) : null,
    input ? cardImages(input, innerW, innerH, panelBox).catch(() => null) : null,
    placaFonts(tags.map((t) => t.text).join("") + strong + rest + topLeft + counter + TAGLINE + "0123456789/", type),
  ]);

  // Tipos largos ("Complejo de cabañas") bajan de tamaño.
  const typeSize = type.length > 16 ? Math.round(L.type * 0.78) : L.type;
  const logoH = Math.round(L.logo.w * LOGO_RATIO);

  return asJpeg(
    new ImageResponse(
      (
        <div
          style={{
            position: "relative",
            width: "100%",
            height: "100%",
            display: "flex",
            background: "#3d4230",
            fontFamily: "Montserrat",
            color: WHITE,
          }}
        >
          {bg && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={bg} width={size.width} height={size.height} alt="" style={{ position: "absolute", left: 0, top: 0 }} />
          )}
          {/* Tinte verde de la marca + viñeta: el fondo acompaña sin competir con la foto. */}
          <div
            style={{
              position: "absolute",
              left: 0,
              top: 0,
              width: size.width,
              height: size.height,
              display: "flex",
              backgroundImage:
                "radial-gradient(ellipse at 50% 42%, rgba(36,41,15,0.06) 0%, rgba(36,41,15,0.28) 60%, rgba(18,20,10,0.58) 100%)",
            }}
          />

          {/* Renglón superior: zona y contador del carrusel. */}
          <div
            style={{
              position: "absolute",
              left: L.card.x + 6,
              right: L.card.x + 6,
              top: L.top,
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              fontSize: 17,
              fontWeight: 600,
              letterSpacing: 4,
              color: "rgba(255,255,255,0.82)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center" }}>
              <div style={{ width: 28, height: 2, background: CELADON, marginRight: 14, display: "flex" }} />
              {topLeft}
            </div>
            {counter && <div style={{ display: "flex" }}>{counter}</div>}
          </div>

          {/* Tarjeta: marco blanco, sombra en capas y la foto adentro. */}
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
              background: "rgba(255,255,255,0.94)",
              boxShadow: "0 2px 6px rgba(10,12,6,0.25), 0 24px 48px rgba(10,12,6,0.32), 0 60px 110px rgba(10,12,6,0.35)",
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
              {imgs && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={imgs.card}
                  width={innerW}
                  height={innerH}
                  alt=""
                  style={{ borderRadius: L.card.radius - BORDER }}
                />
              )}

              {/* Panel de vidrio con el texto (solo en la portada). */}
              {isCover && (
                <div
                  style={{
                    position: "absolute",
                    left: panelBox.left,
                    top: panelBox.top,
                    width: panelBox.width,
                    height: panelBox.height,
                    display: "flex",
                    borderRadius: L.panel.radius,
                    overflow: "hidden",
                    border: "1.5px solid rgba(255,255,255,0.28)",
                    boxShadow: "0 18px 40px rgba(10,12,6,0.30)",
                  }}
                >
                  {imgs && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={imgs.frosted}
                      width={panelBox.width}
                      height={panelBox.height}
                      alt=""
                      style={{ position: "absolute", left: 0, top: 0, borderRadius: L.panel.radius }}
                    />
                  )}
                  <div
                    style={{
                      position: "absolute",
                      left: 0,
                      top: 0,
                      width: panelBox.width,
                      height: panelBox.height,
                      display: "flex",
                      backgroundImage:
                        "linear-gradient(135deg, rgba(255,255,255,0.10) 0%, rgba(20,22,12,0.18) 55%, rgba(20,22,12,0.34) 100%)",
                    }}
                  />
                  <div
                    style={{
                      position: "relative",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      width: "100%",
                      padding: `${L.panel.padY}px ${L.panel.padX}px`,
                    }}
                  >
                    <div style={{ display: "flex", flexDirection: "column", flexShrink: 1 }}>
                      <div style={{ display: "flex" }}>
                        {tags.map((t) => (
                          <div
                            key={t.text}
                            style={{
                              display: "flex",
                              marginRight: 10,
                              padding: `${Math.round(L.chip * 0.5)}px ${Math.round(L.chip * 1.1)}px`,
                              borderRadius: 999,
                              background: t.bg,
                              color: t.color,
                              border: t.border ? `1.5px solid ${t.border}` : "1.5px solid transparent",
                              fontSize: L.chip,
                              fontWeight: 700,
                              letterSpacing: 2.5,
                            }}
                          >
                            {t.text}
                          </div>
                        ))}
                      </div>
                      <div
                        style={{
                          display: "flex",
                          marginTop: 16,
                          fontFamily: "Fraunces",
                          fontStyle: "italic",
                          fontWeight: 500,
                          fontSize: typeSize,
                          lineHeight: 1,
                          letterSpacing: -1,
                        }}
                      >
                        {type}
                      </div>
                      <div style={{ display: "flex", alignItems: "flex-start", marginTop: 14 }}>
                        <div style={{ display: "flex", marginTop: 2, marginRight: 10 }}>
                          <Pin size={Math.round(L.address * 1.05)} />
                        </div>
                        <div
                          style={{
                            display: "flex",
                            flexWrap: "wrap",
                            maxWidth: panelBox.width - L.panel.padX * 2 - L.button - 60,
                            fontSize: L.address,
                            lineHeight: 1.3,
                            color: "rgba(255,255,255,0.92)",
                          }}
                        >
                          {/* El espacio va pegado a la negrita: si la zona baja de
                              renglón, arranca alineada a la izquierda. */}
                          <span style={{ fontWeight: 700 }}>{rest ? `${strong} ` : strong}</span>
                          {rest && <span style={{ fontWeight: 500 }}>{rest}</span>}
                        </div>
                      </div>
                    </div>
                    {hasNext && <NextButton size={L.button} />}
                  </div>
                </div>
              )}

              {/* Demás láminas: solo el botón, abajo a la derecha. */}
              {!isCover && hasNext && (
                <div style={{ position: "absolute", right: 30, bottom: 30, display: "flex" }}>
                  <NextButton size={Math.round(L.button * 0.85)} />
                </div>
              )}
            </div>
          </div>

          {/* Firma: logo y bajada. */}
          <div
            style={{
              position: "absolute",
              left: 0,
              top: L.logo.y,
              width: size.width,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={logoDataUrl()} width={L.logo.w} height={logoH} alt="" />
            <div
              style={{
                display: "flex",
                marginTop: 14,
                fontSize: 14,
                fontWeight: 600,
                letterSpacing: 6,
                color: "rgba(255,255,255,0.7)",
              }}
            >
              {TAGLINE}
            </div>
          </div>
        </div>
      ),
      { ...size, fonts }
    ),
    90
  );
}
