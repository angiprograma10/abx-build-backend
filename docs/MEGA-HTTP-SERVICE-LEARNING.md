# MEGA: conexión directa por HttpService y memoria de resultados

## Arquitectura sin puente local

El flujo principal de MEGA no necesita Node.js instalado en la PC del usuario ni un proceso externo:
1. El sitio web de MEGA envía la solicitud al backend de Render.
2. Render genera y valida la respuesta/acciones.
3. El backend coloca las acciones en la cola de la sesión.
4. El plugin de Roblox Studio consulta la cola mediante HTTP y aplica las acciones admitidas.
5. El plugin reporta resultados de acciones aplicadas, fallidas o rechazadas al backend.
6. Render conserva señales agregadas de resultados en PostgreSQL y las añade al contexto de futuras solicitudes MEGA del mismo perfil.

El plugin usa el servicio HttpService de Roblox Studio para comunicarse con el dominio del backend. En el primer uso, Roblox puede pedir autorización para que el plugin se comunique con ese dominio. El usuario puede aceptar o revocar esa autorización desde Studio.

## Contrato HTTP del flujo principal

- POST /register: registra el código de sesión emitido por el plugin.
- POST /plugin/hello: declara versión, capacidades y funciones del plugin.
- POST /plugin/context: envía una instantánea estructural limitada del proyecto.
- POST /connect: vincula el código de Studio con la página de MEGA.
- POST /chat: envía la petición al motor de IA.
- POST /send: coloca una acción validada en la cola del plugin.
- GET /poll/:code: permite al plugin recoger la siguiente acción.
- POST /report: recibe el resultado de una acción (applied, failed o rejected).
- POST /capture y rutas /capture/*: admiten capturas cuando el plugin instalado declara y habilita esa función.

## Qué significa aprendizaje

El backend mantiene una memoria temporal de los últimos informes de la sesión y, cuando PostgreSQL está configurado, guarda además un resumen limitado por perfil con los conteos de acciones aplicadas, fallidas y rechazadas por tipo. Ese resumen se recupera al preparar futuras solicitudes y ayuda al motor a priorizar validaciones y evitar repetir patrones problemáticos.

Esto es memoria/retroalimentación de ejecución, no un fine-tuning automático. Los pesos del modelo solo cambian si un modelo se entrena por separado en infraestructura externa con GPU, un dataset curado y evaluación antes de publicarlo.

## Puente MCP local

El puente Node.js/MCP es opcional y separado del flujo principal. Solo añade herramientas MCP de lectura local para inspeccionar Studio. No es necesario para enviar peticiones, recibir acciones ni guardar los resultados normales del plugin mediante HttpService.
