"use client";
// Configuración del negocio en el navegador: la carga el layout del panel una vez
// y cualquier pantalla la lee con useConfig(). Tras guardar en Configuración se refresca.
import { createContext, useContext } from "react";
import { CONFIG_DEFAULTS, type Config } from "@/lib/config";

export type ConfigCtx = { config: Config; loaded: boolean; reload: () => Promise<void>; setConfig: (c: Config) => void };
export const ConfigContext = createContext<ConfigCtx>({
  config: CONFIG_DEFAULTS, loaded: false, reload: async () => {}, setConfig: () => {},
});
export const useConfig = () => useContext(ConfigContext);
