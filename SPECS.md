# SPECS.md — Especificaciones Arquitectónicas y de Mobiliario (Cuarto 3D)

> **Propósito:** Documento de referencia espacial para reconstruir y evolucionar el modelo 3D interactivo del cuarto en **Antigravity**.  
> **Unidad base:** Centímetros (`1 unidad = 1 cm`).  
> **Nota de construcción:** El cuarto presenta ángulos ligeramente irregulares propios de obra gris/mampostería (no es un rectángulo estricto de $90^\circ$). Toda la envolvente arquitectónica debe tratarse como **un único sólido continuo e inamovible**.

---

## 1. Convención de Ejes y Origen Espacial

- **Origen `(0, 0, 0)`**: Esquina interior teórica fondo-izquierda a nivel de piso terminado (detrás de la columna fondo-izquierda).
- **Eje `X` (Ancho)**: De izquierda (`X = 0`, pared del escritorio / borde del clóset) hacia la derecha (`X = 230`, pared de la cama y el aire acondicionado). El nicho del clóset se extiende hacia valores negativos (`X = -52` a `0`).
- **Eje `Y` (Altura)**: Desde el piso terminado (`Y = 0`) hasta el cielo raso (`Y = 233`).
- **Eje `Z` (Profundidad)**: Desde la pared del fondo (`Z = 0`, cabecera de la cama) hacia la pared frontal de la puerta y el piano (`Z ≈ 330.4` a `355.2`).

---

## 2. Arquitectura Fija (Sólido Único Inamovible)

### 2.1 Dimensiones Generales del Recinto
| Parámetro | Medida | Observaciones |
| :--- | :--- | :--- |
| **Altura libre (piso a techo)** | `233.0 cm` | Constante en todo el cuarto. |
| **Ancho libre interior** | `230.0 cm` | De pared a pared, sin incluir el hueco del clóset. |
| **Profundidad (lado puerta)** | `351.0 cm` | Medida desde la pared de la puerta hacia el fondo. |
| **Profundidad (lado clóset)** | `350.5 cm` | Suma de `30 + 167.5 + 153 = 350.5 cm` (desfase de `0.5 cm` por ángulo de muro). |

---

### 2.2 Zona Posterior (Fondo) y Columna Fondo-Izquierda
- **Columna esquina fondo-izquierda**:
  - Ancho (sobre eje `X`, hacia la derecha desde `X = 0`): `83.0 cm` (`X = 0` a `83.0`).
  - Profundidad (sobre eje `Z`, desde el fondo `Z = 0`): `30.0 cm` (`Z = 0` a `30.0`).
  - Altura: `233.0 cm` (piso a techo).
- **Muro del fondo (nicho de cabecera de cama)**:
  - Ancho libre: `147.0 cm` (`230.0 - 83.0 = 147.0 cm`, de `X = 83.0` a `230.0` en `Z = 0`).

---

### 2.3 Pared Lateral Izquierda y Clóset Estructural de Cemento
- **Muro lateral izquierdo (tramo escritorio)**:
  - Longitud: `167.5 cm` (inicia en el frente de la columna del fondo `Z = 30.0` y llega hasta el inicio del clóset en `Z = 197.5`).
- **Clóset estructural empotrado (obra fija en cemento + cerámica)**:
  - **Naturaleza:** No es un mueble independiente; forma parte integral de la estructura de mampostería del cuarto y remata directamente contra la pared frontal del TV/piano (sin panel divisor lateral).
  - **Ancho de boca (eje `Z`):** `153.0 cm` (desde `Z = 197.5` hasta el muro frontal `Z ≈ 350.5`).
  - **Profundidad del nicho (eje `X`):** `52.0 cm` (oscila entre `52.0` y `54.0 cm` por la inclinación de las paredes; `X ≈ -52.0` a `0`).
  - **Desglose vertical de entrepaños (de abajo hacia arriba):**

| Nivel / Elemento | Tipo | Altura / Grosor | Profundidad | Notas |
| :--- | :--- | :--- | :--- | :--- |
| **Murito / zócalo inferior** | Desnivel de piso | `12.0 cm` (alto) | `52.0 cm` | Escalón base desde `Y = 0`. |
| **Compartimiento 1 (Zapatos)** | Espacio libre | `39.0 cm` (alto) | `52.0 cm` | Entre murito y 1.ª losa. |
| **Losa / entrepaño 1** | Cemento enchapado | `7.0 cm` (grosor) | `47.0 cm` | Retranqueada ~`5 cm` del borde. |
| **Compartimiento 2 (Canastas/ropa)** | Espacio libre | `38.0 cm` (alto) | `52.0 cm` | Entre 1.ª y 2.ª losa. |
| **Losa / entrepaño 2** | Cemento enchapado | `7.0 cm` (grosor) | `47.0 cm` | Base del área de colgado. |
| **Compartimiento 3 (Colgador)** | Espacio libre | `102.0 cm` (alto) | `52.0 cm` | Incluye tubo colgador superior. |
| **Losa / separador superior** | Cemento enchapado | `7.5 cm` (grosor) | `47.0 cm` | Tapa del área de colgado. |
| **Compartimiento 4 (Maletero)** | Espacio libre | `24.5 cm` (alto) | `52.0 cm` | Remata contra el techo (`233 cm`). |

> **Nota de tolerancia vertical:** La suma nominal de los tramos del clóset (`12 + 39 + 7 + 38 + 7 + 102 + 7.5 + 24.5 = 237.0 cm`) excede en `4.0 cm` la altura libre del cuarto (`233.0 cm`) debido al espesor del acabado de piso/cielo raso y redondeos de cinta métrica. Se recomienda absorber esos `4.0 cm` en el compartimiento del colgador (`98.0 cm` netos en 3D) para conservar exactos los entrepaños (`7` y `7.5 cm`), el zócalo (`12 cm`), las gavetas inferiores (`39` y `38 cm`) y el maletero (`24.5 cm`).

---

### 2.4 Pared Frontal Continua, Columna Irregular y Puerta
- **Geometría del plano frontal:** Es **un único plano diagonal continuo** que cruza todo el frente del cuarto (sin escalón ni doble nivel detrás de la columna). La diferencia entre los `350.5–351 cm` del lado izquierdo y el lado derecho genera una diagonal suave.
- **Tramo 1 — Zona Piano / TV (entre clóset y columna):**
  - Ancho expuesto (desde borde de clóset hasta columna): `93.0 cm`.
  - Ancho total al fondo (incluyendo el interior del clóset): `147.0 cm` (`93.0 + 54.0 = 147.0 cm`).
- **Tramo 2 — Columna estructural de la puerta (sección irregular / trapezoidal):**
  - Ancho frontal: `47.5 cm`.
  - Profundidad lado piano/clóset: `45.5 cm`.
  - Profundidad lado puerta: `34.0 cm`.
  - Altura: `233.0 cm` (piso a techo).
  - Accesorio fijo: Espejo vertical de cuerpo entero con marco blanco delgado (~`39 × 128 cm`) centrado en su cara frontal.
- **Tramo 3 — Pared de la puerta (entre columna y pared derecha):**
  - Ancho total del tramo: `106.0 cm`.
  - **Puerta de acceso:** `80.0 cm` de ancho (marcos incluidos) × ~`205.0 cm` de alto, acabado negro semi-mate con ranuras horizontales. Sobre la puerta (`Y = 205` a `233 cm`) continúa el muro blanco hasta el techo.

---

### 2.5 Pared Lateral Derecha e Instalaciones Fijas
- **Longitud:** ~`330.4` a `351.0 cm` (cierra el perímetro desde `Z = 0` hasta el vértice de la pared de la puerta).
- **Aire acondicionado Mini-Split (`Mabe`)** *(referencia visual)*:
  - Ubicado en la parte alta de la pared derecha (`Y ≈ 190` a `217 cm`), después del pie de la cama (`Z > 195 cm`), de ~`80 cm` de ancho × `21 cm` de proyección hacia el interior.

---

## 3. Mobiliario y Equipamiento (Objetos Móviles / Editables)

### 3.1 Cama Doble
| Atributo | Medida | Detalles |
| :--- | :--- | :--- |
| **Largo** | `190.0 cm` | Ubicada habitualmente paralela a la pared derecha (`Z ≈ 1` a `191`). |
| **Ancho** | `120.0 cm` | Ubicada en el nicho del fondo (`X ≈ 109` a `229`). |
| **Altura sommier (base)** | `30.0 cm` | Base tapizada oscura con patas cilíndricas bajas. |
| **Grosor del colchón** | `25.0 cm` | Bordes suaves/redondeados. |
| **Altura total superficie** | `55.0 cm` | `30.0 cm` (sommier) + `25.0 cm` (colchón). |

### 3.2 Escritorio en L (Flotante)
| Atributo | Medida | Detalles |
| :--- | :--- | :--- |
| **Separación pared izquierda** | `2.5 cm` | Holgura fija respecto a `X = 0` para paso de cables y soportes. |
| **Ala corta (fondo)** | `82.0 × 40.0 cm` | Pegada hacia el frente de la columna fondo-izquierda (`Z = 30`). |
| **Ala larga (lateral)** | `120.0 × 55.0 cm` | Corre paralela a la pared izquierda. |
| **Ancho/Largo total unido** | `160.0 cm` | `120.0 + 40.0 = 160.0 cm` de extremo a extremo. |
| **Altura de tablero** | `80.0 cm` | Medida real montada a medida; montaje flotante con escuadras metálicas a pared. |
| **Equipamiento sobre mesa** | — | Torre PC en esquina interior de la L, monitor en brazo, parlantes, brazo micrófono, silla giratoria ergonómica. |

### 3.3 Piano / Teclado Electrónico
| Atributo | Medida | Detalles |
| :--- | :--- | :--- |
| **Ancho total (lado a lado)** | `82.0 cm` | Teclado rojo de 61 teclas ubicado en el nicho de `93.0 cm` frente al espejo/clóset. |
| **Profundidad / Altura** | `~27 × 78 cm` | Estimadas; montado sobre soporte metálico plegable en `X` (huella ~`42 cm`). |

### 3.4 Otros Elementos de Referencia
- **Televisor de pared:** Pantalla plana (~`32"`, ~`78 × 45 cm`) fijada en altura (`Y ≈ 162 cm`) en la pared de `93.0 cm` sobre el piano.
- **Guitarra acústica en funda:** Apoyada verticalmente en la esquina frontal derecha (`~102 × 42 × 22 cm`).

---

## 4. Acabados, Materiales e Iluminación

- **Piso:** Porcelanato blanco satinado (`#f3f4f1`) en formato cuadrado de **`55 × 55 cm`**, juntas gris claro de `2.5 mm` y guardaescobas cerámico/porcelanato perimetral de `8 cm`.
- **Muros y techo:** Pintura blanco mate (`#eef0f2`), incluyendo el dintel superior sobre la puerta negra.
- **Clóset estructural:** Revestimiento interior y frentes de losa en cerámica beige tipo travertino veteado (`#dfd1bc`). **Frente de carpintería instalado (piso a techo):** marco perimetral, cenefa superior (veta horizontal), puerta superior abatible de maletero (manija horizontal de acero cepillado centrada) y **2 puertas corredizas traslapadas** en melamina roble natural claro veteado vertical (`#b8ab94`, hoja derecha en riel frontal, hoja izquierda en riel trasero, rieles en aluminio oscuro anodizado y tiradores ovalados embutidos en negro/grafito).
- **Espejo:** Superficie reflectante plana real (`39 × 128 cm`) con marco perimetral blanco.
- **Iluminación:** **2 plafones LED circulares empotrados** (`Ø ~20 cm`, `~4200K` blanco neutro), dispuestos **verticalmente** en el plano del cuarto (puerta abajo, muro del fondo arriba) a lo largo de la línea central (`X ≈ 118 cm`):
  - **LED Fondo (Norte):** `(X = 118.0 cm, Z = 105.0 cm)` — zona escritorio / cama.
  - **LED Frente (Sur):** `(X = 118.0 cm, Z = 242.0 cm)` — zona clóset / columna / puerta.

---

## 5. Checklist de Implementación para Antigravity

1. **Geometría no ortogonal:** Construir el polígono del piso y el extruido de muros usando vértices exactos en coordenadas `(X, Z)` en lugar de cajas alineadas a `90°`, asegurando que la pared frontal (`clóset -> piano -> columna -> puerta`) sea un único plano continuo.
2. **Separación de capas:**
   - `StaticArchitecture`: Piso, techo, muros, columna fondo (`83×30`), columna puerta (`47.5×34/45.5`) y losas del clóset (`12, 39, 7, 38, 7, 98–102, 7.5, 24.5 cm`).
   - `DynamicFurniture`: Cama (`190×120×55`), Escritorio en L (`160×82`, altura `80 cm`, offset `2.5 cm`), Piano (`82 cm`), TV, Guitarra y nuevos muebles añadibles por el usuario.
3. **Motor de colisiones 2D (XZ):** Validar cada movimiento/rotación de muebles contra el polígono caminable (`WALKABLE_POLY`, excluyendo el interior del clóset y ambas columnas estructurales) con snap opcional de `5 cm`, imán a muros y medición de distancias libres en tiempo real.
4. **Modos de Render:**
   - **Lo-Fi:** Renderizado WebGL ligero y veloz para edición ágil o dispositivos modestos.
   - **Fotorrealista (Pro):** Materiales PBR físicos (mapas normal/rugosidad/sheen/clearcoat), luces de área (`RectAreaLight`), iluminación indirecta IBL (`CubeCamera` -> `PMREM`), reflejo Fresnel difuminado en porcelanato, oclusión ambiental en tiempo real (`N8AO`), bloom sutil y tone mapping fílmico (`AgX` / `ACES`).

---

## 6. Flujo Sandbox para Artículos Nuevos (Antigravity)

Cuando el usuario comparta el enlace o medidas de un producto para probar antes de comprarlo:
1. Extraer medidas reales en centímetros (`w`, `d`, `h`), acabado/materiales y si va apoyado en piso o fijado en pared (`elevatable`, `wallMount`).
2. Agregar su definición en [`custom_items.js`](file:///home/antigravity/custom_items.js) (carga en caliente sin recompilar tanto en `npm run dev` como junto a `mi_cuarto_3d.html`) o en [`src/furniture/catalog.js`](file:///home/antigravity/src/furniture/catalog.js).
3. El proyecto usa Vite modular (`npm run dev` en puerto `41873` con recarga en vivo, `npm run build` para `dist/` y `npm run build:single` para regenerar el portátil [`mi_cuarto_3d.html`](file:///home/antigravity/mi_cuarto_3d.html)).
4. El artículo aparecerá automáticamente en la pestaña **Míos** dentro de `+ Añadir` con sus medidas reales en cm.