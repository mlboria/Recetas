# 📖 Recetas de Mamá — Guía para no técnicos

Esta guía explica, sin tecnicismos, cómo funciona la app, cómo cuidarla y cómo hacerle cambios en el futuro.
No hace falta saber programar. Si algo no se entiende, se puede pedir ayuda a Claude (ver sección 4).

---

## 1. Qué es y dónde vive cada cosa

La app es una **página web instalable**: en el móvil se ve y se usa como una app normal, con su icono.
Hay **tres sitios** implicados. Conviene tener clara la diferencia:

| Sitio | Qué guarda | Para qué sirve |
|---|---|---|
| 📱 **El móvil** | Las **recetas y sus fotos** | Es donde vive lo importante. No está en ningún otro sitio salvo en las copias de seguridad. |
| 🐙 **GitHub** | El **código** de la app (cómo se ve y cómo funciona) | Es el «archivo» de la app. Si se pierde el ordenador, aquí está todo. |
| 🌐 **Netlify** | La app **publicada** en internet | Hace que la app tenga una dirección web, y que el móvil pueda instalarla y actualizarla. |

> **Idea clave:** actualizar la app **nunca borra las recetas**, porque las recetas están en el móvil y la app está en internet. Son cosas separadas.

### Datos importantes

- **Dirección de la app:** https://soft-empanada-96b632.netlify.app
- **Código en GitHub:** https://github.com/mlboria/Recetas
- **Panel de Netlify:** https://app.netlify.com (proyecto `soft-empanada-96b632`)
- **Carpeta en el ordenador:** `Escritorio\Aplicaciones\recetas`

---

## 2. Uso diario

### Instalar la app en un móvil nuevo
1. Abre **Chrome** en el móvil (no otro navegador).
2. Escribe la dirección: `soft-empanada-96b632.netlify.app`
3. Pulsa los tres puntos **⋮** → **Instalar aplicación** (si no sale, «Añadir a pantalla de inicio»).
4. Aparece el icono rojo. Ábrela desde ahí.

### Hacer una copia de seguridad (muy importante)
Las recetas viven solo en el móvil. Si se desinstala la app, se borran los datos de Chrome o se pierde el móvil, **se pierden las recetas**, salvo que haya copia.

1. En la app, pulsa **⋮** (arriba a la derecha) → **Guardar copia**.
2. Elige dónde enviarla: **OneDrive**, **Telegram («Mensajes guardados»)**, correo o WhatsApp contigo mismo.
3. Hazlo **cada cierto tiempo**, y siempre **antes de cambiar de móvil o de cambios grandes**. La app avisa cuando lleva tiempo sin copia.

### Recuperar las recetas (móvil nuevo o tras un problema)
1. Instala la app (arriba).
2. Pulsa **⋮** → **Restaurar copia**.
3. Elige el archivo `recetas-copia-….json` que guardaste.

### Borrar una receta por error
**⋮ → Papelera**. Las recetas borradas se guardan **30 días** y se pueden recuperar.

---

## 3. Cómo se actualiza la app (visión general)

```
 Tú pides un cambio  →  Claude lo hace en el ordenador  →  Se sube a GitHub
                                                              │
        El móvil recibe la versión nueva  ←  Netlify la publica solo (1-2 min)
```

No hay que arrastrar archivos ni subir nada a mano: al subir a GitHub, Netlify publica solo.

---

## 4. Cómo pedir un cambio (paso a paso)

### Qué necesitas
- El ordenador con la carpeta `recetas`.
- **Claude Code** (o Claude con acceso a esa carpeta) abierto en esa carpeta.

### Pasos
1. **Abre Claude Code** en la carpeta `Escritorio\Aplicaciones\recetas`.
2. **Escribe lo que quieres**, con palabras normales. Cuanto más concreto, mejor. Ejemplos:

    - *«Haz que los postres tengan un color distinto en la lista.»*
    - *«Añade un campo "precio aproximado" a cada receta.»*
    - *«Quiero que la letra sea más grande.»*
    - *«Cambia el nombre de la app a "Cocina de la abuela".»*

3. **Pide que lo pruebe** y te explique qué ha cambiado.
4. Cuando te guste, escribe: **«Súbelo a GitHub.»**
5. **Espera 1 o 2 minutos** y comprueba que se ha publicado (siguiente apartado).
6. En el móvil: **cierra la app del todo y ábrela de nuevo** (a veces hay que hacerlo dos veces). Ya tiene el cambio.

### Consejos para pedir bien las cosas
- Di **qué quieres ver**, no cómo hacerlo técnicamente.
- Si algo no sale como esperabas, di exactamente **qué ves** y, si puedes, adjunta una **captura de pantalla**.
- Pide **un cambio cada vez**. Es más fácil de probar y de deshacer.
- Antes de un cambio grande, **haz una copia de seguridad** (sección 2).

---

## 5. Comprobar que se ha publicado

1. Entra en https://app.netlify.com y abre el proyecto **soft-empanada-96b632**.
2. Verás una lista de versiones. La de arriba debe tener el nombre de tu cambio y una etiqueta **Live** en verde. ✅
3. Si sale **Didn't go live / Deploy failed** en rojo, mira la sección 6.

---

## 6. Si algo falla

| Qué pasa | Qué hacer |
|---|---|
| **Netlify dice «Deploy failed»** con el texto *Unrecognized Git contributor* | El repositorio de GitHub debe ser **público**. Con repositorio privado, Netlify no publica en el plan gratuito. Comprueba en GitHub → Settings → que esté en *Public*. |
| **Subí el cambio pero el móvil no lo muestra** | Espera 2 minutos, comprueba que sale **Live** en Netlify, cierra la app del todo y ábrela. Repítelo una vez más. |
| **No sale «Instalar aplicación» en el móvil** | Comprueba que usas **Chrome**, que estás en la página de la app y que en Netlify (Manage → *Who can see it*) está en **Public**. Cierra Chrome y vuelve a probar. |
| **La app abre pero está vacía** | Es normal en un móvil nuevo. Usa **⋮ → Restaurar copia** con tu archivo de copia. |
| **«No se pudo leer la foto»** | Muchos móviles guardan las fotos en formato **HEIC**, que Chrome no abre. La app las convierte sola (tarda unos segundos la primera vez y necesita internet esa primera vez). Si aun así falla, cambia la cámara a formato **JPG / «Más compatible»**, o prueba con otra foto. |
| **Se han perdido recetas** | Mira **⋮ → Papelera**. Si no están, restaura la última copia de seguridad. |
| **Algo raro en la app tras un cambio** | Dile a Claude: *«Deshaz el último cambio»*. Todo el historial está guardado en GitHub. |
| **No funciona nada y no sé qué hacer** | Plan B manual (siguiente sección). |

### Plan B: publicar a mano (si la publicación automática falla)
1. Entra en Netlify → proyecto → **Drop new files** (o https://app.netlify.com/drop si no encuentras).
2. Arrastra la carpeta `recetas` completa.
3. Espera a que salga **Live**.

---

## 7. Cosas que NO hay que hacer

- ❌ **Desinstalar la app o borrar los datos de Chrome sin copia de seguridad.** Se pierden las recetas.
- ❌ **Poner el repositorio de GitHub en privado.** La publicación automática dejaría de funcionar. (Es público, pero solo contiene el código, **no las recetas**.)
- ❌ **Poner contraseña al sitio en Netlify.** El móvil ya no podría instalar la app.
- ❌ **Borrar el proyecto de Netlify o el repositorio de GitHub.**
- ❌ **Cambiar el nombre/dirección del sitio de Netlify** sin avisar: el móvil se «desengancharía» y empezaría vacío (habría que restaurar la copia).

---

## 8. Si se pierde o rompe el ordenador

El código no se pierde: está en GitHub. En un ordenador nuevo:
1. Instala **Git** (https://git-scm.com) y descarga el código:
   `git clone https://github.com/mlboria/Recetas.git`
2. Ya tienes la carpeta `Recetas` con todo. Abre Claude Code en ella y sigue la sección 4.

---

## 9. Qué hay en la carpeta

| Archivo | Para qué sirve |
|---|---|
| `index.html` | La página base de la app |
| `app.js` | Toda la lógica: recetas, fotos, calculadora, copias… |
| `styles.css` | El aspecto: colores, tamaños, modo oscuro |
| `manifest.webmanifest` | Datos para poder instalarla (nombre, icono, colores) |
| `sw.js` | Permite que funcione sin internet y se actualice |
| `icons/` | El icono de la app |
| `vendor/` | Un programa auxiliar que convierte las fotos HEIC del móvil |
| `LEEME.md` | Esta guía |

No hace falta tocar estos archivos a mano: se cambian pidiéndoselo a Claude.

---

## 10. Pequeño glosario

- **App web instalable (PWA):** una página web que se puede «instalar» y usar como una app, también sin internet.
- **GitHub:** un archivo en internet donde se guarda el código con todo su historial de cambios.
- **Repositorio:** el «cajón» de GitHub que contiene el código de esta app.
- **Netlify:** el servicio que pone la app en internet para que el móvil pueda abrirla.
- **Despliegue / deploy:** publicar una versión nueva de la app en internet.
- **Live:** la versión que está publicada y funcionando ahora mismo.
- **Copia de seguridad:** un archivo con todas tus recetas y fotos, para recuperarlas si hace falta.
