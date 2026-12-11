import "server-only";
import { promises as fs } from "fs";
import path from "path";
import { revalidateTag, unstable_cache } from "next/cache";
import {
  seedProperties,
  defaultSettings,
  type Property,
  type SiteSettings,
} from "./properties";
import type { Loteo } from "./loteos";
import { supabase, STORE_TABLE, STORE_ID } from "./supabase";

/**
 * Site store. Uses Supabase (single JSONB row) when configured — the
 * production driver for Vercel — and falls back to a local JSON file for dev.
 */

export type Store = {
  properties: Property[];
  loteos: Loteo[];
  settings: SiteSettings;
};

const DATA_DIR = path.join(process.cwd(), "data");
const STORE_PATH = path.join(DATA_DIR, "store.json");

function normalize(partial: Partial<Store> | null | undefined): Store {
  return {
    properties: partial?.properties ?? seedProperties,
    // Sin loteos cargados, vacío: el de ejemplo trae precios inventados.
    loteos: partial?.loteos ?? [],
    settings: { ...defaultSettings, ...partial?.settings },
  };
}

/* ------------------------------ file driver ------------------------------ */

async function fileGet(): Promise<Store> {
  try {
    const raw = await fs.readFile(STORE_PATH, "utf8");
    return normalize(JSON.parse(raw) as Partial<Store>);
  } catch {
    const seeded = normalize(null);
    try {
      await fs.mkdir(DATA_DIR, { recursive: true });
      await fs.writeFile(STORE_PATH, JSON.stringify(seeded, null, 2), "utf8");
    } catch {
      /* read-only fs — serve in-memory seed */
    }
    return seeded;
  }
}

async function fileSave(store: Store): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(STORE_PATH, JSON.stringify(store, null, 2), "utf8");
}

/* ---------------------------- supabase driver ---------------------------- */

async function supaGet(): Promise<Store> {
  const sb = supabase()!;
  const { data, error } = await sb
    .from(STORE_TABLE)
    .select("data")
    .eq("id", STORE_ID)
    .maybeSingle();

  if (error) throw error;

  if (!data) {
    // First run: seed the single row.
    const seeded = normalize(null);
    await sb.from(STORE_TABLE).upsert({ id: STORE_ID, data: seeded });
    return seeded;
  }
  return normalize(data.data as Partial<Store>);
}

async function supaSave(store: Store): Promise<void> {
  const sb = supabase()!;
  const { error } = await sb
    .from(STORE_TABLE)
    .upsert({ id: STORE_ID, data: store, updated_at: new Date().toISOString() });
  if (error) throw error;
}

/*
 * Copia del catálogo guardada por Next (Data Cache, compartida entre todas
 * las páginas). Antes cada página que se regeneraba bajaba el catálogo entero
 * de Supabase; con 48 propiedades eso agotó el tráfico del plan gratis
 * (5 GB/mes) y Supabase pausó el proyecto (diciembre 2026). Ahora Supabase se
 * consulta solo cuando se guarda un cambio (saveStore invalida la copia) o, como
 * mucho, una vez por hora. Si en ese momento Supabase falla, Next sigue usando
 * la copia anterior.
 *
 * Ojo: un cambio hecho directo en la base (fuera del admin) tarda hasta una
 * hora en verse, salvo que se vuelva a guardar algo desde el admin.
 */
export const STORE_TAG = "site-store";

const cachedSupaGet = unstable_cache(supaGet, ["site-store"], {
  tags: [STORE_TAG],
  revalidate: 3600,
});

/* ------------------------------- public API ------------------------------ */

/**
 * Lectura para la web y el admin (desde la copia de arriba).
 *
 * Si Supabase no responde y no hay copia guardada, tira error en vez de
 * mostrar los datos de ejemplo: antes la web pasaba a mostrar propiedades
 * viejas con precios viejos. Con el error, Next sigue sirviendo la última
 * versión buena de cada página, y un deploy con la base caída falla en vez de
 * publicar datos de ejemplo.
 */
export async function getStore(): Promise<Store> {
  if (supabase()) return cachedSupaGet();
  return fileGet();
}

/** Lectura directa, sin copia: para respaldos y antes de escribir. */
export async function getStoreFresh(): Promise<Store> {
  return getStoreForWrite();
}

/**
 * Strict read used before a write. If the Supabase read fails we THROW instead
 * of silently returning the seed — otherwise a mutation could overwrite the
 * real catalog with seed-based data and wipe the user's properties.
 */
async function getStoreForWrite(): Promise<Store> {
  if (supabase()) return supaGet();
  return fileGet();
}

export async function saveStore(store: Store): Promise<void> {
  if (supabase()) {
    await supaSave(store);
    // La copia del catálogo vence ya: el admin y la web ven el cambio enseguida.
    revalidateTag(STORE_TAG, { expire: 0 });
    return;
  }
  return fileSave(store);
}

export async function getProperties(): Promise<Property[]> {
  return (await getStore()).properties;
}

export async function getSettings(): Promise<SiteSettings> {
  return (await getStore()).settings;
}

export async function upsertProperty(property: Property): Promise<void> {
  const store = await getStoreForWrite();
  const idx = store.properties.findIndex((p) => p.slug === property.slug);
  if (idx >= 0) store.properties[idx] = property;
  else store.properties.unshift(property);
  await saveStore(store);
}

export async function deleteProperty(slug: string): Promise<void> {
  const store = await getStoreForWrite();
  store.properties = store.properties.filter((p) => p.slug !== slug);
  await saveStore(store);
}

export async function saveSettings(settings: SiteSettings): Promise<void> {
  const store = await getStoreForWrite();
  store.settings = settings;
  await saveStore(store);
}

/**
 * Cambia solo una parte de la configuración, leyendo lo actual con la lectura
 * estricta: si Supabase falla, tira error en vez de pisar el resto con datos
 * de ejemplo.
 */
export async function updateSettings(patch: Partial<SiteSettings>): Promise<void> {
  const store = await getStoreForWrite();
  store.settings = { ...store.settings, ...patch };
  await saveStore(store);
}

/* ------------------------------- loteos -------------------------------- */

export async function getLoteos(): Promise<Loteo[]> {
  return (await getStore()).loteos;
}

export async function upsertLoteo(loteo: Loteo): Promise<void> {
  const store = await getStoreForWrite();
  const idx = store.loteos.findIndex((l) => l.slug === loteo.slug);
  if (idx >= 0) store.loteos[idx] = loteo;
  else store.loteos.unshift(loteo);
  await saveStore(store);
}

export async function deleteLoteo(slug: string): Promise<void> {
  const store = await getStoreForWrite();
  store.loteos = store.loteos.filter((l) => l.slug !== slug);
  await saveStore(store);
}
