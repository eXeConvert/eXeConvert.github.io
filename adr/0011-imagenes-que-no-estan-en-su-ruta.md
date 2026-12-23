# 0011. Buscar las imágenes que no están en su ruta y avisar de las que faltan

- **Estado:** aceptada
- **Fecha:** 2026-12-23

## Contexto

Probado con un informe real de LyX, publicado en GitHub, entraban 2 de sus 5
imágenes. Las otras 3 tenían la ruta escrita desde la carpeta del proyecto
(`Informe/graficos/x.png`) y no desde la del documento (`graficos/x.png`). En
su lugar quedaba «[Imagen: …]», sin ningún aviso al terminar.

El mismo informe dejaba sueltos en la primera página los correos y la facultad
de los autores, cuyos nombres no se importan.

## Decisión

- Si una imagen no está en su ruta, se le quitan las carpetas del principio,
  de una en una, hasta encontrarla. Vale para el disco y para un `.zip`, y para
  las rutas absolutas de otro ordenador.
- En un `.zip`, si aun así no aparece, se busca solo por el nombre, y se acepta
  únicamente si hay una sola con ese nombre.
- Las que faltan se dicen al terminar, en la web y en la terminal.
- Los datos de contacto de los autores se quitan solo si el documento declara
  un autor (`\author`, o el estilo «Autor» de LyX).

## Alternativas descartadas

- **Buscar por el nombre también en el disco.** Obligaría a recorrer carpetas
  que el documento no nombra, y podría meter en el proyecto una imagen ajena.
- **Hacerlo también en las páginas web.** Un sitio repite nombres
  (`logo.png`, `image1.png`) en muchas carpetas; no se ha visto ningún caso que
  lo pida.
- **Quitar siempre los correos y las direcciones.** Las cartas y los
  currículums usan las mismas órdenes, y ahí son el contenido.

## Consecuencias

- Una ruta mal escrita puede llevar a otra imagen con el mismo nombre que esté
  más cerca del documento. Es raro, y se ve en la vista previa.
- Los formatos EPS y PDF siguen sin admitirse, pero ahora se avisa.
