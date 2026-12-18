# velador

Aplicación web instalable (PWA) para llevar la cuenta de las películas vistas y los libros leídos desde el teléfono. Las listas viven en dos hojas de cálculo de Google y la aplicación las consulta y actualiza a través de una API escrita en Apps Script.

## Características

- **Dos listas**: películas y libros. Cada título se marca con su fecha y, si aparece en varias categorías, se marca en todas.
- **Búsqueda y filtros**: por texto, por estado (todo, pendientes, vistas o leídos), por categoría y por director o autor. La barra de avance sigue la categoría y el director o autor elegidos.
- **Dos órdenes**: alfabético o agrupado por categoría, tal como están en la hoja.
- **Qué sigo** (brújula, arriba a la izquierda): sugiere el siguiente pendiente. Parte de la categoría donde se marcó algo más recientemente según la fecha y propone el primer pendiente en el orden de la hoja (un título que se saltó sigue siendo el siguiente); si ya no queda nada ahí, pasa a la categoría siguiente en el orden de la hoja, con vuelta al principio. Respeta la categoría y el director o autor elegidos. «otra» muestra la siguiente sugerencia, y «ver en la lista» lleva hasta su tarjeta, que queda resaltada con un borde discontinuo del color de acento. La primera sugerencia se resalta siempre en la lista y se actualiza sola al marcar o desmarcar.
- **Historial** (tocar la barra de avance): lo terminado este año y en total, una gráfica de columnas con los últimos 12 meses, el ritmo mensual y los últimos 10 terminados en una lista que se desplaza por separado. Respeta la categoría y el director o autor elegidos. El ritmo es lo terminado en esos 12 meses dividido entre los meses transcurridos desde el primer título con fecha (hasta 12). Los marcados sin fecha no entran en los meses ni en el ritmo.
- **Avance por categoría**: el selector de categoría muestra cuántos títulos van en cada una («3 de 9») y una barra.
- **Modo sin conexión**: los cambios quedan guardados en el dispositivo y se envían cuando vuelve internet.
- **Lista por tramos**: se crean las primeras filas y, al acercarse al final, las siguientes; cada fila se revela al entrar en pantalla con una subida suave (sin animación si el sistema pide movimiento reducido). La búsqueda del navegador (Ctrl+F) solo encuentra las filas ya creadas; para el resto está el buscador de la aplicación.

## Cómo funciona

```
PWA (docs/)  ──►  API en Apps Script (api/)  ──►  Hojas de Google (películas y libros)
```

La PWA no tiene dependencias ni paso de compilación. La API autentica cada petición con un token, expone las acciones `listar` y `marcar`, y usa un bloqueo al escribir para evitar ediciones simultáneas.

## Desarrollo local

Requiere una versión reciente de Node.js.

```sh
node dev/server.mjs
```

El servidor muestra en la terminal la dirección de la aplicación y unas credenciales de prueba. Ejecuta el mismo código de `api/` sobre datos en memoria, por lo que no necesita una cuenta de Google. Con `PORT=5199 node dev/server.mjs` se elige el puerto.

## Pruebas

```sh
node --test test/*.test.js
```

Cubren la API (`test/api.test.js`) y la lógica de sugerencias e historial de la aplicación (`test/logica.test.js`).

## Íconos

Los íconos de `docs/` (`favicon.svg`, `favicon.ico` y los PNG de la PWA) se generan con `node dev/iconos.mjs`, que renderiza cada tamaño con Chrome o Chromium (`CHROME=ruta` indica otro ejecutable). El favicon usa una versión simplificada, sin la cara, para que se lea a 16 px.

## Instalación

Requiere una cuenta de Google y [clasp](https://github.com/google/clasp).

1. Se crea un proyecto independiente de Apps Script y se sube el contenido de `api/` con clasp (`clasp push`).
2. En las propiedades del script se definen `TOKEN` (por ejemplo, con `openssl rand -hex 32`; mínimo 32 caracteres), `ID_PELICULAS` e `ID_LIBROS`.
3. Se ejecuta la función `probar` desde el editor, que solicita los permisos y comprueba la configuración sin modificar datos.
4. Se implementa el script como aplicación web, ejecutada como su propietario y con acceso para cualquier persona. La API rechaza las peticiones que no incluyen el token.
5. Se publica la carpeta `docs/` con GitHub Pages. Al abrir la aplicación por primera vez se ingresan la URL de la implementación y el token.

## Actualización

- **API**: para conservar la URL, los cambios en `api/` se publican como una versión nueva de la misma implementación: `clasp push` y luego `clasp deploy -i <ID de la implementación>` (los identificadores se ven con `clasp deployments`).
- **Aplicación**: al cambiar archivos de `docs/` que se guardan en caché, se sube la versión de `CACHE` en `docs/sw.js` para que los dispositivos instalados se actualicen.

## Formato de las hojas

La API espera una hoja llamada `películas` y otra llamada `libros`, con datos desde la fila 5 y estas columnas: marca, título, director o autor, año y fecha. Cada categoría empieza con una fila sin casilla que lleva su nombre en la columna del título.

Dos filas corresponden al mismo título cuando coinciden en título y año, en el caso de las películas, o en título y autor, en el de los libros.

## Estructura

- `docs/`: la PWA (HTML, CSS y JavaScript). Se publica con GitHub Pages.
- `api/`: el script de Apps Script que lee y actualiza las hojas.
- `dev/`: un servidor local con datos de ejemplo (`server.mjs`) y el generador de íconos (`iconos.mjs`).
- `test/`: las pruebas de la API y de la lógica de la aplicación.

## Seguridad y privacidad

El token, los identificadores de las hojas y la URL de la API son propios de cada instalación y no forman parte del repositorio. En el dispositivo se guardan solo la URL, el token y una copia de las listas para el modo sin conexión; «desconectar», en el menú, borra esos datos.
