import { type NextRequest } from "next/server";
import { ADMIN_COOKIE, isValidToken } from "@/lib/auth";
import { getStoreFresh } from "@/lib/store";

/**
 * Copia de seguridad del catálogo (propiedades, loteos y textos de la web) en
 * un archivo .json. Lee directo de la base, no de la copia en caché. Si alguna
 * vez se pierde la base, con este archivo se vuelve a cargar todo.
 */
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  if (!(await isValidToken(req.cookies.get(ADMIN_COOKIE)?.value))) {
    return new Response("No autorizado", { status: 401 });
  }
  try {
    const store = await getStoreFresh();
    const fecha = new Date().toISOString().slice(0, 10);
    const body = JSON.stringify(
      { respaldo: "NÚA Estudio Inmobiliario", fecha: new Date().toISOString(), ...store },
      null,
      2
    );
    return new Response(body, {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="respaldo-nua-${fecha}.json"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch {
    return new Response("La base no responde en este momento. Probá en un rato.", {
      status: 503,
    });
  }
}
