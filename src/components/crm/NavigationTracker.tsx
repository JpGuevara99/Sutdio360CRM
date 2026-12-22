"use client";

import { useEffect, useRef } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import {
  currentEntry,
  lastRecordedEntry,
  recordNavigation,
} from "@/lib/crm/nav-history";

/** Registra cada página visitada para el botón "Volver" de la barra superior. */
export function NavigationTracker() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const search = searchParams.toString();
  const browserBackRef = useRef(false);

  useEffect(() => {
    // Flecha atrás/adelante del navegador. Ignora los cambios de solo #anclaje.
    function onPopState() {
      if (currentEntry() !== lastRecordedEntry()) browserBackRef.current = true;
    }
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  useEffect(() => {
    recordNavigation(currentEntry(), browserBackRef.current);
    browserBackRef.current = false;
  }, [pathname, search]);

  return null;
}
