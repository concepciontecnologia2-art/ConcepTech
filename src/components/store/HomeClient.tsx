"use client";
import { useState, useEffect } from "react";
import StoreFront from "@/components/store/StoreFront";
import { HomeSkeleton } from "@/components/store/Skeletons";

// Los productos llegan ya cargados desde el servidor. El esqueleto se ve hasta que la tienda
// termina de "encenderse" en el navegador (una fracción de segundo) y evita diferencias servidor/navegador.
export default function HomeClient({ products, categories, reload }: { products: any[]; categories: any[]; reload?: boolean }) {
  const [ready, setReady] = useState(false);
  const [data, setData] = useState({ products, categories });
  useEffect(() => {
    setReady(true);
    if (!reload) return;
    // Solo si el servidor no pudo leer la base: se piden por la vía de siempre
    Promise.all([fetch("/api/products").then((r) => r.json()), fetch("/api/categories").then((r) => r.json())])
      .then(([p, c]) => setData({ products: Array.isArray(p) ? p : [], categories: Array.isArray(c) ? c : [] }))
      .catch(() => {});
  }, [reload]);
  if (!ready || (reload && data.products.length === 0)) return <HomeSkeleton />;
  return <StoreFront initialProducts={data.products} categories={data.categories} />;
}
