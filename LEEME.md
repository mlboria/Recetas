# Recetas de Mamá

Aplicación instalable (PWA) para guardar recetas. Funciona sin conexión y guarda todo en el propio móvil.

## Cómo instalarla en el móvil Android

La app necesita estar publicada en una dirección **https** para poder instalarse (es un requisito de Android/Chrome).
La forma más sencilla y gratuita:

1. Entra en https://app.netlify.com/drop desde el ordenador.
2. Arrastra la carpeta `recetas` completa a la página.
3. Te dará una dirección tipo `https://nombre-aleatorio.netlify.app`.
4. Abre esa dirección en **Chrome del móvil** → menú ⋮ → **Instalar aplicación** (o «Añadir a pantalla de inicio»).

Aparecerá el icono en el móvil como cualquier otra app.

## Probarla en el ordenador

Desde esta carpeta, con Python: `python -m http.server 8080` y abrir http://localhost:8080

## Copias de seguridad (importante)

Las recetas y fotos se guardan solo en el móvil. Si se borran los datos de Chrome o se cambia de móvil, se pierden.
Usa el botón ⋮ de la pantalla principal → **Guardar copia**, y guarda el archivo en Google Drive o envíatelo por WhatsApp.
Para recuperarlas: ⋮ → **Restaurar copia**.

## Archivos

- `index.html`, `styles.css`, `app.js`: la aplicación
- `manifest.webmanifest`, `sw.js`: instalación y funcionamiento sin conexión
- `icons/`: iconos
