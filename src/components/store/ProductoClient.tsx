"use client";
import { useState, useEffect } from "react";
import { useParams } from "next/navigation";
import { ProductSkeleton } from "@/components/store/Skeletons";

const fmt = (n:number) => new Intl.NumberFormat("es-AR",{style:"currency",currency:"ARS",maximumFractionDigits:0}).format(n);
const WA = process.env.NEXT_PUBLIC_WHATSAPP!;

function Inner({ initialProduct, initialImages }: { initialProduct?: any | null; initialImages?: string[] }) {
  const { id } = useParams();
  const hay = initialProduct !== undefined;   // el servidor ya trajo el producto
  const [product, setProduct] = useState<any>(hay ? initialProduct : null);
  const [loading, setLoading] = useState(!hay);
  const [qty, setQty] = useState(1);
  const [added, setAdded] = useState(0);          // cuántas unidades de este producto hay en el carrito (0 = nada agregado todavía)
  // Pedido directo desde esta página (queda registrado en Pedidos web)
  const [orderOpen, setOrderOpen] = useState(false);
  const [form, setForm] = useState({ name:"", phone:"", delivery:"pickup", address:"", pay:"transfer" });
  const [sending, setSending] = useState(false);
  const [orderErr, setOrderErr] = useState("");
  const [orderDone, setOrderDone] = useState<{ id:number; waUrl:string } | null>(null);

  // Si ya compró antes, se completan nombre y teléfono
  useEffect(()=>{
    try {
      const u = JSON.parse(localStorage.getItem("user_minorista")||"{}");
      if (u && (u.name||u.phone)) setForm(f=>({...f, name:u.name||"", phone:u.phone||""}));
    } catch {}
  },[]);

  useEffect(()=>{
    if (hay) return;
    fetch(`/api/products/${id}`)
      .then(r=>r.json())
      .then(p=>{ setProduct(p); setLoading(false); })
      .catch(()=>setLoading(false));
  },[id]);

const [images, setImages] = useState<string[]>(hay && initialProduct ? [initialProduct.image_url, ...(initialImages||[])].filter(Boolean) : []);
const [currentImg, setCurrentImg] = useState(0);

useEffect(()=>{
  if (!product || hay) return;
  fetch(`/api/products/${id}/images`)
    .then(r=>r.json())
    .then(imgs=>{
      const urls = [product.image_url, ...imgs.map((i:any)=>i.image_url)].filter(Boolean);
      setImages(urls);
    });
},[product]);


  const handleWsp = () => {
    if (!product) return;
    const msg = encodeURIComponent(`Hola! Me interesa este producto:\n\n*${product.name}*\nPrecio: ${fmt(Number(product.price_retail))}\nCantidad: ${qty}\n\n¿Tienen stock disponible?`);
    window.open(`https://wa.me/${WA}?text=${msg}`,"_blank");
  };

  const GENERIC = "https://images.unsplash.com/photo-1518770660439-4636190af475?w=400&q=80";

  // Agregar al carrito SIN salir de la página: se guarda en el mismo carrito de la tienda (cart_minorista)
  const addToCart = () => {
    if (!product) return;
    const max = Number(product.stock_quantity) || 0;
    try {
      const raw = localStorage.getItem("cart_minorista");
      const cart: any[] = raw ? JSON.parse(raw) : [];
      const ex = cart.find(i=>i.id===product.id);
      const total = Math.min((ex?ex.qty:0)+qty, max);
      if (ex) { ex.qty = total; Object.assign(ex, { price_retail: product.price_retail, stock_quantity: product.stock_quantity }); }
      else cart.push({ ...product, qty: total });
      localStorage.setItem("cart_minorista", JSON.stringify(cart));
      setAdded(total);
    } catch { alert("No se pudo agregar al carrito. Probá de nuevo."); }
  };

  // Pedido directo: se registra en Pedidos web (igual que el de la tienda) y después abre WhatsApp
  const sendOrder = async () => {
    if (!product || sending) return;
    setOrderErr("");
    if (form.name.trim().length < 2) { setOrderErr("Ingresá tu nombre"); return; }
    if (form.phone.replace(/\D/g,"").length < 6) { setOrderErr("Ingresá un teléfono válido"); return; }
    if (form.delivery==="delivery" && !form.address.trim()) { setOrderErr("Falta la dirección de envío"); return; }
    setSending(true);
    try {
      const res = await fetch("/api/orders",{method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({ customer_name:form.name.trim(), phone:form.phone.trim(), sale_type:"retail",
          delivery_type:form.delivery, address:form.delivery==="delivery"?form.address.trim():null,
          items:[{ id:product.id, name:product.name, qty, price:Number(product.price_retail) }],
          total:Number(product.price_retail)*qty })});
      const d = await res.json().catch(()=>({}));
      if (!res.ok) { setOrderErr(d.error || "No pudimos registrar el pedido. Probá de nuevo."); setSending(false); return; }
      try { localStorage.setItem("user_minorista", JSON.stringify({ name:form.name.trim(), phone:form.phone.trim() })); } catch {}
      const pagoMsg = form.pay==="transfer" ? `💳 Alias: Consultar\n\n⚠️ *Adjuntá el comprobante de transferencia para confirmar tu pedido.*` : `💵 *Paga en efectivo al momento de la entrega.*`;
      const unit = Number(product.price_retail);
      const line = qty>1 ? `• ${qty} x ${product.name}\n   ${fmt(unit)} c/u — *${fmt(qty*unit)}*` : `• 1 x ${product.name} — *${fmt(unit)}*`;
      const msg = encodeURIComponent(`🛒 *Concepción Tecnología*\nPedido #${d.id}\n\n👤 ${form.name.trim()}\n📞 ${form.phone.trim()}\n📦 ${form.delivery==="pickup"?"Retira en local":`Envío a: ${form.address.trim()}`}\n💳 Pago: ${form.pay==="transfer"?"Transferencia":"Efectivo"}\n\n*Productos:*\n${line}\n\n*Total: ${fmt(qty*unit)}*\n\n${pagoMsg}`);
      const waUrl = `https://wa.me/${WA}?text=${msg}`;
      setOrderDone({ id:d.id, waUrl });
      window.open(waUrl,"_blank");
    } catch { setOrderErr("Sin conexión. Revisá tu internet y probá de nuevo."); }
    setSending(false);
  };

  if (loading) return <ProductSkeleton />;

  if (!product) return (
    <div style={{minHeight:"100vh",display:"flex",alignItems:"center",justifyContent:"center",fontFamily:"sans-serif",color:"#666"}}>
      <div style={{textAlign:"center"}}>
        <p style={{fontSize:48,marginBottom:16}}>😕</p>
        <p style={{fontSize:18,fontWeight:600,marginBottom:8}}>Producto no encontrado</p>
        <a href="/" style={{color:"#00B4D8",textDecoration:"none",fontSize:14}}>← Volver a la tienda</a>
      </div>
    </div>
  );

  return (
    <div style={{minHeight:"100vh",background:"#ffffff",fontFamily:"'DM Sans',system-ui,sans-serif"}}>
      <style>{`@import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600&family=Syne:wght@700;800&display=swap');*{box-sizing:border-box;margin:0;padding:0}`}</style>

      {/* HEADER */}
      <header style={{position:"sticky",top:0,zIndex:50,background:"#ffffff",borderBottom:"1px solid #e5e7eb",padding:"12px 20px",display:"flex",alignItems:"center",justifyContent:"space-between"}}>
        <a href="/" style={{fontFamily:"'Syne',sans-serif",fontSize:18,fontWeight:800,color:"#1a1a1a",textDecoration:"none"}}>
          <span style={{color:"#00B4D8"}}>Concepción</span> Tecnología
        </a>
        <a href="/" style={{padding:"7px 14px",borderRadius:8,background:"#f3f4f6",border:"1px solid #e5e7eb",color:"#444",fontSize:12,fontWeight:600,textDecoration:"none"}}>
          ← Volver
        </a>
      </header>

      <main style={{maxWidth:600,margin:"0 auto",padding:"32px 20px"}}>
        {/* IMAGEN */}
        <div style={{borderRadius:16,overflow:"hidden",background:"#f8f8f8",marginBottom:24,position:"relative",aspectRatio:"1"}}>
  <img src={images[currentImg]||product.image_url||GENERIC} alt={product.name}
    style={{width:"100%",height:"100%",objectFit:"contain"}}/>
  {images.length>1&&(
    <>
      <button onClick={()=>setCurrentImg(i=>i===0?images.length-1:i-1)}
        style={{position:"absolute",left:8,top:"50%",transform:"translateY(-50%)",width:32,height:32,borderRadius:"50%",background:"rgba(0,0,0,.5)",border:"none",color:"#fff",fontSize:18,cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center"}}>‹</button>
      <button onClick={()=>setCurrentImg(i=>i===images.length-1?0:i+1)}
        style={{position:"absolute",right:8,top:"50%",transform:"translateY(-50%)",width:32,height:32,borderRadius:"50%",background:"rgba(0,0,0,.5)",border:"none",color:"#fff",fontSize:18,cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center"}}>›</button>
      <div style={{position:"absolute",bottom:8,left:"50%",transform:"translateX(-50%)",display:"flex",gap:6}}>
        {images.map((_,i)=>(
          <button key={i} onClick={()=>setCurrentImg(i)}
            style={{width:i===currentImg?18:6,height:6,borderRadius:10,background:i===currentImg?"#00B4D8":"rgba(255,255,255,.5)",border:"none",cursor:"pointer",padding:0,transition:"all .3s"}}/>
        ))}
      </div>
    </>
  )}
</div>

{/* MINIATURAS */}
{images.length>1&&(
  <div style={{display:"flex",gap:8,marginBottom:24,overflowX:"auto"}}>
    {images.map((url,i)=>(
      <img key={i} src={url} onClick={()=>setCurrentImg(i)}
        style={{width:60,height:60,borderRadius:8,objectFit:"cover",cursor:"pointer",border:`2px solid ${i===currentImg?"#00B4D8":"#e5e7eb"}`,flexShrink:0}}/>
    ))}
  </div>
)}

        {/* INFO */}
        <div style={{marginBottom:8,display:"flex",gap:8,flexWrap:"wrap"}}>
          <span style={{fontSize:12,color:"#666",background:"#f3f4f6",padding:"3px 10px",borderRadius:20}}>
            {product.category_icon} {product.category_name}
          </span>
          {product.is_offer&&<span style={{fontSize:12,color:"#ef4444",background:"rgba(239,68,68,.1)",padding:"3px 10px",borderRadius:20,fontWeight:600}}>OFERTA</span>}
          {product.is_new&&<span style={{fontSize:12,color:"#00B4D8",background:"rgba(0,180,216,.1)",padding:"3px 10px",borderRadius:20,fontWeight:600}}>NUEVO</span>}
        </div>

        <h1 style={{fontFamily:"'Syne',sans-serif",fontSize:"clamp(18px,4vw,24px)",fontWeight:800,color:"#1a1a1a",marginBottom:8,lineHeight:1.3}}>
          {product.name}
        </h1>

        {product.description&&(
          <p style={{fontSize:14,color:"#666",lineHeight:1.6,marginBottom:16}}>{product.description}</p>
        )}

        <p style={{fontSize:32,fontWeight:800,color:"#00B4D8",fontFamily:"'Syne',sans-serif",marginBottom:4}}>
          {fmt(Number(product.price_retail))}
        </p>

        <p style={{fontSize:13,fontWeight:700,marginBottom:12,color:
  Number(product.stock_quantity)===0?"#ef4444":
  Number(product.stock_quantity)<=3?"#ef4444":
  Number(product.stock_quantity)<=10?"#f59e0b":"#10b981"}}>
  {Number(product.stock_quantity)===0?"🔴 Sin stock":
   Number(product.stock_quantity)<=3?`🔴 Últimas ${product.stock_quantity} unidades`:
   Number(product.stock_quantity)<=10?`🟡 ${product.stock_quantity} unidades disponibles`:
   `🟢 ${product.stock_quantity} unidades disponibles`}
</p>

        {/* CANTIDAD */}
        {Number(product.stock_quantity)>0&&(
  <div style={{display:"flex",alignItems:"center",gap:12,marginBottom:20}}>
    <label style={{fontSize:12,color:"#666",fontWeight:600}}>CANTIDAD:</label>
    <div style={{display:"flex",alignItems:"center",gap:8}}>
      <button onClick={()=>setQty(q=>Math.max(1,q-1))}
        style={{width:32,height:32,borderRadius:"50%",border:"1px solid #e5e7eb",background:"#f3f4f6",fontSize:16,cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center"}}>−</button>
      <input type="number" min="1" value={qty}
        onChange={e=>setQty(Math.max(1,Number(e.target.value)))}
        style={{width:52,textAlign:"center",border:"1px solid #e5e7eb",borderRadius:8,fontSize:16,fontWeight:700,padding:"4px 0",fontFamily:"inherit",color:"#1a1a1a",outline:"none"}}/>
      <button onClick={()=>setQty(q=>q+1)}
        style={{width:32,height:32,borderRadius:"50%",border:"1px solid #e5e7eb",background:"#f3f4f6",fontSize:16,cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center"}}>+</button>
    </div>
  </div>
)}
        {/* BOTONES */}
<div style={{display:"flex",flexDirection:"column",gap:10}}>
  {Number(product.stock_quantity)>0&&(
    <button type="button" onClick={addToCart}
      style={{width:"100%",padding:14,background:added?"#059669":"#00B4D8",border:"none",borderRadius:12,color:"white",fontSize:15,fontWeight:700,cursor:"pointer",fontFamily:"inherit",display:"flex",alignItems:"center",justifyContent:"center",gap:8}}>
      {added ? `✓ Agregado (${added} en el carrito) — agregar más` : "🛒 Agregar al carrito"}
    </button>
  )}
  {added>0&&(
    <a href="/?carrito=1"
      style={{width:"100%",padding:14,background:"#ecfeff",border:"1.5px solid #00B4D8",borderRadius:12,color:"#0e7490",fontSize:15,fontWeight:700,fontFamily:"inherit",display:"flex",alignItems:"center",justifyContent:"center",gap:8,textDecoration:"none"}}>
      Ver carrito y finalizar pedido →
    </a>
  )}
  {Number(product.stock_quantity)>0&&!orderDone&&(
    <button type="button" onClick={()=>setOrderOpen(o=>!o)}
      style={{width:"100%",padding:14,background:"#25D366",border:"none",borderRadius:12,color:"white",fontSize:15,fontWeight:700,cursor:"pointer",fontFamily:"inherit",display:"flex",alignItems:"center",justifyContent:"center",gap:8}}>
      💬 {orderOpen ? "Cerrar" : "Pedir este producto por WhatsApp"}
    </button>
  )}
  {orderOpen&&!orderDone&&(
    <div style={{border:"1.5px solid #25D366",borderRadius:12,padding:14,display:"flex",flexDirection:"column",gap:10,background:"#f0fdf4"}}>
      <p style={{fontSize:13,color:"#065f46",fontWeight:600}}>Pedido: {qty} x {product.name} — {fmt(qty*Number(product.price_retail))}</p>
      <input value={form.name} onChange={e=>setForm(f=>({...f,name:e.target.value}))} placeholder="Tu nombre"
        style={{padding:"11px 12px",border:"1px solid #d1d5db",borderRadius:10,fontSize:15,fontFamily:"inherit"}}/>
      <input value={form.phone} onChange={e=>setForm(f=>({...f,phone:e.target.value}))} placeholder="Tu teléfono / WhatsApp" inputMode="tel"
        style={{padding:"11px 12px",border:"1px solid #d1d5db",borderRadius:10,fontSize:15,fontFamily:"inherit"}}/>
      <div style={{display:"flex",gap:8}}>
        {([["pickup","🏪 Retiro en local"],["delivery","🛵 Envío"]] as const).map(([v,l])=>(
          <button type="button" key={v} onClick={()=>setForm(f=>({...f,delivery:v}))}
            style={{flex:1,padding:"10px 6px",borderRadius:10,border:`1.5px solid ${form.delivery===v?"#00B4D8":"#d1d5db"}`,background:form.delivery===v?"rgba(0,180,216,.1)":"#fff",color:form.delivery===v?"#0e7490":"#555",fontWeight:600,fontSize:13,cursor:"pointer",fontFamily:"inherit"}}>{l}</button>
        ))}
      </div>
      {form.delivery==="delivery"&&(
        <input value={form.address} onChange={e=>setForm(f=>({...f,address:e.target.value}))} placeholder="Dirección de envío"
          style={{padding:"11px 12px",border:"1px solid #d1d5db",borderRadius:10,fontSize:15,fontFamily:"inherit"}}/>
      )}
      <div style={{display:"flex",gap:8}}>
        {([["transfer","💳 Transferencia"],["cash","💵 Efectivo"]] as const).map(([v,l])=>(
          <button type="button" key={v} onClick={()=>setForm(f=>({...f,pay:v}))}
            style={{flex:1,padding:"10px 6px",borderRadius:10,border:`1.5px solid ${form.pay===v?"#00B4D8":"#d1d5db"}`,background:form.pay===v?"rgba(0,180,216,.1)":"#fff",color:form.pay===v?"#0e7490":"#555",fontWeight:600,fontSize:13,cursor:"pointer",fontFamily:"inherit"}}>{l}</button>
        ))}
      </div>
      {orderErr&&<p style={{fontSize:13,color:"#b91c1c",fontWeight:600}}>⚠️ {orderErr}</p>}
      <button type="button" onClick={sendOrder} disabled={sending}
        style={{padding:14,background:"#25D366",border:"none",borderRadius:12,color:"white",fontSize:15,fontWeight:700,cursor:sending?"default":"pointer",opacity:sending?.6:1,fontFamily:"inherit"}}>
        {sending ? "Registrando pedido…" : "Confirmar pedido y abrir WhatsApp"}
      </button>
    </div>
  )}
  {orderDone&&(
    <div style={{border:"1.5px solid #25D366",borderRadius:12,padding:14,background:"#f0fdf4",textAlign:"center"}}>
      <p style={{fontSize:16,fontWeight:800,color:"#065f46",marginBottom:6}}>✅ Pedido #{orderDone.id} registrado</p>
      <p style={{fontSize:13,color:"#047857",marginBottom:10}}>Te lo confirmamos por WhatsApp. Si no se abrió, tocá el botón.</p>
      <a href={orderDone.waUrl} target="_blank" rel="noopener noreferrer"
        style={{display:"inline-block",padding:"11px 18px",background:"#25D366",borderRadius:10,color:"#fff",fontWeight:700,fontSize:14,textDecoration:"none"}}>Abrir WhatsApp</a>
    </div>
  )}
  <button type="button" onClick={handleWsp}
    style={{background:"none",border:"none",color:"#6b7280",fontSize:13,textDecoration:"underline",cursor:"pointer",fontFamily:"inherit",padding:4}}>
    ¿Solo una consulta? Escribinos por WhatsApp
  </button>
  <a href={`/mayorista#producto-${id}`}
  style={{width:"100%",padding:14,background:"rgba(59,130,246,.1)",border:"1px solid rgba(59,130,246,.3)",borderRadius:12,color:"#3b82f6",fontSize:15,fontWeight:700,cursor:"pointer",fontFamily:"inherit",display:"flex",alignItems:"center",justifyContent:"center",gap:8,textDecoration:"none",marginBottom:8}}>
  📦 Ver precio mayorista
</a>
  <a href="/"
    style={{width:"100%",padding:14,background:"rgba(0,180,216,.1)",border:"1px solid rgba(0,180,216,.3)",borderRadius:12,color:"#00B4D8",fontSize:15,fontWeight:700,cursor:"pointer",fontFamily:"inherit",display:"flex",alignItems:"center",justifyContent:"center",gap:8,textDecoration:"none"}}>
    ← Ver todos los productos
  </a>
</div>
        {/* COMPARTIR */}
        <div style={{marginTop:24,padding:"16px",background:"#f9fafb",borderRadius:12,border:"1px solid #e5e7eb"}}>
          <p style={{fontSize:12,color:"#666",fontWeight:600,marginBottom:10}}>COMPARTIR PRODUCTO</p>
          <div style={{display:"flex",gap:8}}>
            {[
              ["WhatsApp","#25D366",`https://wa.me/?text=${encodeURIComponent(`🛒 ${product.name} — ${fmt(Number(product.price_retail))}\n${window?.location?.href||""}`)}`],
              ["Facebook","#1877F2",`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(typeof window!=="undefined"?window.location.href:"")}`],
            ].map(([label,color,href])=>(
              <a key={label as string} href={href as string} target="_blank"
                style={{flex:1,padding:"8px",borderRadius:8,background:color as string,color:"#fff",fontSize:12,fontWeight:600,textDecoration:"none",textAlign:"center"}}>
                {label}
              </a>
            ))}
            <button onClick={()=>{navigator.clipboard.writeText(window.location.href).then(()=>alert("✅ Link copiado!"));}}
              style={{flex:1,padding:"8px",borderRadius:8,background:"#f3f4f6",border:"1px solid #e5e7eb",color:"#444",fontSize:12,fontWeight:600,cursor:"pointer",fontFamily:"inherit"}}>
              📋 Copiar link
            </button>
          </div>
        </div>
      </main>
    </div>
  );
}

// El producto ya viene cargado del servidor; el esqueleto se ve solo hasta que la página se enciende en el navegador.
export default function ProductoClient(props: { initialProduct?: any | null; initialImages?: string[] }) {
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  if (!ready) return <ProductSkeleton />;
  return <Inner {...props} />;
}
