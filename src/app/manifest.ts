import type { MetadataRoute } from "next";

/** Permite "Agregar a inicio" en el celular y abrir el CRM como app. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Studio360 CRM",
    short_name: "Studio360",
    description: "CRM Studio360 — leads, visitas, cotizaciones y Smart Optimizer",
    start_url: "/",
    display: "standalone",
    background_color: "#f6f7fb",
    theme_color: "#5932ea",
    icons: [
      { src: "/apple-icon.png", sizes: "180x180", type: "image/png" },
      { src: "/favicon.ico", sizes: "any", type: "image/x-icon" },
    ],
  };
}
