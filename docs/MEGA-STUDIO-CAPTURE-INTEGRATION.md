# MEGA — capturas temporales de Roblox Studio

## Estado y límites

El backend y la web ya incluyen la pasarela de capturas temporales:
- La web solicita una captura solo mientras existe un trabajo activo.
- El plugin consulta `GET /capture/poll/:code`, captura el viewport y envía PNG a `POST /capture`.
- La web recupera la última imagen mediante `GET /capture/latest/:code`.
- Las imágenes se guardan solo en memoria del proceso, con máximo de 12 sesiones, tope de 900.000 caracteres base64 y vencimiento de 3 minutos. No se guardan en Neon ni se publican en GitHub.
- El backend acepta solo PNG y solo una respuesta para una solicitud pendiente de 30 segundos.
- La captura depende de permiso explícito en Roblox Studio y del permiso HTTP del plugin para el dominio del backend.

**La pasarela no puede activar el plugin por sí sola.** El módulo está preparado para capturas automáticas, pero el código fuente principal del plugin instalado no está en este repositorio. Debe integrarse una sola vez en el ciclo de conexión del plugin y anunciar la feature `STUDIO_SCREEN_CAPTURE` después de obtener permiso.

## Integración en el plugin

1. Añade `plugin/MEGAStudioCapture.lua` como ModuleScript dentro del plugin.
2. Inmediatamente después de completar la conexión del plugin con el sitio web, requiere el módulo y ejecuta automáticamente (no hace falta un botón para cada captura):

```lua
local StudioCapture = require(path.to.MEGAStudioCapture)
local ok, message = StudioCapture.Start(currentConnectionCode)
print(message)
```

3. Solo después de que `Start` devuelva `true`, incluye `StudioCapture.GetFeatureName()` en la lista `features` que envía el plugin a `POST /plugin/hello`. Reenvía el reporte de capacidades para que la web conozca el permiso. La web solicitará imágenes automáticamente durante el trabajo y mantendrá una ventana breve de capturas después de que MEGA termine de generar el plan, mientras Studio aplica la cola.
4. Añade un control “Detener capturas” que llame `StudioCapture.Stop()`; el usuario conserva el control y puede revocar la captura en cualquier momento.
5. Si el usuario niega el permiso, no anuncies `STUDIO_SCREEN_CAPTURE` y no intentes capturar.

## APIs oficiales utilizadas

- `StudioCaptureService:RequestScreenshotPermissionAsync()` pide permiso al usuario.
- `StudioCaptureService:CanCaptureScreenshot()` comprueba si el viewport se puede capturar.
- `StudioCaptureService:CaptureScreenshot()` devuelve `StudioScreenshotCapture`, cuyo buffer se completa de forma asíncrona.
- `StudioScreenshotCapture:ScaleAsync()` reduce la imagen a 640×360.
- `EncodingService:Base64Encode()` codifica el PNG para transportarlo como JSON.
- `HttpService:RequestAsync()` comunica el plugin con el backend; Roblox puede pedir permiso HTTP al usuario la primera vez.

Referencias:
- https://create.roblox.com/docs/reference/engine/classes/StudioCaptureService
- https://create.roblox.com/docs/reference/engine/classes/StudioScreenshotCapture
- https://create.roblox.com/docs/reference/engine/classes/EncodingService
- https://create.roblox.com/docs/cloud-services/http-service

## Nano Banana: configuración y costo

Las tres propuestas con imágenes reales usan la API oficial de Gemini Nano Banana 2 Lite (gemini-3.1-flash-lite-image). La generación está desactivada por defecto para evitar cargos accidentales. El nivel gratuito de la API no está disponible para este modelo de imagen; Google publica un precio estándar aproximado de USD $0.0336 por imagen 1K. Tres propuestas cuestan aproximadamente USD $0.1008 por solicitud, más el costo de entrada de texto y cualquier cambio futuro de tarifa.

No habilites MEGA_NANO_BANANA_ENABLED=true ni actives facturación sin que un adulto responsable revise y autorice primero el costo. Si se autoriza, configura en Render:
- MEGA_NANO_BANANA_ENABLED=true
- MEGA_NANO_BANANA_MODEL=gemini-3.1-flash-lite-image

La clave GEMINI_API_KEY existente se reutiliza en el servidor; nunca se envía al navegador ni al plugin. El endpoint /inference/status indica si Nano Banana está habilitado y configurado sin revelar secretos.

## Qué verá el usuario

Cuando la web detecte la feature anunciada:
- Durante un trabajo activo solicitará capturas aproximadamente cada 8 segundos.
- Mostrará la última captura recibida dentro del panel de progreso.
- El botón “Capturar ahora” permite pedir una imagen adicional; no es necesario pulsarlo para el flujo automático.

Las capturas son vistas del viewport de Studio, no una grabación de la pantalla completa. La función se debe mantener opt-in y detenerse desde el plugin cuando el usuario lo solicite.
