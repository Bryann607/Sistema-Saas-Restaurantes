# Auditoría técnica y mejoras aplicadas

## Errores corregidos

1. **Inventario concurrente**
   - El consumo automático ahora aplica deltas dentro de transacciones.
   - Se rechazan consumos superiores al stock disponible.
   - El movimiento idempotente evita descuentos duplicados.

2. **Cantidades negativas**
   - Entradas, salidas y reposiciones rechazan valores menores o iguales a cero.
   - Los ajustes manuales requieren una cantidad positiva.

3. **Delivery obsoleto**
   - Se retiró de la interfaz visible.
   - Los tipos aceptados son Mesa y Para llevar.
   - Se corrigió la documentación y el reporte por tipo.

4. **Rutas de almacenamiento SQLite**
   - README actualizado de `data/` a `.runtime-data/`.

5. **Carga de imágenes**
   - Agregar y editar platillos usa exclusivamente `photoUrl`.
   - La interfaz indica URL HTTPS y deshabilita la expectativa de subida de archivos.

## Diseño aplicado

- Fondo formal más sobrio y jerarquía visual consistente.
- Tarjetas con bordes suaves y elevación moderada.
- Navegación lateral más compacta.
- KPI con acento visual discreto.
- Animaciones de entrada y apertura de modal.
- Transiciones pequeñas en tarjetas, tablas y navegación.
- Respeto de `prefers-reduced-motion`.
- Diseño adaptable para escritorio y móvil.

## Pendientes relevantes

1. Completar operación visual de sucursales en pedidos, cocina y caja.
2. Añadir interfaz de inventario completa para insumos y recetas.
3. Completar descarga real de exportaciones desde UI.
4. Completar UI visible para descuentos, propinas y extornos.
5. Implementar RLS/RLS contextual si se exige defensa adicional en PostgreSQL.
6. Sustituir SSE por WebSocket solo si se agrega una dependencia autorizada.
