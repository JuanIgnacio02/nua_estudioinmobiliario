"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { MapContainer, Marker, Polygon, Popup, useMap } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import StreetTiles from "@/components/StreetTiles";
import MobileMapGuard from "@/components/MobileMapGuard";
import { useMapZoom } from "@/components/EdgeLabels";
import { formatPrice, TYPE_LABELS, type Property } from "@/lib/properties";

type Pin = { property: Property; pos: [number, number] };

// Price-pill marker in brand moss green; grows + darkens when active.
function priceIcon(label: string, active: boolean) {
  return L.divIcon({
    className: `nua-pin${active ? " nua-pin--active" : ""}`,
    html: `<div class="nua-pin__pill">${label}</div><span class="nua-pin__tip"></span>`,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  });
}

/** Burbuja con la cantidad de propiedades agrupadas. */
function clusterIcon(count: number) {
  return L.divIcon({
    className: "nua-pin nua-cluster",
    html: `<div class="nua-cluster__bubble"><strong>${count}</strong><span>propiedades</span></div>`,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  });
}

/*
 * Agrupa los precios que en pantalla se pisarían (en el celular, con 30
 * propiedades en San Rafael, eran una mancha ilegible). Se calcula en píxeles
 * al zoom actual: al acercarse, los grupos se separan solos. La propiedad
 * activa nunca se agrupa (tiene que poder abrir su globito).
 */
const CLUSTER_DX = 92; // ~ancho de una etiqueta de precio
const CLUSTER_DY = 56; // alto de una etiqueta con aire (y la burbuja mide ~70)
const CLUSTER_MAX_ZOOM = 17;

type Group = { pins: Pin[]; x: number; y: number };

function groupPins(map: L.Map, pins: Pin[], zoom: number, activeSlug: string | null): Group[] {
  const groups: Group[] = [];
  for (const pin of pins) {
    const pt = map.project(pin.pos, zoom);
    const alone = zoom >= CLUSTER_MAX_ZOOM || pin.property.slug === activeSlug;
    const near = alone
      ? undefined
      : groups.find(
          (g) =>
            g.pins[0].property.slug !== activeSlug &&
            Math.abs(g.x - pt.x) < CLUSTER_DX &&
            Math.abs(g.y - pt.y) < CLUSTER_DY
        );
    if (near) {
      near.pins.push(pin);
      // El centro del grupo se mueve al promedio.
      near.x += (pt.x - near.x) / near.pins.length;
      near.y += (pt.y - near.y) / near.pins.length;
    } else {
      groups.push({ pins: [pin], x: pt.x, y: pt.y });
    }
  }
  // Al moverse los centros, dos grupos pueden quedar encimados: se juntan
  // hasta que no quede ninguno pisado.
  for (let merged = true; merged; ) {
    merged = false;
    for (let i = 0; i < groups.length && !merged; i++) {
      for (let j = i + 1; j < groups.length && !merged; j++) {
        const a = groups[i];
        const b = groups[j];
        const hasActive = [a, b].some((g) => g.pins.some((p) => p.property.slug === activeSlug));
        if (hasActive || zoom >= CLUSTER_MAX_ZOOM) continue;
        // Las burbujas miden ~70 px: entre grupos hace falta más distancia
        // que entre dos etiquetas de precio.
        const bubble = a.pins.length > 1 || b.pins.length > 1;
        const dy = bubble ? 78 : CLUSTER_DY;
        if (Math.abs(a.x - b.x) < CLUSTER_DX && Math.abs(a.y - b.y) < dy) {
          const n = a.pins.length + b.pins.length;
          a.x = (a.x * a.pins.length + b.x * b.pins.length) / n;
          a.y = (a.y * a.pins.length + b.y * b.pins.length) / n;
          a.pins.push(...b.pins);
          groups.splice(j, 1);
          merged = true;
        }
      }
    }
  }
  return groups;
}

function PinLayer({
  pins,
  activeSlug,
  onSelect,
  markerRefs,
}: {
  pins: Pin[];
  activeSlug: string | null;
  onSelect?: (slug: string | null) => void;
  markerRefs: React.MutableRefObject<Record<string, L.Marker | null>>;
}) {
  const map = useMap();
  const zoom = useMapZoom();
  const groups = useMemo(() => groupPins(map, pins, zoom, activeSlug), [map, pins, zoom, activeSlug]);

  return (
    <>
      {groups.map((g) => {
        if (g.pins.length > 1) {
          const key = g.pins.map((p) => p.property.slug).join("|");
          return (
            <Marker
              key={key}
              position={map.unproject([g.x, g.y], zoom)}
              icon={clusterIcon(g.pins.length)}
              eventHandlers={{
                click: () => {
                  // Acercar hasta que entren todas, y como mínimo dos niveles
                  // (si no, un grupo muy repartido casi no se abre).
                  const bounds = L.latLngBounds(g.pins.map((p) => p.pos));
                  const fit = map.getBoundsZoom(bounds, false, L.point(140, 140));
                  map.flyTo(bounds.getCenter(), Math.min(Math.max(fit, zoom + 2), 18), {
                    duration: 0.6,
                  });
                },
              }}
            />
          );
        }
        const { property, pos } = g.pins[0];
        return (
          <Marker
            key={property.slug}
            position={pos}
            icon={priceIcon(formatPrice(property), property.slug === activeSlug)}
            ref={(m) => {
              markerRefs.current[property.slug] = m;
            }}
            eventHandlers={{
              click: () => onSelect?.(property.slug),
            }}
          >
            <Popup>
              <div className="nua-popup">
                {/* 72×72 = el thumbnail del popup compacto (.nua-popup img) */}
                {property.image && (
                  <Image src={property.image} alt={property.title} width={72} height={72} />
                )}
                <div className="nua-popup__body">
                  <span className="nua-popup__type">
                    {TYPE_LABELS[property.type]} · {property.city}
                  </span>
                  <strong>{property.title}</strong>
                  <span className="nua-popup__price">{formatPrice(property)}</span>
                  <Link href={`/propiedades/${property.slug}`}>Ver propiedad →</Link>
                </div>
              </div>
            </Popup>
          </Marker>
        );
      })}
    </>
  );
}

function FlyController({
  activeSlug,
  pins,
  markerRefs,
  initialPoints,
}: {
  activeSlug: string | null;
  pins: Pin[];
  markerRefs: React.MutableRefObject<Record<string, L.Marker | null>>;
  initialPoints: [number, number][];
}) {
  const map = useMap();

  // Fix gray/partial tiles: recompute size once the container has settled,
  // and whenever it resizes. This is the usual cause of a "weak" map.
  useEffect(() => {
    const fix = () => map.invalidateSize({ animate: false });
    const timers = [100, 300, 700, 1200].map((t) => setTimeout(fix, t));
    window.addEventListener("resize", fix);
    const ro = new ResizeObserver(fix);
    ro.observe(map.getContainer());
    return () => {
      timers.forEach(clearTimeout);
      window.removeEventListener("resize", fix);
      ro.disconnect();
    };
  }, [map]);

  // Initial framing on San Rafael (after a tick so size is correct).
  useEffect(() => {
    if (initialPoints.length === 0) return;
    const t = setTimeout(() => {
      map.invalidateSize({ animate: false });
      if (initialPoints.length === 1) map.setView(initialPoints[0], 14);
      else map.fitBounds(initialPoints, { padding: [60, 60], maxZoom: 14 });
    }, 250);
    return () => clearTimeout(t);
  }, [map, initialPoints]);

  // Fly to the active property and open its popup; close it when none.
  useEffect(() => {
    if (!activeSlug) {
      map.closePopup();
      return;
    }
    const pin = pins.find((p) => p.property.slug === activeSlug);
    if (!pin) return;
    map.flyTo(pin.pos, 15, { duration: 1.1 });
    const marker = markerRefs.current[activeSlug];
    if (marker) {
      const t = setTimeout(() => marker.openPopup(), 650);
      return () => clearTimeout(t);
    }
  }, [activeSlug, map, pins, markerRefs]);

  return null;
}

/** De cerca, cada propiedad muestra lo que ocupa su terreno (si está cargado). */
function Footprints({
  pins,
  onSelect,
}: {
  pins: Pin[];
  onSelect?: (slug: string | null) => void;
}) {
  const zoom = useMapZoom();
  if (zoom < 15) return null;
  return (
    <>
      {pins.map(({ property }) =>
        property.boundary && property.boundary.length >= 3 ? (
          <Polygon
            key={property.slug}
            positions={property.boundary}
            pathOptions={{
              color: "#455021",
              weight: 2,
              fillColor: "#acb297",
              fillOpacity: 0.4,
            }}
            eventHandlers={{ click: () => onSelect?.(property.slug) }}
          />
        ) : null
      )}
    </>
  );
}

/*
 * Zoom con la rueda, sin teclas: al hacer clic en el mapa (o arrastrarlo) la
 * rueda pasa a hacer zoom, y al sacar el mouse vuelve a mover la página. Antes
 * había que mantener Ctrl, y casi nadie lo descubría. Ctrl/⌘ + rueda sigue
 * andando sin clic previo.
 */
function WheelZoom({ onHint }: { onHint: (show: boolean) => void }) {
  const map = useMap();
  useEffect(() => {
    const container = map.getContainer();
    let timer: ReturnType<typeof setTimeout> | null = null;
    let active = false;
    const activate = () => {
      active = true;
      map.scrollWheelZoom.enable();
      onHint(false);
    };
    const deactivate = () => {
      active = false;
      map.scrollWheelZoom.disable();
    };
    const onWheel = (e: WheelEvent) => {
      if (active) return; // lo maneja Leaflet (zoom suave hacia el cursor)
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        onHint(false);
        const target = map.getZoom() + (e.deltaY > 0 ? -1 : 1);
        map.setZoomAround(map.mouseEventToLatLng(e), target);
      } else {
        onHint(true);
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => onHint(false), 1600);
      }
    };
    container.addEventListener("wheel", onWheel, { passive: false });
    container.addEventListener("mousedown", activate);
    container.addEventListener("mouseleave", deactivate);
    return () => {
      container.removeEventListener("wheel", onWheel);
      container.removeEventListener("mousedown", activate);
      container.removeEventListener("mouseleave", deactivate);
      if (timer) clearTimeout(timer);
    };
  }, [map, onHint]);
  return null;
}

/** Botón "Recentrar": vuelve al encuadre inicial (San Rafael) de un toque. */
function FitAllButton({ points }: { points: [number, number][] }) {
  const map = useMap();
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    // Que el clic en el botón no llegue al mapa.
    if (ref.current) L.DomEvent.disableClickPropagation(ref.current);
  }, []);
  if (points.length < 2) return null;
  return (
    <button
      ref={ref}
      type="button"
      onClick={() =>
        map.flyToBounds(L.latLngBounds(points), {
          padding: [60, 60],
          maxZoom: 14,
          duration: 0.7,
        })
      }
      className="absolute right-3 top-3 z-[1000] inline-flex min-h-10 items-center gap-2 rounded-full bg-bone px-4 text-xs font-medium text-moss-700 shadow-[0_6px_16px_-6px_rgba(36,41,15,0.5)] transition-colors hover:bg-white"
    >
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
      </svg>
      Recentrar
    </button>
  );
}

export default function PropertiesMap({
  properties,
  activeSlug = null,
  onSelect,
  focusSlug,
  zoom = 12,
}: {
  properties: Property[];
  activeSlug?: string | null;
  onSelect?: (slug: string | null) => void;
  /** When set, show only this property centered on the map. */
  focusSlug?: string;
  zoom?: number;
}) {
  const markerRefs = useRef<Record<string, L.Marker | null>>({});

  const pins = useMemo<Pin[]>(
    () =>
      properties
        .filter(
          (p) =>
            p.coords &&
            (focusSlug ? p.slug === focusSlug : p.operation === "venta")
        )
        .map((p) => ({ property: p, pos: p.coords as [number, number] })),
    [properties, focusSlug]
  );

  const initialPoints = useMemo<[number, number][]>(
    () =>
      focusSlug
        ? pins.map((p) => p.pos)
        : pins
            .filter((p) => p.property.city === "San Rafael")
            .map((p) => p.pos),
    [pins, focusSlug]
  );

  const center = pins[0]?.pos ?? [-34.6176, -68.3319];
  const [hint, setHint] = useState(false);

  return (
    <div className="relative h-full w-full">
    <MapContainer
      center={center}
      zoom={focusSlug ? 14 : zoom}
      scrollWheelZoom={false}
      style={{ height: "100%", width: "100%" }}
      className="h-full w-full"
    >
      <StreetTiles />
      <WheelZoom onHint={setHint} />
      <Footprints pins={pins} onSelect={onSelect} />
      <FlyController
        activeSlug={activeSlug}
        pins={pins}
        markerRefs={markerRefs}
        initialPoints={initialPoints}
      />
      <PinLayer pins={pins} activeSlug={activeSlug} onSelect={onSelect} markerRefs={markerRefs} />
      {!focusSlug && <FitAllButton points={initialPoints} />}
      <MobileMapGuard />
      </MapContainer>

      {/* Aviso: cómo hacer zoom */}
      <div
        className={`pointer-events-none absolute inset-0 z-[1000] flex items-center justify-center transition-opacity duration-300 ${
          hint ? "opacity-100" : "opacity-0"
        }`}
      >
        <span className="rounded-full bg-ink/80 px-5 py-2.5 text-sm font-medium text-bone shadow-lg backdrop-blur">
          Hacé clic en el mapa para hacer zoom con la rueda
        </span>
      </div>
    </div>
  );
}
