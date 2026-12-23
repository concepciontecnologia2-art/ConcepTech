// Datos de la tienda ya listos en el servidor (sin pantalla de "cargando").
// Se guardan 5 minutos en la caché de Next: la base de datos se consulta como mucho una vez cada
// 5 minutos por dato, sin importar cuántas visitas haya. Al editar un artículo se renuevan solos (revalidateTag).
import { unstable_cache } from "next/cache";
import { query, queryOne } from "@/lib/db";

// En el build de Vercel una falla de la base no debe romper el deploy: la página se arma vacía y se corrige a los pocos minutos.
const enBuild = () => process.env.NEXT_PHASE === "phase-production-build";

export const getPublicProducts = unstable_cache(
  async () => {
    const rows: any[] = await query(`
      SELECT p.*, c.name AS category_name, c.icon AS category_icon, s.name AS subcategory_name
        FROM products p
        JOIN categories c ON c.id = p.category_id
        LEFT JOIN subcategories s ON s.id = p.subcategory_id
       WHERE p.available = TRUE
       ORDER BY p.featured DESC, p.is_new DESC, p.name`);
    for (const r of rows) { delete r.cost_price; delete r.supplier_id; }
    return rows;
  },
  ["pub-products-v2"],
  { revalidate: 300, tags: ["products"] }
);

export const getPublicCategories = unstable_cache(
  async () => query(`
    SELECT c.*,
      json_agg(json_build_object('id',s.id,'name',s.name,'slug',s.slug) ORDER BY s.sort_order)
        FILTER (WHERE s.id IS NOT NULL) AS subcategories
    FROM categories c
    LEFT JOIN subcategories s ON s.category_id = c.id
    GROUP BY c.id ORDER BY c.sort_order`),
  ["pub-categories-v2"],
  { revalidate: 600, tags: ["categories", "products"] }
);

const productoPorId = unstable_cache(
  async (id: number) => {
    const product: any = await queryOne(
      `SELECT p.*, c.name AS category_name, c.icon AS category_icon
         FROM products p JOIN categories c ON c.id = p.category_id WHERE p.id = $1`, [id]);
    if (!product) return { product: null, images: [] as string[] };
    delete product.cost_price; delete product.supplier_id;
    const extra: any[] = await query(`SELECT image_url FROM product_images WHERE product_id=$1 ORDER BY created_at ASC`, [id]);
    return { product, images: extra.map((i) => i.image_url as string) };
  },
  ["pub-product-v2"],
  { revalidate: 300, tags: ["products"] }
);

/** Home: { products, categories } o null si la base falló (la pantalla los pide sola) */
export async function homeData() {
  try {
    const [products, categories] = await Promise.all([getPublicProducts(), getPublicCategories()]);
    return { products, categories };
  } catch (e) {
    if (enBuild()) return { products: [], categories: [] };
    throw e;
  }
}

/** Ficha de producto: undefined = no se pudo leer (la pantalla lo pide sola) · product null = no existe */
export async function productoData(rawId: string) {
  if (!/^\d{1,9}$/.test(rawId)) return { product: null, images: [] as string[] };
  try { return await productoPorId(Number(rawId)); }
  catch { return undefined; }
}
