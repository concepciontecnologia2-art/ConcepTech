# Módulo 4 · IA: carga de stock por voz

## Qué agrega
- En **Compras** aparece **"Dictar la compra"**: se graban hasta 3 audios de 1 minuto diciendo producto, cantidad y costo.
- La IA arma la lista y la relaciona con los artículos del catálogo, igual que una factura por foto, y pasa a la **misma revisión**: no se carga nada hasta tocar Confirmar.
- Funciona en la computadora (con micrófono) y en el celular. La primera vez el navegador pide permiso para usar el micrófono.

## Cómo instalarlo
1. Extraé el zip en la raíz del proyecto (donde está `package.json`), en PowerShell:
   ```
   Expand-Archive -Path "$env:USERPROFILE\Downloads\modulo-4-ia-voz-compras.zip" -DestinationPath . -Force
   ```
   Solo agrega archivos nuevos: no pisa nada del sistema ni de otros módulos.
2. Este módulo **no necesita SQL**.
3. Subilo:
   ```
   git add -A
   git commit -m "Agregar módulo IA: carga de stock por voz"
   git push
   ```
4. Cuando Vercel termine de publicar, aparece en el sistema. El sistema detecta el módulo solo: no hay que tocar ningún archivo.

## Requisitos
- Tener instalado el sistema completo (sistema-completo.zip) o una versión posterior.
- Usa la IA (Google Gemini) que ya está configurada: no hace falta otra clave.

## Cómo quitarlo
Borrar src/extras/ia-voz-compras y src/app/api/ia-voz-compras. Después hacer commit y push.
