# Mi Cuarto · 3D Sandbox

Modelo 3D arquitectónico e interactivo a escala real (`1 unidad = 1 cm`), estructurado como proyecto **Vite + Three.js** con modo **Fotorrealista** (`AgXToneMapping`, IBL en tiempo real con `CubeCamera` + `PMREM`, `N8AOPass`, `RectAreaLight`, espejo plano en tiempo real, piso porcelanato `55×55 cm` con reflejo Fresnel difuminado y micro-Bloom HDR) y modo **Lo-Fi** rápido.

## Estructura del proyecto

- [`index.html`](index.html) — Interfaz HUD mínima y adaptativa (escritorio y móvil).
- [`src/main.js`](src/main.js) — Motor de escena, iluminación, cámaras (`3D`, `Planta`, `POV`, `Escritorio`, `Cama`, `Clóset`), selección, láser de medidas y presets.
- [`src/room/constants.js`](src/room/constants.js) — Polígono real no ortogonal, `DESK_HEIGHT = 80 cm`, ejes `(X, Y, Z)` y posiciones verticales de los 2 plafones LED (`X = 118 cm`, `Z = 105 cm` y `Z = 242 cm`).
- [`src/room/textures.js`](src/room/textures.js) — Mapas PBR procedurales (porcelanato `55×55`, estuco mate, travertino del clóset, sábanas florales/lisas, madera WPC, puerta negra semi-mate y alfombras).
- [`src/room/architecture.js`](src/room/architecture.js) — Envolvente fija, clóset de cemento/cerámica, aire `Mabe`, puerta negra, espejo reflectante y corte inteligente de muros.
- [`src/furniture/core.js`](src/furniture/core.js) — Cama doble personalizable, escritorio en `L` a `80 cm` de altura con setup PC, teclado 61 teclas, TV y funda de guitarra.
- [`src/furniture/catalog.js`](src/furniture/catalog.js) — Catálogo sandbox (listones WPC, repisas, cuadros, Skadis, acústica, lámparas, alfombras, plantas, etc.).
- [`custom_items.js`](custom_items.js) — Registro vivo de muebles/artículos personalizados con medidas reales (pestaña **Míos**).
- [`SPECS.md`](SPECS.md) — Especificaciones arquitectónicas exactas en centímetros.

## Comandos

```bash
npm install        # Instalar dependencias (Three.js, N8AO, Vite)
npm run dev        # Servidor de desarrollo con recarga en vivo (puerto 41873)
npm run build      # Compilación modular estándar en dist/
npm run build:single  # Genera una copia HTML autocontenida en mi_cuarto_3d.html
npm run preview    # Vista previa de dist/
```

## Cómo agregar muebles desde links en Antigravity

Pega el link o medidas de un producto en el chat del proyecto para que Antigravity lo modele a escala (`cm`) dentro de [`custom_items.js`](custom_items.js) y aparezca listo para probar en **+ Añadir → Míos**.
