# velador

velador es una aplicación web para llevar la cuenta de películas vistas y libros leídos desde el teléfono. Las listas se guardan en dos hojas de cálculo de Google; la aplicación las consulta y actualiza a través de una API escrita en Apps Script.

Permite buscar y filtrar por categoría, director o autor, y marcar cada título con su fecha. Si un título aparece en varias categorías, se marca en todas. Sin conexión, los cambios quedan guardados en el dispositivo y se envían cuando la aplicación vuelve a tener internet.

## Estructura

- `docs/`: la PWA, en HTML, CSS y JavaScript sin dependencias ni paso de compilación. Se publica con GitHub Pages.
- `api/`: el script que lee y actualiza las hojas.
- `dev/`: un servidor local con datos de ejemplo.
- `test/`: las pruebas de la API.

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
