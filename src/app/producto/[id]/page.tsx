import ProductoClient from "@/components/store/ProductoClient";
import { productoData } from "@/lib/publicData";

export const revalidate = 300;

export default async function ProductoPage({ params }: { params: any }) {
  const { id } = await params;            // (en Next 14 es un objeto; en 15, una promesa)
  const d = await productoData(String(id));
  return <ProductoClient initialProduct={d ? d.product : undefined} initialImages={d?.images} />;
}
