# MEGA Local Bridge

Primer hito de conexión entre MEGA (Render) y el servidor MCP integrado en Roblox Studio.

## Qué hace esta versión

- Inicia el servidor MCP oficial de Roblox Studio como proceso local mediante stdio.
- Completa el handshake MCP y consulta tools/list.
- Mantiene una conexión saliente HTTPS con el backend MEGA.
- Permite únicamente herramientas de lectura: listar instancias, leer/buscar scripts, consultar estado/consola y capturar el viewport.
- No abre puertos entrantes en tu PC, no expone el servidor MCP a Internet y no lee archivos fuera del canal MCP.
- No permite editar scripts, ejecutar Luau, guardar/publicar lugares ni modificar el juego todavía.

## Requisitos

- Windows 10/11 o macOS.
- Node.js 18 o posterior.
- Roblox Studio actualizado, con Enable Studio as MCP server activado.
- MEGA backend desplegado con las rutas /bridge disponibles.

## Vinculación

La web de MEGA mostrará un código temporal desde Ajustes → Conectar Roblox Studio. El código dura cinco minutos y se usa una sola vez.

En la carpeta del repositorio, ejecuta:

    node bridge/mega-bridge.js --pair CODIGO_DE_MEGA

El puente usa https://abx-build-backend.onrender.com por defecto. Para pruebas con otro backend, define la variable MEGA_BACKEND_URL antes de ejecutarlo.

## Seguridad y límites

- El token de puente se genera aleatoriamente, se entrega una sola vez y el backend conserva solo su hash.
- El código de vinculación expira y no se puede reutilizar.
- La conexión siempre se inicia desde tu PC hacia el backend por HTTPS.
- El primer hito es de solo lectura. Las herramientas de edición y ejecución se habilitarán en una fase posterior, con aprobación visible y límites por operación.
- Cierra el puente con Ctrl+C. No compartas el código temporal ni el token de puente.

## Estado

Este paquete es una base de desarrollo. No se considera conectado hasta que el backend y la interfaz de MEGA incluyan el flujo de vinculación y la prueba de conexión termine correctamente.
