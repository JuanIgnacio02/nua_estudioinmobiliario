import Link from "next/link";
import Logo from "./Logo";
import { defaultSettings, type SiteSettings } from "@/lib/properties";

export default function Footer({
  contact = defaultSettings.contact,
}: {
  contact?: SiteSettings["contact"];
}) {
  const CONTACT = contact;
  return (
    <footer className="relative overflow-hidden bg-celadon-400 text-moss-900">
      {/* Oversized wordmark backdrop */}
      <div aria-hidden className="pointer-events-none absolute -bottom-[8%] left-1/2 w-[120%] -translate-x-1/2 text-moss-900/10">
        <Logo className="h-auto w-full" />
      </div>

      <div className="relative mx-auto max-w-7xl px-6 pt-24 pb-10 md:px-10">
        {/* Celular: las dos listas de links lado a lado (el pie medía casi
            dos pantallas). */}
        <div className="grid grid-cols-2 gap-x-6 gap-y-12 md:grid-cols-[1.4fr_1fr_1fr_1fr] md:gap-14">
          <div className="col-span-2 max-w-xs md:col-span-1">
            <p className="font-display text-3xl leading-tight text-moss-900">
              Construimos confianza.
              <br />
              Desarrollamos futuro.
            </p>
            <p className="mt-6 text-sm text-moss-700/80">
              Estudio inmobiliario en San Rafael, trabajando en toda Mendoza.
            </p>
          </div>

          <FooterCol
            title="Propiedades"
            items={[
              ["Casas", "/propiedades/tipo/casas"],
              ["Departamentos", "/propiedades/tipo/departamentos"],
              ["Terrenos / Lotes", "/propiedades/tipo/terrenos"],
              ["Fincas", "/propiedades/tipo/fincas"],
              ["Complejo de cabañas", "/propiedades/tipo/complejos-de-cabanas"],
            ]}
          />
          <FooterCol
            title="Servicios"
            items={[
              ["Compra / Venta", "/propiedades"],
              ["Tasaciones", "/tasaciones"],
              ["Asesoramiento", "/contacto"],
              ["Alquileres / Administración", "/contacto"],
              ["Sobre nosotras", "/nosotras"],
            ]}
          />

          <div className="col-span-2 md:col-span-1">
            <h2 className="text-eyebrow font-sans leading-normal text-moss-700">Contacto</h2>
            <ul className="mt-4 text-sm md:mt-5 md:space-y-3">
              <li>
                <a
                  href={`mailto:${CONTACT.email}`}
                  className="inline-flex min-h-10 items-center break-all text-moss-900/80 transition-colors hover:text-moss-900 md:min-h-0"
                >
                  {CONTACT.email}
                </a>
              </li>
              <li>
                <a
                  href={`https://wa.me/${CONTACT.phoneHref}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-10 items-center text-moss-900/80 transition-colors hover:text-moss-900 md:min-h-0"
                >
                  {CONTACT.phone}
                </a>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-20 flex flex-col gap-4 border-t border-moss-900/10 pt-8 text-xs text-moss-700/70 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-3">
            <Logo className="h-4 w-auto text-moss-700" />
            <span>
              © {new Date().getFullYear()} NÚA Estudio Inmobiliario. Todos los
              derechos reservados.
            </span>
          </div>
          <Link href="/privacidad" className="inline-flex min-h-10 items-center transition-colors hover:text-moss-900 md:min-h-0">
            Política de privacidad
          </Link>
        </div>
      </div>
    </footer>
  );
}

function FooterCol({
  title,
  items,
}: {
  title: string;
  items: [string, string][];
}) {
  return (
    <div>
      <h2 className="text-eyebrow font-sans leading-normal text-moss-700">{title}</h2>
      <ul className="mt-4 text-sm md:mt-5 md:space-y-3">
        {items.map(([label, href]) => (
          <li key={label}>
            <Link
              href={href}
              className="inline-flex min-h-10 items-center text-moss-900/70 transition-colors hover:text-moss-900 md:min-h-0"
            >
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
