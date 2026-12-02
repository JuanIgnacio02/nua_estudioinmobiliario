"use server";

import { promises as fs } from "fs";
import path from "path";
import sharp from "sharp";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  getStore,
  upsertProperty,
  deleteProperty,
  updateSettings,
  upsertLoteo,
  deleteLoteo,
} from "@/lib/store";
import { cloudinaryEnabled, uploadToCloudinary } from "@/lib/cloudinary";
import { requireAdmin } from "@/lib/admin-session";
import {
  SALE_STATUSES,
  isCurrency,
  isOperation,
  isPricePeriod,
  isPropertyType,
  type Property,
  type SaleStatus,
  type SiteSettings,
} from "@/lib/properties";
import { nearestOnLines, type StreetHint } from "@/lib/geo";
import {
  countNewLeads,
  deleteLead,
  LEAD_STATUSES,
  updateLead,
  type LeadStatus,
} from "@/lib/leads";
import {
  polygonAreaM2,
  type Loteo,
  type Lot,
  type LotStatus,
} from "@/lib/loteos";

const IMG_DIR = path.join(process.cwd(), "public", "images", "properties");

function slugify(input: string) {
  return input
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

function revalidateAll() {
  revalidatePath("/", "layout");
}

/* -------------------------- image upload -------------------------- */

/**
 * Receives a File, compresses it to WebP (+ a sharpened 2x -lg variant for
 * heroes) and stores both under /public/images/properties. Returns the base
 * path. This is the local driver; on Vercel this swaps to Cloudinary.
 */
export async function uploadImageAction(
  formData: FormData
): Promise<{ ok: boolean; image?: string; error?: string }> {
  await requireAdmin();
  try {
    const file = formData.get("file") as File | null;
    if (!file || file.size === 0) return { ok: false, error: "Sin archivo" };
    if (!file.type.startsWith("image/"))
      return { ok: false, error: "El archivo no es una imagen" };

    const buf = Buffer.from(await file.arrayBuffer());
    const base = slugify(file.name.replace(/\.[^.]+$/, "")) || "propiedad";

    // Cloudinary path (production): compress to WebP and upload. Delivery does
    // auto format/quality; heroImage() applies the sharpened hero transform.
    if (cloudinaryEnabled()) {
      const optimized = await sharp(buf)
        .rotate()
        .resize({ width: 2600, height: 2600, fit: "inside", withoutEnlargement: true })
        .webp({ quality: 80, effort: 5 })
        .toBuffer();
      const url = await uploadToCloudinary(optimized, "nua/properties");
      if (url) return { ok: true, image: url };
    }

    // Local fallback (dev): write compressed + sharpened variants to /public.
    const name = `${base}-${Date.now()}`;
    await fs.mkdir(IMG_DIR, { recursive: true });
    const std = await sharp(buf)
      .rotate()
      .resize({ width: 1800, height: 1800, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 72, effort: 5 })
      .toBuffer();
    await fs.writeFile(path.join(IMG_DIR, `${name}.webp`), std);
    const meta = await sharp(buf).metadata();
    const targetW = Math.min((meta.width ?? 1600) * 2, 2600);
    const lg = await sharp(buf)
      .rotate()
      .resize({ width: targetW, kernel: "lanczos3" })
      .sharpen({ sigma: 1, m1: 0.6, m2: 2 })
      .webp({ quality: 82, effort: 5 })
      .toBuffer();
    await fs.writeFile(path.join(IMG_DIR, `${name}-lg.webp`), lg);
    return { ok: true, image: `/images/properties/${name}.webp` };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Error al subir" };
  }
}

/* --------------------------- geocoding ---------------------------- */

/** Address → [lat, lng] using OpenStreetMap Nominatim (free, no key). */
export async function geocodeAction(
  address: string
): Promise<{ ok: boolean; coords?: [number, number]; label?: string; error?: string }> {
  await requireAdmin();
  try {
    const q = encodeURIComponent(`${address}, Mendoza, Argentina`);
    const res = await fetch(
      `https://nominatim.openstreetmap.org/search?q=${q}&format=json&limit=1&addressdetails=0`,
      {
        headers: {
          "User-Agent": "NUA-Estudio-Inmobiliario/1.0 (admin geocoder)",
          "Accept-Language": "es",
        },
        cache: "no-store",
      }
    );
    if (!res.ok) return { ok: false, error: "No se pudo geolocalizar" };
    const data = (await res.json()) as Array<{
      lat: string;
      lon: string;
      display_name: string;
    }>;
    if (!data.length)
      return { ok: false, error: "No encontramos esa dirección. Probá con más detalle." };
    return {
      ok: true,
      coords: [parseFloat(data[0].lat), parseFloat(data[0].lon)],
      label: data[0].display_name,
    };
  } catch {
    return { ok: false, error: "Error al geolocalizar" };
  }
}

/** Calle más cercana a un punto (OpenStreetMap), para alinear el terreno. */
export async function nearestStreetAction(
  lat: number,
  lng: number
): Promise<StreetHint | null> {
  await requireAdmin();
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lng}&format=jsonv2&zoom=17&polygon_geojson=1&polygon_threshold=0.00001`,
      {
        headers: {
          "User-Agent": "NUA-Estudio-Inmobiliario/1.0 (admin geocoder)",
          "Accept-Language": "es",
        },
        cache: "no-store",
        signal: AbortSignal.timeout(6000),
      }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      category?: string;
      geojson?: { type: string; coordinates: unknown };
    };
    if (data.category !== "highway" || !data.geojson) return null;
    // GeoJSON viene como [lng, lat].
    const toLine = (coords: unknown) =>
      (coords as [number, number][]).map(([x, y]) => [y, x] as [number, number]);
    const lines =
      data.geojson.type === "LineString"
        ? [toLine(data.geojson.coordinates)]
        : data.geojson.type === "MultiLineString"
          ? (data.geojson.coordinates as unknown[]).map(toLine)
          : [];
    return nearestOnLines([lat, lng], lines);
  } catch {
    return null;
  }
}

/* ----------------------- property CRUD ---------------------------- */

function parseList(raw: FormDataEntryValue | null): string[] {
  if (!raw) return [];
  try {
    const arr = JSON.parse(String(raw));
    return Array.isArray(arr) ? arr.filter(Boolean).map(String) : [];
  } catch {
    return String(raw)
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
  }
}

function num(raw: FormDataEntryValue | null): number | undefined {
  const n = parseFloat(String(raw ?? ""));
  return Number.isFinite(n) ? n : undefined;
}

/** Parse el contorno del lote: JSON con lista de vértices [lat, lng]. */
function parseBoundary(
  raw: FormDataEntryValue | null
): [number, number][] | undefined {
  if (!raw) return undefined;
  try {
    const arr = JSON.parse(String(raw));
    if (!Array.isArray(arr)) return undefined;
    const pts = arr
      .filter(
        (p): p is [number, number] =>
          Array.isArray(p) &&
          p.length === 2 &&
          Number.isFinite(p[0]) &&
          Number.isFinite(p[1])
      )
      .map(([a, b]) => [a, b] as [number, number]);
    return pts.length >= 3 ? pts : undefined;
  } catch {
    return undefined;
  }
}

export async function savePropertyAction(
  formData: FormData
): Promise<{ ok: boolean; error?: string } | void> {
  await requireAdmin();
  const title = String(formData.get("title") ?? "").trim();
  if (!title) return { ok: false, error: "Falta el título." };

  const existingSlug = String(formData.get("slug") ?? "").trim();
  const store = await getStore();
  let slug = existingSlug || slugify(title);
  // Ensure uniqueness for new properties.
  if (!existingSlug) {
    const base = slug || "propiedad";
    let n = 1;
    while (store.properties.some((p) => p.slug === slug)) {
      slug = `${base}-${n++}`;
    }
  }

  const lat = num(formData.get("lat"));
  const lng = num(formData.get("lng"));
  const operation = formData.get("operation");
  const type = formData.get("type");
  const pricePeriod = formData.get("pricePeriod");

  const property: Property = {
    slug,
    title,
    operation: isOperation(operation) ? operation : "venta",
    type: isPropertyType(type) ? type : "casa",
    price: num(formData.get("price")) ?? 0,
    // Solo el alquiler temporal tiene unidad (por noche, semana o mes).
    pricePeriod:
      operation === "temporal" && isPricePeriod(pricePeriod) ? pricePeriod : undefined,
    currency: isCurrency(formData.get("currency")) ? (formData.get("currency") as Property["currency"]) : "USD",
    location: String(formData.get("location") ?? "").trim(),
    zone: String(formData.get("zone") ?? "").trim() || "San Rafael",
    city: String(formData.get("city") ?? "").trim() || "San Rafael",
    area: num(formData.get("area")) ?? 0,
    coveredArea: num(formData.get("coveredArea")),
    semiCoveredArea: num(formData.get("semiCoveredArea")),
    bedrooms: num(formData.get("bedrooms")),
    bathrooms: num(formData.get("bathrooms")),
    services: parseList(formData.get("services")),
    amenities: parseList(formData.get("amenities")),
    highlights: parseList(formData.get("highlights")),
    image: "",
    images: [],
    featured: formData.get("featured") === "on",
    draft: formData.get("draft") === "on",
    status: SALE_STATUSES.includes(formData.get("status") as SaleStatus)
      ? (formData.get("status") as SaleStatus)
      : "disponible",
    description: String(formData.get("description") ?? "").trim(),
    coords:
      lat != null && lng != null ? [lat, lng] : undefined,
    boundary: parseBoundary(formData.get("boundary")),
  };

  // Gallery: first image is the main/cover. Keep `image` in sync for compat.
  const images = parseList(formData.get("images"));
  property.images = images;
  // Sin fotos queda vacío (antes se le ponía una foto de otra propiedad).
  property.image = images[0] ?? "";

  // Fecha de carga y bajas de precio ("Nuevo" / "Bajó de precio").
  const before = existingSlug
    ? store.properties.find((p) => p.slug === existingSlug)
    : undefined;
  const now = new Date().toISOString();
  property.createdAt = before ? before.createdAt : now;
  const sameCurrency = before && (before.currency ?? "USD") === property.currency;
  if (before && sameCurrency && before.price > 0 && property.price > 0 && property.price < before.price) {
    property.previousPrice = before.price;
    property.priceDroppedAt = now;
  } else if (before && property.price === before.price) {
    property.previousPrice = before.previousPrice;
    property.priceDroppedAt = before.priceDroppedAt;
  }

  await upsertProperty(property);
  revalidateAll();
  // El aviso ("Propiedad creada · Ver en la web") viaja en la URL.
  const qs = new URLSearchParams({
    ok: existingSlug ? "propiedad-guardada" : "propiedad-creada",
  });
  if (!property.draft) qs.set("ver", `/propiedades/${slug}`);
  redirect(`/admin/propiedades?${qs}`);
}

/** Copia una propiedad como borrador (para cargar rápido otra parecida). */
export async function duplicatePropertyAction(formData: FormData) {
  await requireAdmin();
  const slug = String(formData.get("slug") ?? "");
  const store = await getStore();
  const src = store.properties.find((p) => p.slug === slug);
  if (!src) redirect("/admin/propiedades");

  const title = `${src.title} (copia)`;
  const base = slugify(title) || "propiedad";
  let newSlug = base;
  let n = 1;
  while (store.properties.some((p) => p.slug === newSlug)) newSlug = `${base}-${n++}`;

  const copy: Property = {
    ...src,
    slug: newSlug,
    title,
    draft: true,
    featured: false,
    status: "disponible",
    createdAt: new Date().toISOString(),
    previousPrice: undefined,
    priceDroppedAt: undefined,
  };
  await upsertProperty(copy);
  revalidateAll();
  redirect(`/admin/propiedades/${newSlug}?ok=propiedad-duplicada`);
}

export async function deletePropertyAction(formData: FormData) {
  await requireAdmin();
  const slug = String(formData.get("slug") ?? "");
  if (slug) {
    await deleteProperty(slug);
    revalidateAll();
  }
  redirect("/admin/propiedades?ok=propiedad-borrada");
}

/* ------------------------- site settings -------------------------- */

export async function saveContactAction(
  formData: FormData
): Promise<{ ok: boolean; error?: string }> {
  await requireAdmin();
  const phoneHref = String(formData.get("phoneHref") ?? "").replace(/[^0-9]/g, "");
  // Un número de WhatsApp argentino con código de país tiene 12-13 dígitos.
  if (phoneHref.length < 10 || phoneHref.length > 15) {
    return {
      ok: false,
      error: "El número de WhatsApp no parece completo. Usá el formato 5492604003217.",
    };
  }
  await updateSettings({
    contact: {
      email: String(formData.get("email") ?? "").trim(),
      phone: String(formData.get("phone") ?? "").trim(),
      phoneHref,
    },
  });
  revalidateAll();
  return { ok: true };
}

/** Orden de las destacadas en la portada. */
export async function saveFeaturedOrderAction(
  order: string[]
): Promise<{ ok: boolean; error?: string }> {
  await requireAdmin();
  const clean = Array.isArray(order)
    ? order.filter((s) => typeof s === "string" && /^[a-z0-9-]{1,120}$/.test(s))
    : [];
  await updateSettings({ featuredOrder: clean });
  revalidateAll();
  return { ok: true };
}

/** Descripciones de los pilares: JSON {nombre: texto}. Ignora lo que no sea texto. */
function parsePillarTexts(raw: FormDataEntryValue | null): Record<string, string> {
  try {
    const obj = JSON.parse(String(raw ?? "{}"));
    return Object.fromEntries(
      Object.entries(obj).filter(
        (e): e is [string, string] => typeof e[1] === "string" && e[1].trim() !== ""
      ).map(([k, v]) => [k, v.trim()])
    );
  } catch {
    return {};
  }
}

export async function saveAboutAction(
  formData: FormData
): Promise<{ ok: boolean; error?: string }> {
  await requireAdmin();
  const store = await getStore();
  const about: SiteSettings["about"] = {
    paragraphs: parseList(formData.get("paragraphs")),
    pillars: parseList(formData.get("pillars")),
    pillarTexts: parsePillarTexts(formData.get("pillarTexts")),
    teamImage:
      String(formData.get("teamImage") ?? "").trim() ||
      store.settings.about.teamImage,
    mission: String(formData.get("mission") ?? "").trim(),
    vision: String(formData.get("vision") ?? "").trim(),
    values: String(formData.get("values") ?? "").trim(),
  };
  await updateSettings({ about });
  revalidateAll();
  return { ok: true };
}

/* ---------------------------- loteos CRUD ------------------------------ */

const LOT_STATUSES: LotStatus[] = ["disponible", "reservado", "vendido"];

/** Parse la lista de lotes (JSON) enviada por el editor del admin. */
function parseLots(raw: FormDataEntryValue | null): Lot[] {
  if (!raw) return [];
  let arr: unknown;
  try {
    arr = JSON.parse(String(raw));
  } catch {
    return [];
  }
  if (!Array.isArray(arr)) return [];

  const lots: Lot[] = [];
  for (const item of arr) {
    if (!item || typeof item !== "object") continue;
    const o = item as Record<string, unknown>;
    const boundary = Array.isArray(o.boundary)
      ? (o.boundary as unknown[])
          .filter(
            (p): p is [number, number] =>
              Array.isArray(p) &&
              p.length === 2 &&
              Number.isFinite(p[0]) &&
              Number.isFinite(p[1])
          )
          .map(([a, b]) => [a, b] as [number, number])
      : [];
    if (boundary.length < 3) continue; // un lote sin polígono no sirve

    const status = LOT_STATUSES.includes(o.status as LotStatus)
      ? (o.status as LotStatus)
      : "disponible";
    const areaRaw = Number(o.area);
    const area =
      Number.isFinite(areaRaw) && areaRaw > 0
        ? Math.round(areaRaw)
        : polygonAreaM2(boundary);
    const priceRaw = Number(o.price);
    const price = Number.isFinite(priceRaw) && priceRaw > 0 ? priceRaw : undefined;

    lots.push({
      number: String(o.number ?? lots.length + 1).trim() || String(lots.length + 1),
      boundary,
      area,
      price,
      status,
    });
  }
  return lots;
}

export async function saveLoteoAction(
  formData: FormData
): Promise<{ ok: boolean; error?: string } | void> {
  await requireAdmin();
  const title = String(formData.get("title") ?? "").trim();
  if (!title) return { ok: false, error: "Falta el nombre del loteo." };

  const existingSlug = String(formData.get("slug") ?? "").trim();
  const store = await getStore();
  let slug = existingSlug || slugify(title);
  if (!existingSlug) {
    const base = slug || "loteo";
    let n = 1;
    while (store.loteos.some((l) => l.slug === slug)) {
      slug = `${base}-${n++}`;
    }
  }

  const lat = num(formData.get("lat"));
  const lng = num(formData.get("lng"));

  const loteo: Loteo = {
    slug,
    title,
    location: String(formData.get("location") ?? "").trim(),
    zone: String(formData.get("zone") ?? "").trim() || "San Rafael",
    city: String(formData.get("city") ?? "").trim() || "San Rafael",
    coords: lat != null && lng != null ? [lat, lng] : [-34.6176, -68.3319],
    image: String(formData.get("image") ?? "").trim() || undefined,
    description: String(formData.get("description") ?? "").trim() || undefined,
    lots: parseLots(formData.get("lots")),
  };

  await upsertLoteo(loteo);
  revalidateAll();
  const qs = new URLSearchParams({
    ok: existingSlug ? "loteo-guardado" : "loteo-creado",
    ver: `/lotes/${slug}`,
  });
  redirect(`/admin/loteos?${qs}`);
}

export async function deleteLoteoAction(formData: FormData) {
  await requireAdmin();
  const slug = String(formData.get("slug") ?? "");
  if (slug) {
    await deleteLoteo(slug);
    revalidateAll();
  }
  redirect("/admin/loteos?ok=loteo-borrado");
}

/** Upload for non-property images (e.g. team photo, hero). */
export async function uploadGenericImageAction(
  formData: FormData
): Promise<{ ok: boolean; image?: string; error?: string }> {
  await requireAdmin();
  try {
    const file = formData.get("file") as File | null;
    if (!file || file.size === 0) return { ok: false, error: "Sin archivo" };
    const buf = Buffer.from(await file.arrayBuffer());
    const base = slugify(file.name.replace(/\.[^.]+$/, "")) || "imagen";
    const meta = await sharp(buf).metadata();
    const targetW = Math.min((meta.width ?? 1600) * 1.6, 2200);
    const out = await sharp(buf)
      .rotate()
      .resize({ width: Math.round(targetW), kernel: "lanczos3" })
      .sharpen({ sigma: 0.8, m1: 0.5, m2: 2 })
      .webp({ quality: 86, effort: 5 })
      .toBuffer();

    if (cloudinaryEnabled()) {
      const url = await uploadToCloudinary(out, "nua/site");
      if (url) return { ok: true, image: url };
    }

    const name = `${base}-${Date.now()}`;
    const dir = path.join(process.cwd(), "public", "images");
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, `${name}-lg.webp`), out);
    return { ok: true, image: `/images/${name}-lg.webp` };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Error" };
  }
}

/* --------------------------- bandeja de consultas --------------------------- */

const LEAD_ID = /^[0-9a-f-]{36}$/i;

export async function updateLeadAction(
  id: string,
  patch: { status?: LeadStatus; notes?: string }
): Promise<{ ok: boolean; error?: string }> {
  await requireAdmin();
  if (!LEAD_ID.test(id)) return { ok: false, error: "Consulta inválida" };
  const clean: { status?: LeadStatus; notes?: string } = {};
  if (patch.status && LEAD_STATUSES.includes(patch.status)) clean.status = patch.status;
  if (typeof patch.notes === "string") clean.notes = patch.notes.slice(0, 4000);
  await updateLead(id, clean);
  revalidatePath("/admin", "layout");
  return { ok: true };
}

export async function deleteLeadAction(id: string): Promise<{ ok: boolean; error?: string }> {
  await requireAdmin();
  if (!LEAD_ID.test(id)) return { ok: false, error: "Consulta inválida" };
  await deleteLead(id);
  revalidatePath("/admin", "layout");
  return { ok: true };
}

/** Cantidad de consultas sin atender (para el globito del menú). */
export async function newLeadsCountAction(): Promise<number> {
  await requireAdmin();
  try {
    return await countNewLeads();
  } catch {
    return 0;
  }
}
