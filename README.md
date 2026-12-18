# velador

velador es una aplicación web para llevar la cuenta de películas vistas y libros leídos desde el teléfono. Las listas se guardan en dos hojas de cálculo de Google; la aplicación las consulta y actualiza a través de una API escrita en Apps Script.

Permite buscar y filtrar por categoría, director o autor, ordenar alfabéticamente o verlos agrupados por categoría como están en la hoja, y marcar cada título con su fecha. Si un título aparece en varias categorías, se marca en todas. - **Qué sigo** (brújula, arriba a la izquierda): sugiere el siguiente pendiente. Parte de la categoría donde se marcó algo más recientemente según la fecha y propone el título que sigue al último marcado; si ya no queda nada ahí, pasa a la categoría siguiente en el orden de la hoja, con vuelta al principio. Respeta la categoría y el director o autor elegidos. «otra» muestra la siguiente sugerencia y «marcar» abre la confirmación para marcarla.
- **Historial** (tocar la barra de avance): lo terminado este año y en total, el recuento de los últimos 12 meses, el ritmo mensual (terminados en esos meses divididos entre los meses transcurridos desde el primero con fecha, hasta 12) y los últimos terminados. Los marcados sin fecha no entran en los meses ni en el ritmo.
- **Barra de avance**: sigue la categoría y el director o autor elegidos, no solo el total.
- **Avance por categoría**: el selector de categoría muestra, junto a cada una, cuántos van («3 de 9») y una barra.

Sin conexión, los cambios quedan guardados en el dispositivo y se envían cuando la aplicación vuelve a tener internet.

## Estructura

- `docs/`: la PWA, en HTML, CSS y JavaScript sin dependencias ni paso de compilación. Se publica con GitHub Pages.
- `api/`: el script que lee y actualiza las hojas.
- `dev/`: un servidor local con datos de ejemplo.
- `test/`: las pruebas de la API y de la lógica de la aplicación.

## Desarrollo local

Requiere una versión reciente de Node.js.

```sh
node dev/server.mjs
```

El servidor muestra en la terminal la dirección de la aplicación y unas credenciales de prueba. Ejecuta el mismo código de `api/` sobre datos en memoria, por lo que no necesita una cuenta de Google.

Las pruebas se corren con:

```sh
node --test test/*.test.js
```

## Instalación

1. Se crea un proyecto independiente de Apps Script y se sube el contenido de `api/` con clasp.
2. En las propiedades del script se definen `TOKEN` (por ejemplo, con `openssl rand -hex 32`), `ID_PELICULAS` e `ID_LIBROS`.
3. Se ejecuta la función `probar` desde el editor, que solicita los permisos y comprueba la configuración sin modificar datos.
4. Se implementa el script como aplicación web, ejecutada como su propietario y con acceso para cualquier persona. La API rechaza las peticiones que no incluyen el token.
5. Se publica la carpeta `docs/` con GitHub Pages. Al abrir la aplicación por primera vez se ingresan la URL de la implementación y el token.

Para conservar la URL, los cambios posteriores en `api/` se publican como una versión nueva de la misma implementación.

## Formato de las hojas

La API espera una hoja llamada `películas` y otra llamada `libros`, con datos desde la fila 5 y estas columnas: marca, título, director o autor, año y fecha. Cada categoría empieza con una fila sin casilla que lleva su nombre en la columna del título.

Dos filas corresponden al mismo título cuando coinciden en título y año, en el caso de las películas, o en título y autor, en el de los libros.

## Credenciales

El token, los identificadores de las hojas y la URL de la API son propios de cada instalación y no forman parte del repositorio.
