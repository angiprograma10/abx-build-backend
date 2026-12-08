# MEGA — capturas temporales de Roblox Studio

## Estado y límites

El backend y la web ya incluyen la pasarela de capturas temporales:
- La web solicita una captura solo mientras existe un trabajo activo.
- El plugin consulta `GET /capture/poll/:code`, captura el viewport y envía PNG a `POST /capture`.
- La web recupera la última imagen mediante `GET /capture/latest/:code`.
- Las imágenes se guardan solo en memoria del proceso, con máximo de 12 sesiones, tope de 900.000 caracteres base64 y vencimiento de 3 minutos. No se guardan en Neon ni se publican en GitHub.
- El backend acepta solo PNG y solo una respuesta para una solicitud pendiente de 30 segundos.
- La captura depende de permiso explícito en Roblox Studio y del permiso HTTP del plugin para el dominio del backend.

**La pasarela no activa capturas por sí sola.** El plugin instalado en Roblox Studio todavía debe incorporar el módulo `plugin/MEGAStudioCapture.lua` y anunciar la feature `STUDIO_SCREEN_CAPTURE`. El repositorio no contiene el código fuente del plugin instalado, por lo que este módulo aún debe integrarse en la versión que utilizas.

## Integración en el plugin

1. Añade `plugin/MEGAStudioCapture.lua` como ModuleScript dentro del plugin.
2. Desde un botón visible del plugin (por ejemplo, “Permitir capturas MEGA”), requiere el módulo y ejecuta:

```lua
local StudioCapture = require(path.to.MEGAStudioCapture)
local ok, message = StudioCapture.Start(currentConnectionCode)
print(message)
```

3. Solo después de que `Start` devuelva `true`, incluye `StudioCapture.GetFeatureName()` en la lista `features` que envía el plugin a `POST /plugin/hello`. Reenvía el reporte de capacidades para que la web conozca el permiso.
4. Añade un control “Detener capturas” que llame `StudioCapture.Stop()`.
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

## Qué verá el usuario

Cuando la web detecte la feature anunciada:
- Durante un trabajo activo solicitará una captura aproximadamente cada 15 segundos.
- Mostrará la última captura recibida dentro del panel de progreso.
- El botón “Solicitar captura” permite pedir una imagen adicional.

Las capturas son vistas del viewport de Studio, no una grabación de la pantalla completa. La función se debe mantener opt-in y detenerse desde el plugin cuando el usuario lo solicite.
