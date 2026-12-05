# MEGA — ejecución exclusiva con Gemini

MEGA usa exclusivamente modelos de Google Gemini para generación. No se debe conectar un servidor de inferencia de otra familia de modelos ni configurar endpoints de OpenAI-compatible para sustituir Gemini.

## Arquitectura

- Render: backend y orquestador de MEGA.
- Google Gemini API: único motor generativo.
- MEGA DIRECTOR, BUILD, SCRIPTING, UI, FX, GAMEPLAY y QA: roles coordinados mediante instrucciones y prompts especializados que usan Gemini.
- Hugging Face Hub: almacenamiento versionado de datasets; no ejecuta ni entrena los pesos propietarios de Gemini.
- Roblox Studio: recibe las acciones validadas y las ejecuta después de la confirmación del usuario.

## Configuración en Render

Configura únicamente la variable secreta:

- `GEMINI_API_KEY`: clave de Google AI Studio / Gemini API.

Opcionalmente, `GEMINI_MODEL` puede definir el modelo predeterminado admitido por el backend. Los niveles MEGA seleccionan modelos Gemini de acuerdo con su perfil y sus límites. No configures `MEGA_INFERENCE_URL`: el backend ignora la ruta de inferencia propia y utiliza Gemini.

## Sobre el entrenamiento

No existe un método para que Hugging Face ajuste directamente los pesos internos de Gemini. Los datasets se pueden crear, validar y almacenar en Hugging Face. El ajuste supervisado de Gemini se ofrece mediante Google Gemini Enterprise Agent Platform / Vertex AI y requiere subir los archivos a Google Cloud Storage. Puede tener costes.

Consulta `training/README.md` para el flujo de preparación y publicación de datasets. No se ha entrenado ni publicado ningún modelo personalizado todavía.
