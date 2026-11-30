// Links de WhatsApp del panel.
// En la compu se puede abrir la APLICACIÓN instalada (whatsapp://) en vez de WhatsApp Web:
// Configuración → Ventas → "WhatsApp en la compu". En el celular siempre se usa wa.me
// (el celular ya abre la app solo).
export type WaMode = "web" | "app";

const isPhone = () => typeof navigator !== "undefined" && /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);

/** Link para escribirle a un número (o, sin número, para elegir el chat) con el texto puesto */
export function waHref(phone: string | null | undefined, text = "", mode: WaMode = "web"): string {
  const t = text ? encodeURIComponent(text) : "";
  if (mode === "app" && !isPhone()) {
    const qs = [phone ? `phone=${phone}` : "", t ? `text=${t}` : ""].filter(Boolean).join("&");
    return `whatsapp://send${qs ? `?${qs}` : ""}`;
  }
  return `https://wa.me/${phone || ""}${t ? `?text=${t}` : ""}`;
}

/** Para <a>: la app se abre sin pestaña nueva; la web, en pestaña nueva */
export const waTarget = (href: string) => (href.startsWith("whatsapp:") ? undefined : "_blank");

/** Abre WhatsApp. Tiene que llamarse directo desde el clic (si no, el navegador lo bloquea). */
export function openWa(phone: string | null | undefined, text = "", mode: WaMode = "web") {
  const url = waHref(phone, text, mode);
  if (url.startsWith("whatsapp:")) {
    const a = document.createElement("a");
    a.href = url; document.body.appendChild(a); a.click(); a.remove();
    return true;
  }
  return window.open(url, "_blank", "noopener") !== null;
}
