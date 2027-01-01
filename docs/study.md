# PulseBoard · guía de entrevista

1. Lee `shared/protocol.ts`. Distingue el número de evento de la versión de tarjeta y del identificador único de una operación.
2. En `worker/index.ts`, sigue la membresía desde la cookie hasta la creación del nombre del Durable Object. Prueba una identidad de solo lectura y otra del segundo equipo.
3. En `worker/room.ts`, dibuja dos cambios sobre la versión 1. Explica por qué la comparación y la escritura deben ser una sola transacción. Identifica qué se conserva al hibernar.
4. En `src/connection.ts`, sigue una pérdida de conexión después de guardar, pero antes de recibir el acuse de recibo. Compara una reconexión de 32 cambios con otra de 160.
5. Examina `scripts/benchmark.ts` y los JSON en `results/`. Señala qué tiempos incluyen el cliente, qué depende de la red local y qué faltaría medir fuera del equipo.

## Ejercicios para Diego

- Añade una fecha límite por tarjeta. Cambia el contrato, el editor y la validación. Comprueba que un valor inválido deja intacta la secuencia.
- Reproduce un conflicto de título y otro de responsable. Diseña una combinación por campo y explica qué ocurre si ambos operadores cambian el mismo campo.
- Simula un evento ausente en una prueba unitaria. Confirma que el cliente pide el estado completo en lugar de aplicar un salto.
- Modifica el banco de pruebas para guardar un histograma de latencias sin mezclar percentiles de ejecuciones distintas.

## Preguntas probables

**What happens if the acknowledgment is lost?** El cliente guarda la operación pendiente en la pestaña y reenvía el mismo identificador. La sala devuelve el acuse existente sin escribir otra vez.

**Why is the activity log behind?** El tablero confirma antes de la proyección asíncrona en D1. La interfaz no debe tomar decisiones de concurrencia desde esa proyección.

**How do you prove convergence?** Primero compara secuencias y después todos los campos de cada tarjeta con la instantánea del servidor. Muestra una ejecución reproducible, incluidas sus limitaciones.

Registra tu propio cambio y su prueba en [el seguimiento de IA](AI-ASSISTANCE.md).
