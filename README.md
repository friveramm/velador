# velador ☾

PWA para marcar desde el celular las películas vistas y los libros leídos. Los datos viven en dos Google Sheets privados, que siguen siendo la fuente de verdad.

```
celular                 Google
┌──────────┐  HTTPS   ┌─────────────┐    ┌──────────────────┐
│   PWA    │ + token  │ Apps Script │───►│ Sheet películas  │
│ (docs/)  │ ───────► │   (api/)    │    │ Sheet libros     │
└──────────┘          └─────────────┘    └──────────────────┘
```

## Funciones

- Listas en orden alfabético por título, con sus categorías
- Buscar por título, autor, director, año o categoría, sin importar tildes
- Marcar y desmarcar con confirmación, y con deshacer
- Al marcar se pone la fecha y se sincronizan las filas repetidas
- Filtros con buscador por categoría y por director o autor, filtro por pendientes o vistos, y avance total
- Funciona sin conexión: los cambios quedan en una cola local y se suben al volver a abrir la app con internet, con la fecha en que se marcaron

## Estructura

```
docs/  PWA estática, sin frameworks ni build (publicada con GitHub Pages)
api/   Apps Script: listar y marcar/desmarcar (desplegado como web app)
dev/   servidor local con datos de ejemplo
test/  tests de la API
```

## Desarrollo

```sh
node dev/server.mjs          # imprime la URL, la URL de la API y un token de prueba
node --test test/*.test.js   # tests
```

El servidor local corre el mismo `api/Codigo.js` contra datos en memoria. No toca ningún Sheet ni necesita credenciales.

## Despliegue

1. Crear un proyecto standalone de Apps Script y subir `api/` con clasp.
2. En Script Properties definir `TOKEN` (`openssl rand -hex 32`), `ID_PELICULAS` e `ID_LIBROS`.
3. Ejecutar `probar` desde el editor para autorizar y validar la configuración. Solo lee.
4. Desplegar como web app: ejecutar como el propietario, acceso para cualquiera.
5. Publicar `docs/` con GitHub Pages (rama `main`, carpeta `/docs`).
6. Abrir la PWA e ingresar la URL `/exec` y el token.

Después de cambiar `api/`, hay que publicar una versión nueva **en el mismo despliegue** para conservar la URL.

## Modelo de seguridad

- El endpoint es público y exige un token (mínimo 32 caracteres) en cada llamada.
- El token, los IDs y la URL de la API **no van en el repo**. Los archivos locales con esos datos (`*.local`, `.clasp.json`, `.env*`) están ignorados por git.
- En el cliente, la URL y el token se guardan en `localStorage`. La PWA solo acepta una URL de Apps Script y su CSP restringe las conexiones a Google.
- `localStorage` se comparte por origen: cualquier otra página publicada en el mismo dominio podría leerlo. No alojar código de terceros o no confiable en ese origen.
- La API solo escribe en las columnas A (check) y E (fecha) de filas existentes.
- El scope de OAuth es `spreadsheets`: el acceso a solo esos dos archivos lo impone el código, no Google. Quien controle la cuenta de Google o pueda editar el proyecto de Apps Script queda fuera de esta protección.
- Si el token se filtra, se reemplaza en Script Properties y el anterior deja de funcionar de inmediato.

## Acoplamiento con los Sheets

- Hojas `películas` y `libros`, datos desde la fila 5.
- Repetidas: título + año en películas, título + autor en libros.
- `onEdit` no se dispara con cambios hechos por un script, por eso la API sincroniza repetidas y fechas ella misma.
