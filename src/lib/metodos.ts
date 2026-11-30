// Nombre de cada forma de pago para mostrar (pantallas, tickets, PDF)
// "account" = a cuenta corriente (módulo opcional)
const LARGO: Record<string, string> = { cash: "Efectivo", transfer: "Transferencia", account: "Cuenta corriente" };
const CORTO: Record<string, string> = { cash: "Efectivo", transfer: "Transf.", account: "A cuenta" };
export const metodoLabel = (m: string, corto = false) => (corto ? CORTO : LARGO)[m] || m;
