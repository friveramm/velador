# velador ☾

PWA para marcar desde el celular las películas vistas y los libros leídos. Los datos viven en dos Google Sheets, que siguen siendo la fuente de verdad.

```
docs/  PWA estática, sin frameworks ni build  ->  GitHub Pages
api/   Apps Script: listar y marcar/desmarcar ->  web app de Google
dev/   servidor local con datos de ejemplo
test/  tests de la API
```

## Desarrollo

```sh
node dev/server.mjs          # imprime la URL, la URL de la API y el token de prueba
node --test test/*.test.js   # tests
```

El servidor local corre el mismo `api/Codigo.js` contra datos en memoria. No toca ningún Sheet.

## Seguridad

- El endpoint es público y exige un token (mínimo 32 caracteres) en cada llamada.
- Token e IDs de los Sheets van en Script Properties: `TOKEN`, `ID_PELICULAS`, `ID_LIBROS`. Nunca en el repo.
- La API solo escribe en las columnas A (check) y E (fecha) de filas existentes.
- El scope de OAuth es `spreadsheets`: el acceso a solo esos dos archivos lo impone el código, no Google.

## Acoplamiento con los Sheets

- Hojas `películas` y `libros`, datos desde la fila 5.
- Repetidas: título + año en películas, título + autor en libros.
- `onEdit` no se dispara con cambios hechos por un script, por eso la API sincroniza repetidas y fechas ella misma.

## Pendiente

- [x] Desplegar `api/` y probar contra los Sheets reales
- [ ] Publicar `docs/` en GitHub Pages
- [ ] Modo offline (cola de cambios sin conexión)
