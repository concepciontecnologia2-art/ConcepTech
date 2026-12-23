import ProductoMayoristaClient from "@/components/store/ProductoMayoristaClient";
import { productoData } from "@/lib/publicData";

export const revalidate = 300;

export default async function ProductoMayoristaPage({ params }: { params: any }) {
  const { id } = await params;
  const d = await productoData(String(id));
  return <ProductoMayoristaClient initialProduct={d ? d.product : undefined} initialImages={d?.images} />;
}
