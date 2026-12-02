"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import Lenis from "lenis";
import { gsap, ScrollTrigger, prefersReducedMotion } from "@/lib/gsap";

/**
 * Lenis smooth scroll wired into GSAP's ticker so ScrollTrigger stays in sync.
 * Handles scroll reset + ScrollTrigger.refresh on client-side navigation and
 * once images finish loading. Respects prefers-reduced-motion.
 */
export default function SmoothScroll({
  children,
}: {
  children: React.ReactNode;
}) {
  const lenisRef = useRef<Lenis | null>(null);
  // true cuando el cambio de ruta vino de Atrás/Adelante del navegador.
  const fromHistory = useRef(false);
  const pathname = usePathname();
  const isAdmin = pathname?.startsWith("/admin");

  useEffect(() => {
    if (prefersReducedMotion() || isAdmin) return;
    // Pantallas táctiles: el scroll nativo del teléfono ya es fluido y Lenis
    // no lo suaviza (solo agrega trabajo en cada cuadro). Se deja el nativo y
    // se recalculan las animaciones de scroll cuando terminan de cargar las fotos.
    if (window.matchMedia("(hover: none) and (pointer: coarse)").matches) {
      const refresh = () => ScrollTrigger.refresh();
      window.addEventListener("load", refresh);
      const t = setTimeout(refresh, 600);
      return () => {
        window.removeEventListener("load", refresh);
        clearTimeout(t);
      };
    }

    const lenis = new Lenis({
      duration: 1.1,
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      smoothWheel: true,
      touchMultiplier: 1.4,
    });
    lenisRef.current = lenis;

    lenis.on("scroll", ScrollTrigger.update);

    const raf = (time: number) => lenis.raf(time * 1000);
    gsap.ticker.add(raf);
    gsap.ticker.lagSmoothing(0);

    // Refresh once everything (fonts, images) has settled.
    const onLoad = () => ScrollTrigger.refresh();
    window.addEventListener("load", onLoad);
    const settle = setTimeout(() => ScrollTrigger.refresh(), 600);

    // Smooth-scroll same-page anchor links.
    const onClick = (e: MouseEvent) => {
      const target = (e.target as HTMLElement)?.closest(
        'a[href^="#"]'
      ) as HTMLAnchorElement | null;
      if (!target) return;
      const id = target.getAttribute("href");
      if (!id || id === "#") return;
      const el = document.querySelector(id);
      if (el) {
        e.preventDefault();
        lenis.scrollTo(el as HTMLElement, { offset: 0, duration: 1.4 });
      }
    };
    document.addEventListener("click", onClick);

    // Menú y visor de fotos piden pausar el scroll de fondo: Lenis no respeta
    // body{overflow:hidden}, así que hay que detenerlo explícitamente.
    const onLock = (e: Event) =>
      (e as CustomEvent<boolean>).detail ? lenis.stop() : lenis.start();
    window.addEventListener("nua:scroll-lock", onLock);

    return () => {
      window.removeEventListener("nua:scroll-lock", onLock);
      document.removeEventListener("click", onClick);
      window.removeEventListener("load", onLoad);
      clearTimeout(settle);
      gsap.ticker.remove(raf);
      lenis.destroy();
      lenisRef.current = null;
    };
  }, [isAdmin]);

  useEffect(() => {
    const onPop = () => {
      fromHistory.current = true;
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  // On route change: jump to top and recompute trigger positions.
  // Excepto al volver con Atrás: ahí se respeta la posición que tenía el
  // visitante (si no, volver de una ficha lo tira al principio del listado).
  useEffect(() => {
    if (fromHistory.current) {
      fromHistory.current = false;
    } else {
      const lenis = lenisRef.current;
      if (lenis) lenis.scrollTo(0, { immediate: true });
      else window.scrollTo(0, 0);
    }

    // Let the new page paint, then refresh (twice: layout + images).
    const t1 = setTimeout(() => ScrollTrigger.refresh(), 100);
    const t2 = setTimeout(() => ScrollTrigger.refresh(), 500);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [pathname]);

  return <>{children}</>;
}
