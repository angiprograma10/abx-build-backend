# MEGA Local Bridge

Primera versión del puente local entre MEGA y el servidor MCP integrado en Roblox Studio.

## Qué hace esta versión

- Inicia el servidor MCP oficial de Roblox Studio por stdio.
- Detecta el protocolo MCP moderno o el legacy mediante server/discover, consulta tools/list y verifica que Studio publique list_roblox_studios.
- Mantiene una conexión HTTPS saliente hacia el backend de MEGA.
- Permite únicamente herramientas de lectura: listar instancias, consultar estado, leer/buscar scripts, consultar consola y capturar el viewport.
- No abre puertos entrantes en tu PC. En Windows el proceso MCP se inicia oculto; la terminal donde ejecutas MEGA Bridge permanece visible.
- No permite editar scripts, ejecutar Luau, iniciar/detener pruebas, guardar/publicar lugares ni modificar el juego.

## Requisitos

- Windows 10/11 o macOS.
- Node.js 24 LTS o Node.js 26 LTS.
- Roblox Studio actualizado, con Enable Studio as MCP server activado.
- Backend MEGA desplegado con las rutas bridge y PostgreSQL disponible.

## Vinculación

1. Abre MEGA y selecciona Studio MCP.
2. Pulsa Generar código de conexión.
3. Descarga y extrae el paquete del puente.
4. Abre una terminal dentro de la carpeta extraída y ejecuta el comando que muestra MEGA:

   node bridge/mega-bridge.js --pair CODIGO_DE_MEGA

El código expira a los cinco minutos y solo se puede usar una vez. El puente inicia y valida Roblox Studio MCP antes de consumirlo. Mantén abierta la terminal mientras uses la conexión.

## Seguridad y límites

- El código temporal se guarda como hash en PostgreSQL y expira.
- La web genera una credencial aleatoria independiente por pestaña; el backend almacena solo su hash y la exige para consultar estado, enviar consultas y recuperar resultados.
- La credencial del puente se genera aleatoriamente, se entrega una sola vez y el backend conserva únicamente su hash.
- La sesión, las herramientas disponibles y la cola de comandos se guardan en PostgreSQL; los comandos expirados se eliminan.
- Cada resultado debe corresponder a una consulta que ese puente haya recibido.
- La lista de herramientas está limitada en el backend y en el cliente local. No se permite multi_edit, execute_luau, start_stop_play, save_place ni otras operaciones que cambien el proyecto.
- Cierra el puente con Ctrl+C. El cliente avisa al backend, cierra stdio de forma ordenada y fuerza el cierre del proceso MCP solo si no termina. Si la conexión se pierde, la sesión deja de mostrarse como activa y el puente debe volver a vincularse cuando su credencial ya no sea válida.
- No compartas el código temporal ni la credencial del puente.

## Estado

Este paquete es una versión de lectura y diagnóstico. No construye ni modifica el juego. La vinculación solo debe considerarse lista después de que la prueba de MEGA consulte Roblox Studio y muestre una respuesta real.
