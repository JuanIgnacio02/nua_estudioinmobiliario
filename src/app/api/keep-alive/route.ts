import { NextResponse } from "next/server";
import { supabase, STORE_TABLE, STORE_ID } from "@/lib/supabase";

/**
 * Mantiene despierto el proyecto de Supabase.
 *
 * El plan gratuito pausa los proyectos con poca actividad durante 7 días. En
 * diciembre 2026 lo pausó igual, con una consulta por día, así que ahora además
 * de leer ESCRIBE una marca ("sigo vivo") en una fila propia de site_store, y
 * lo llaman dos relojes: GitHub Actions dos veces por día
 * (.github/workflows/keep-alive.yml) y el cron de Vercel una vez por día
 * (vercel.json), por si GitHub desactiva el suyo por falta de movimiento.
 *
 * Importante que sea dinámica: si se cacheara, dejaría de tocar la base y no
 * serviría para nada. Devuelve 503 si la consulta falla, así el cron queda en
 * rojo y nos enteramos de que algo pasa.
 */
export const dynamic = "force-dynamic";

/** Fila propia para la marca de actividad (la 1 es el catálogo; 2 y 3, respaldos viejos). */
const HEARTBEAT_ID = 90;

export async function GET() {
  const sb = supabase();
  if (!sb) {
    return NextResponse.json({ ok: false, motivo: "supabase-sin-configurar" });
  }

  try {
    const { error } = await sb
      .from(STORE_TABLE)
      .select("id")
      .eq("id", STORE_ID)
      .maybeSingle();
    if (error) throw error;
    // Escritura: una señal de actividad más fuerte que una lectura.
    const now = new Date().toISOString();
    const { error: writeError } = await sb
      .from(STORE_TABLE)
      .upsert({ id: HEARTBEAT_ID, data: { ultimoAviso: now }, updated_at: now });
    if (writeError) throw writeError;
    return NextResponse.json({ ok: true, consultadoEn: now });
  } catch (e) {
    return NextResponse.json(
      // Los errores de Supabase no son instancias de Error: hay que leer
      // `message` a mano, si no el log solo decía "error desconocido".
      {
        ok: false,
        error:
          (e as { message?: string } | null)?.message ??
          (typeof e === "string" ? e : JSON.stringify(e)),
      },
      { status: 503 }
    );
  }
}
