export type Operation = "venta" | "alquiler" | "temporal";
export type PropertyType =
  // Viviendas
  | "casa"
  | "chalet"
  | "casa-quinta"
  | "departamento"
  | "monoambiente"
  | "ph"
  | "cabana"
  // Terrenos y campos
  | "terreno"
  | "finca"
  | "campo"
  // Comerciales
  | "local"
  | "oficina"
  | "galpon"
  | "cochera"
  // Negocios
  | "cabanas"
  | "hotel"
  | "fondo-de-comercio"
  | "llave-de-negocio"
  | "negocio-especial";

/** Moneda del precio: las ventas suelen ir en dólares y los alquileres en pesos. */
export type Currency = "USD" | "ARS";
export const CURRENCY_SYMBOLS: Record<Currency, string> = { USD: "US$", ARS: "$" };
export const isCurrency = (v: unknown): v is Currency => v === "USD" || v === "ARS";

/** Unidad del precio en alquiler temporal. */
export type PricePeriod = "noche" | "semana" | "mes";
export const PRICE_PERIOD_LABELS: Record<PricePeriod, string> = {
  noche: "por noche",
  semana: "por semana",
  mes: "por mes",
};

export type Property = {
  slug: string;
  title: string;
  operation: Operation;
  type: PropertyType;
  price: number;
  /** Solo alquiler temporal: el precio es por noche, semana o mes (por defecto, noche). */
  pricePeriod?: PricePeriod;
  currency: Currency;
  location: string; // dirección legible
  zone: string; // barrio / localidad para filtro
  city: string;
  area: number; // m2 — superficie del terreno / total del lote
  coveredArea?: number; // m2 — superficie cubierta (construida)
  semiCoveredArea?: number; // m2 — superficie semicubierta (galerías, quinchos, cocheras techadas)
  bedrooms?: number;
  bathrooms?: number;
  services: string[];
  amenities?: string[];
  image: string; // portada (= images[0])
  images?: string[]; // galería completa; la primera es la principal
  featured: boolean;
  description: string;
  highlights?: string[];
  /** [lat, lng] — geolocalizadas desde la dirección. */
  coords?: [number, number];
  /** Contorno del lote dibujado en el admin: lista de vértices [lat, lng]. */
  boundary?: [number, number][];
  /**
   * Borrador: se ve en el admin pero NO en la web pública. Se guarda como
   * opcional para que las propiedades ya cargadas sigan publicadas.
   */
  draft?: boolean;
  /**
   * Estado comercial. Opcional: las ya cargadas cuentan como disponibles.
   * Una vendida sigue publicada (prueba social y los links viejos no dan 404)
   * pero va al final y sale del mapa.
   */
  status?: SaleStatus;
  /** Cuándo se cargó (ISO). Las anteriores al campo no lo tienen. */
  createdAt?: string;
  /** Precio antes de la última baja, para mostrar "Bajó de precio". */
  previousPrice?: number;
  /** Cuándo bajó el precio (ISO). */
  priceDroppedAt?: string;
};

/** Nombre compartido entre la foto de la tarjeta y la de la ficha: el
 *  navegador anima una hacia la otra al entrar (<ViewTransition>). */
export const photoTransitionName = (slug: string) => `foto-${slug}`;

const DAY = 24 * 60 * 60 * 1000;
/** Días que una propiedad lleva la etiqueta "Nuevo". */
export const NEW_DAYS = 15;
/** Días que se muestra "Bajó de precio" después de la baja. */
export const PRICE_DROP_DAYS = 60;

/** Cargada hace menos de NEW_DAYS días. */
export function isNew(p: Pick<Property, "createdAt">, now = Date.now()) {
  if (!p.createdAt) return false;
  const t = Date.parse(p.createdAt);
  return Number.isFinite(t) && now - t < NEW_DAYS * DAY;
}

/** Baja de precio vigente: precio anterior y porcentaje. */
export function priceDrop(
  p: Pick<Property, "price" | "previousPrice" | "priceDroppedAt">,
  now = Date.now()
): { from: number; pct: number } | null {
  if (!p.previousPrice || !p.price || p.previousPrice <= p.price) return null;
  const t = p.priceDroppedAt ? Date.parse(p.priceDroppedAt) : NaN;
  if (!Number.isFinite(t) || now - t > PRICE_DROP_DAYS * DAY) return null;
  return {
    from: p.previousPrice,
    pct: Math.round((1 - p.price / p.previousPrice) * 100),
  };
}

export type SaleStatus = "disponible" | "reservada" | "vendida";

export const SALE_STATUSES: SaleStatus[] = ["disponible", "reservada", "vendida"];

export function saleStatus(p: Pick<Property, "status">): SaleStatus {
  return p.status ?? "disponible";
}

/** Alquiler (mensual o temporal): se dice "alquilada", no "vendida". */
export function isRental(operation: Operation | undefined) {
  return operation === "alquiler" || operation === "temporal";
}

/** "Vendida" en venta, "Alquilada" en alquiler y alquiler temporal. */
export function saleStatusLabel(p: Pick<Property, "status" | "operation">): string {
  const s = saleStatus(p);
  if (s === "reservada") return "Reservada";
  if (s === "vendida") return isRental(p.operation) ? "Alquilada" : "Vendida";
  return "Disponible";
}

/** Orden para listados: disponibles primero, después reservadas, al final vendidas. */
export function saleRank(p: Pick<Property, "status">): number {
  return SALE_STATUSES.indexOf(saleStatus(p));
}

/**
 * Propiedades visibles en la web pública (excluye borradores).
 * Usar SIEMPRE en páginas públicas; el admin trabaja con la lista completa.
 */
export function publishedProperties(list: Property[]): Property[] {
  return list.filter((p) => !p.draft);
}

/** Galería de una propiedad (retrocompatible con `image` único). */
export function propertyImages(p: Pick<Property, "image" | "images">): string[] {
  if (p.images && p.images.length) return p.images;
  return p.image ? [p.image] : [];
}

/** Láminas como máximo en el carrusel de Instagram (permite 20; con 10 alcanza). */
export const CAROUSEL_MAX = 10;

/**
 * Fotos del carrusel para el feed: primero la elegida como portada y después
 * las demás en el orden de la galería.
 */
export function carouselPhotos(images: string[], cover: number): string[] {
  if (!images.length) return [];
  const c = Math.min(Math.max(cover, 0), images.length - 1);
  return [images[c], ...images.filter((_, i) => i !== c)].slice(0, CAROUSEL_MAX);
}

export type SiteSettings = {
  contact: { email: string; phone: string; phoneHref: string };
  /** Orden de las destacadas en la portada (slugs). Las que no estén, al final. */
  featuredOrder?: string[];
  about: {
    paragraphs: string[];
    pillars: string[];
    /** Descripción de cada pilar, por nombre (se muestra en /nosotras). */
    pillarTexts?: Record<string, string>;
    teamImage: string;
    mission: string;
    vision: string;
    values: string;
  };
};

/**
 * Descripciones por defecto de los pilares (editables en el admin).
 * Reutilizan los textos que ya tenía /nosotras; la de "Compromiso" es nueva
 * y absorbe "Transparencia", la tarjeta que no coincidía con los pilares.
 */
export const DEFAULT_PILLAR_TEXTS: Record<string, string> = {
  Cercanía: "Escucha atenta en cada etapa del proceso.",
  Energía: "Energía puesta en cada operación.",
  Compromiso: "Seriedad y transparencia en cada paso.",
  Acompañamiento: "Detrás de cada venta hay una historia.",
};

/** Descripción de un pilar: la editada en el admin o la de por defecto. */
export function pillarText(about: SiteSettings["about"], pillar: string) {
  return about.pillarTexts?.[pillar] ?? DEFAULT_PILLAR_TEXTS[pillar] ?? "";
}

/** El orden de las claves es el de los listados y selectores. */
export const TYPE_LABELS: Record<PropertyType, string> = {
  casa: "Casa",
  chalet: "Chalet",
  "casa-quinta": "Casa quinta",
  departamento: "Departamento",
  monoambiente: "Monoambiente",
  ph: "PH",
  cabana: "Cabaña",
  terreno: "Terreno / Lote",
  finca: "Finca",
  campo: "Campo",
  local: "Local comercial",
  oficina: "Oficina",
  galpon: "Galpón",
  cochera: "Cochera",
  cabanas: "Complejo de cabañas",
  hotel: "Hotel",
  "fondo-de-comercio": "Fondo de comercio",
  "llave-de-negocio": "Llave de negocio",
  "negocio-especial": "Negocio especial",
};

/** Grupos para el selector de tipo del admin (son muchos para una lista suelta). */
export const TYPE_GROUPS: { label: string; types: PropertyType[] }[] = [
  { label: "Viviendas", types: ["casa", "chalet", "casa-quinta", "departamento", "monoambiente", "ph", "cabana"] },
  { label: "Terrenos y campos", types: ["terreno", "finca", "campo"] },
  { label: "Comerciales", types: ["local", "oficina", "galpon", "cochera"] },
  { label: "Negocios", types: ["cabanas", "hotel", "fondo-de-comercio", "llave-de-negocio", "negocio-especial"] },
];

export const OPERATION_LABELS: Record<Operation, string> = {
  venta: "Venta",
  alquiler: "Alquiler",
  temporal: "Alquiler temporal",
};

/* Validan lo que llega de un formulario o de la URL. `x in obj` no sirve:
   también da true con "constructor" o "toString". */
export const isPropertyType = (v: unknown): v is PropertyType =>
  typeof v === "string" && Object.hasOwn(TYPE_LABELS, v);
export const isOperation = (v: unknown): v is Operation =>
  typeof v === "string" && Object.hasOwn(OPERATION_LABELS, v);
export const isPricePeriod = (v: unknown): v is PricePeriod =>
  typeof v === "string" && Object.hasOwn(PRICE_PERIOD_LABELS, v);

/** Seed data — used to initialise the store the first time. */
export const seedProperties: Property[] = [
  {
    slug: "terreno-25-de-mayo",
    title: "Terreno céntrico en venta · 300 m² sobre calle 25 de Mayo",
    operation: "venta",
    type: "terreno",
    price: 90000,
    currency: "USD",
    location: "25 de Mayo 172 — Ciudad",
    zone: "Ciudad",
    city: "San Rafael",
    area: 300,
    services: ["Luz", "Agua", "Gas"],
    image: "/images/properties/terreno-25demayo.webp",
    featured: true,
    description:
      "Excelente terreno de 300 m² sobre calle 25 de Mayo, en pleno centro de San Rafael. Una oportunidad única para desarrollar tu proyecto —vivienda o comercial— en una de las zonas más buscadas de la ciudad, con todos los servicios disponibles y a pasos de todo.",
    highlights: [
      "Ubicación céntrica premium",
      "Todos los servicios en el frente",
      "Apto vivienda o comercio",
    ],
    coords: [-34.6176, -68.3319],
  },
  {
    slug: "casa-fincas-del-diamante",
    title: "Casa en Fincas del Diamante · Diseño, naturaleza y calidad de vida",
    operation: "venta",
    type: "casa",
    price: 162500,
    currency: "USD",
    location: "Club de Campo Fincas del Diamante — Los Filtros 8.500",
    zone: "Fincas del Diamante",
    city: "San Rafael",
    area: 1303,
    coveredArea: 185,
    bedrooms: 2,
    bathrooms: 2,
    services: ["Luz", "Agua"],
    amenities: ["Piscina", "Cancha de pádel y fútbol", "SUM", "Bar"],
    image: "/images/properties/casa-fincas-diamante.webp",
    featured: true,
    description:
      "Casa de diseño en el exclusivo Club de Campo Fincas del Diamante, donde la arquitectura se integra con la naturaleza. Amplios espacios, luz natural y una calidad de vida incomparable dentro de un entorno seguro con amenities de primer nivel.",
    highlights: [
      "Club de campo con seguridad 24hs",
      "Diseño integrado al paisaje",
      "Amenities de primer nivel",
    ],
    coords: [-34.655, -68.39],
  },
  {
    slug: "terreno-desarrollo-urbanistico",
    title: "Terreno con potencial de desarrollo urbanístico a 12 min del centro",
    operation: "venta",
    type: "terreno",
    price: 70000,
    currency: "USD",
    location: "Patricias Mendocinas 3111",
    zone: "Periurbano",
    city: "San Rafael",
    area: 50199,
    services: ["Luz", "Agua", "Pozo"],
    image: "/images/properties/terreno-urbanistico.webp",
    featured: true,
    description:
      "Gran extensión de más de 5 hectáreas con enorme potencial de desarrollo urbanístico, a solo 12 minutos del centro de San Rafael. Ideal para loteo, emprendimiento inmobiliario o proyecto productivo. Una inversión con proyección a futuro.",
    highlights: [
      "50.199 m² de superficie",
      "A 12 minutos del centro",
      "Potencial de loteo / desarrollo",
    ],
    coords: [-34.602, -68.355],
  },
  {
    slug: "casa-familiar-barrio-garbin",
    title: "Amplia casa familiar en Barrio Garbín · Comodidad y diseño",
    operation: "venta",
    type: "casa",
    price: 365000,
    currency: "USD",
    location: "Montecaseros 2280 — Barrio Garbín",
    zone: "Barrio Garbín",
    city: "San Rafael",
    area: 778,
    coveredArea: 320,
    bedrooms: 4,
    bathrooms: 4,
    services: ["Luz", "Agua", "Gas"],
    amenities: ["Piscina"],
    image: "/images/properties/casa-garbin.webp",
    featured: true,
    description:
      "Amplia casa familiar en el consolidado Barrio Garbín, pensada para el confort de toda la familia. Cuatro dormitorios, cuatro baños, espacios generosos y una excelente ubicación que combina tranquilidad residencial con cercanía a servicios.",
    highlights: [
      "4 dormitorios y 4 baños",
      "Amplio lote de 778 m²",
      "Barrio residencial consolidado",
    ],
    coords: [-34.609, -68.341],
  },
  {
    slug: "chalet-barrio-sat",
    title: "Exclusivo chalet en Barrio SAT · Diseño, confort y calidad premium",
    operation: "venta",
    type: "casa",
    price: 590000,
    currency: "USD",
    location: "Libertad 1513 — Barrio SAT",
    zone: "Barrio SAT",
    city: "San Rafael",
    area: 298,
    coveredArea: 260,
    bedrooms: 4,
    bathrooms: 3,
    services: ["Luz", "Agua", "Gas"],
    amenities: ["Piscina climatizada", "Calefacción centralizada"],
    image: "/images/properties/chalet-sat.webp",
    featured: true,
    description:
      "Exclusivo chalet en Barrio SAT que redefine el concepto de vivienda premium. Diseño arquitectónico de autor, terminaciones de máxima calidad, piscina climatizada y calefacción centralizada. Confort, privacidad y distinción en cada detalle.",
    highlights: [
      "Piscina climatizada",
      "Calefacción centralizada",
      "Terminaciones premium",
    ],
    coords: [-34.628, -68.338],
  },
  {
    slug: "departamento-amoblado-mendoza",
    title: "Departamento amoblado en excelente estado · Ciudad de Mendoza",
    operation: "venta",
    type: "departamento",
    price: 98000,
    currency: "USD",
    location: "José Federico Moreno 898, esq. Vicente López",
    zone: "Ciudad de Mendoza",
    city: "Mendoza",
    area: 110,
    bedrooms: 2,
    bathrooms: 2,
    services: ["Luz", "Agua", "Gas"],
    image: "/images/properties/depto-mendoza.webp",
    featured: false,
    description:
      "Departamento amoblado en excelente estado en plena Ciudad de Mendoza, sobre calle José Federico Moreno esquina Vicente López. Listo para habitar o rentar, con una ubicación inmejorable a metros de todo. Ideal como primera vivienda o inversión.",
    highlights: [
      "Totalmente amoblado",
      "Ubicación céntrica en Mendoza",
      "Listo para habitar o rentar",
    ],
    coords: [-32.8908, -68.8272],
  },
];

export const defaultSettings: SiteSettings = {
  contact: {
    email: "fq.nuaestudioinmobiliario@gmail.com",
    phone: "+54 9 260 400 3217",
    phoneHref: "5492604003217",
  },
  about: {
    paragraphs: [
      "Creemos que una propiedad no es solo una operación: es una decisión importante en la vida de una persona. Nacimos con la convicción de hacer las cosas de otra manera.",
      "Con compromiso real, escucha atenta y una mirada profesional que prioriza la confianza por sobre la urgencia. Estamos en San Rafael y trabajamos en toda Mendoza, conectando oportunidades con personas y construyendo relaciones que perduran.",
    ],
    pillars: ["Cercanía", "Energía", "Compromiso", "Acompañamiento"],
    pillarTexts: DEFAULT_PILLAR_TEXTS,
    teamImage: "/images/equipo-lg.webp",
    mission:
      "Brindar un servicio inmobiliario profesional y personalizado, basado en la confianza, la transparencia y el acompañamiento real en cada etapa del proceso. Trabajamos desde San Rafael hacia toda Mendoza, priorizando relaciones sólidas por sobre operaciones rápidas.",
    vision:
      "Consolidarnos como una marca inmobiliaria de referencia en Mendoza por nuestra forma de trabajar: cercana, consciente y estratégica. Aspiramos a crecer fortaleciendo vínculos duraderos y manteniendo una identidad clara, coherente y confiable.",
    values:
      "Confianza, transparencia, compromiso y acompañamiento. Energía puesta en cada proceso, entendiendo que detrás de cada decisión hay historias, proyectos y nuevos comienzos.",
  },
};

/* --------------------------- pure helpers --------------------------- */

/** High-resolution (sharpened) variant for full-bleed heroes. */
export function heroImage(p: Pick<Property, "image">) {
  // Cloudinary: inject a wide + sharpen transform right after /upload/.
  if (p.image.includes("res.cloudinary.com")) {
    return p.image.replace(
      "/upload/",
      "/upload/w_2600,c_limit,e_sharpen:60,f_auto,q_auto/"
    );
  }
  // Local files: use the pre-generated -lg variant.
  return p.image.replace(/\.webp$/i, "-lg.webp");
}

export function pickFeatured(list: Property[], order: string[] = []) {
  // En portada solo lo que se puede comprar o alquilar.
  const active = list.filter((p) => saleStatus(p) !== "vendida");
  const featured = sortByOrder(active.filter((p) => p.featured), order);
  return featured.length > 0 ? featured : active.slice(0, 6);
}

/** Ordena según la lista de slugs elegida en el admin; el resto, como estaba. */
export function sortByOrder(list: Property[], order: string[] = []) {
  const pos = (slug: string) => {
    const i = order.indexOf(slug);
    return i === -1 ? Number.MAX_SAFE_INTEGER : i;
  };
  return list
    .map((p, i) => ({ p, i }))
    .sort((a, b) => pos(a.p.slug) - pos(b.p.slug) || a.i - b.i)
    .map((x) => x.p);
}

export function getZones(list: Property[]) {
  return Array.from(new Set(list.map((p) => p.zone))).sort();
}

export function findProperty(list: Property[], slug: string) {
  return list.find((p) => p.slug === slug);
}

export function getRelated(list: Property[], slug: string, count = 3) {
  const current = findProperty(list, slug);
  return list
    .filter((p) => p.slug !== slug)
    .sort((a, b) => {
      const at = a.type === current?.type ? 0 : 1;
      const bt = b.type === current?.type ? 0 : 1;
      return (
        saleRank(a) - saleRank(b) ||
        at - bt ||
        Number(b.featured) - Number(a.featured)
      );
    })
    .slice(0, count);
}

/**
 * Precio para mostrar. Sin precio cargado dice "Consultar" (antes publicaba
 * "US$ 0"); en pesos va con "$"; los alquileres llevan "/mes" y los
 * temporales "/noche" (o lo que se haya elegido).
 */
export function formatPrice(
  p: Pick<Property, "price"> & {
    currency?: Currency;
    operation?: Operation;
    pricePeriod?: PricePeriod;
  }
) {
  if (!p.price || p.price <= 0) return "Consultar";
  const symbol = CURRENCY_SYMBOLS[p.currency ?? "USD"] ?? "US$";
  const base = `${symbol} ${p.price.toLocaleString("es-AR")}`;
  if (p.operation === "alquiler") return `${base}/mes`;
  if (p.operation === "temporal") return `${base}/${p.pricePeriod ?? "noche"}`;
  return base;
}

/** "1 baño" / "2 baños": cantidad con el sustantivo en el número correcto. */
export function plural(n: number, one: string, many: string) {
  return `${n} ${n === 1 ? one : many}`;
}

/** "Barrio · Ciudad", sin repetir cuando son iguales ("San Rafael · San Rafael"). */
export function placeLabel(zone: string | undefined, city: string) {
  if (!zone || zone.trim().toLowerCase() === city.trim().toLowerCase()) return city;
  return `${zone} · ${city}`;
}

/** Separa la descripción en párrafos respetando los saltos de línea cargados. */
export function paragraphs(text: string): string[] {
  return text
    .split(/\n\s*\n|\n/)
    .map((t) => t.trim())
    .filter(Boolean);
}

export function formatArea(m2: number) {
  return `${m2.toLocaleString("es-AR")} m²`;
}
