# Módulos opcionales

Esta carpeta guarda los módulos que se suman al sistema (cuenta corriente, carga por voz, etc.).

- Cada módulo viene en su propio zip y se instala extrayéndolo en la raíz del proyecto.
- El sistema los encuentra solo al compilar: no hay que tocar ningún archivo.
- Cada zip trae su archivo `LEEME-<modulo>.md` con los pasos (SQL a correr en Neon, variables si hace falta).
- Para quitar un módulo: borrar su carpeta acá y las carpetas de sus páginas/API que indica su LEEME.

Sin módulos instalados, el sistema funciona igual que siempre.
