import HomeClient from "@/components/store/HomeClient";
import { homeData } from "@/lib/publicData";

// Página armada en el servidor y guardada 5 minutos: se abre al instante y casi no toca la base de datos.
export const revalidate = 300;

export default async function HomePage() {
  try {
    const { products, categories } = await homeData();
    return <HomeClient products={products} categories={categories} />;
  } catch {
    return <HomeClient products={[]} categories={[]} reload />;
  }
}
