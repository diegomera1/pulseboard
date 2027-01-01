# PulseBoard

**En desarrollo** · [English](README.md)

[Ver la demo local · 39 s](docs/demo.mp4) · [Subtítulos en español](docs/demo.es.vtt) · [English captions](docs/demo.en.vtt)

Panel de operaciones en tiempo real para equipos de producción ficticios. Cada tablero conserva su secuencia de cambios. Una tarjeta editada al mismo tiempo por dos operadores requiere resolver el conflicto.

![Operación de estudio](docs/images/board.png)

Con Node 24 LTS, ejecuta estos comandos desde la raíz del proyecto.

```sh
npm ci --ignore-scripts
npm run setup
npm run build
npm run dev
```

Entra en [127.0.0.1:6214](http://127.0.0.1:6214) desde dos perfiles de navegador separados. Usa Ivy y Luca. Pulsa **Pause sync** en el primer perfil, edita una tarjeta y guárdala. Cambia la misma tarjeta en el otro perfil. Al elegir **Resume sync** compara ambas versiones y decide cuál conservar. Puedes mover tarjetas con el teclado desde el formulario o arrastrarlas en escritorio.

Los datos continúan en el almacenamiento local de Wrangler al reiniciar. La presencia se calcula según las conexiones activas. Los borradores duran mientras exista la pestaña y la sesión. La cuenta de solo lectura no puede editar ni exportar. No expongas la selección de usuarios ficticios a internet.

`npm run e2e` verifica la aplicación y `npm run bench` repite el ensayo de 10 y 50 conexiones locales. Las métricas no representan una red distribuida real.

[Resultados](docs/evidence.md) · [Protocolo](docs/protocol.md) · [Entrevista](docs/study.md) · [Participación de IA](docs/AI-ASSISTANCE.md)

## Recorrido técnico

![¿Qué ocurre si se pierde el acuse?](docs/decision.es.svg)

Interrumpe la conexión después de guardar un cambio. El cliente conserva el identificador de la operación hasta recibir el acuse. El tablero reconoce un reenvío y recupera el resultado anterior. Al reconectar se solicitan los eventos que faltan o una copia completa.

[Pruebas y resultados](docs/evidence.md) · [Guía de estudio](docs/study.md) · [Asistencia de IA](docs/AI-ASSISTANCE.md)
