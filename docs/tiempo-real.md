# Tiempo real del KDS

## Canal SSE

La ruta `GET /api/restaurant/kitchen/stream` usa Server-Sent Events (RF10/RNF08).
El cliente se autentica con el token Bearer incluido como parámetro `token` únicamente por limitación de `EventSource`, que no admite cabeceras personalizadas.
La ruta valida rol y tenant vigentes antes de abrir el canal.

Al conectar envía un evento `snapshot` con la cola actual. Los cambios posteriores se publican como eventos `kds` filtrados por `tenantId`.
Los eventos llevan `id` de SSE y una firma interna de línea/estado evita repetir una comanda ya procesada.

El tablero conserva el polling cada cinco segundos como respaldo si SSE se desconecta o no está disponible.

## WebSocket

El informe menciona WebSocket, pero Node.js no incluye un servidor WebSocket nativo completo sin una dependencia externa.
SSE es la implementación elegida porque no se agregaron dependencias y cumple reconexión, cola vigente y entrega unidireccional servidor→KDS.
