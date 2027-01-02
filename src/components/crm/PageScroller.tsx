"use client";

import { usePathname } from "next/navigation";
import { useLayoutEffect, useRef } from "react";

/**
 * Lo que se desplaza bajo la barra general: el encabezado de la página
 * (TopBar) se va junto con el contenido. Las páginas `fill` ocupan el alto
 * justo y se desplazan por dentro.
 */
export function PageScroller({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const scroller = useRef<HTMLDivElement>(null);

  // No se desmonta al cambiar de página: cada una parte desde arriba, salvo
  // que el enlace apunte a una sección (#visitas).
  useLayoutEffect(() => {
    if (!window.location.hash) scroller.current?.scrollTo(0, 0);
  }, [pathname]);

  return (
    <div ref={scroller} className="crm-page">
      {children}
    </div>
  );
}
