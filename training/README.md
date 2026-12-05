# MEGA — datos y mejora de modelos Gemini

MEGA utilizará exclusivamente modelos de Google Gemini como modelos generativos. Los roles MEGA (DIRECTOR, CHAT, BUILD, SCRIPTING, UI, FX, GAMEPLAY y QA) son especializaciones de instrucciones, coordinación y evaluación; no son modelos independientes entrenados.

## Qué hace Hugging Face en este proyecto

Hugging Face Hub se utilizará como almacén versionado para los datasets originales de MEGA. **No puede entrenar ni modificar los pesos internos de Gemini.** El uso gratuito del Hub permite alojar datos dentro de sus límites y políticas, pero no proporciona entrenamiento gratuito de Gemini.

La documentación vigente de Google indica que el ajuste supervisado de Gemini se realiza mediante Gemini Enterprise Agent Platform / Vertex AI. Los archivos de ajuste deben subirse a Google Cloud Storage y el trabajo de ajuste se ejecuta en la infraestructura de Google. Puede generar cargos; no se debe iniciar sin revisar precios y autorización del titular de la cuenta.

## Flujo actual

1. Crear ejemplos originales y revisados por especialista.
2. Validar que cada respuesta cumpla el contrato de MEGA: JSON con `reply` y `actions`.
3. Convertir el formato interno de MEGA al formato JSONL de Gemini.
4. Guardar y versionar los datos en un Dataset privado de Hugging Face, incluyendo el registro de especialistas en `agents/`.
5. Cuando exista suficiente material y se autorice el coste, transferir el JSONL a Google Cloud Storage y evaluar un ajuste supervisado de Gemini.
6. Comparar el modelo ajustado con Gemini base usando pruebas reservadas. No reemplazar el modelo de producción sin demostrar mejoras.

## Archivos

- `mega-build-pilot.jsonl`: tres ejemplos originales de construcción; sirven para probar el formato, no para entrenar un modelo útil.
- `prepare_gemini_dataset.py`: convierte los ejemplos al formato JSONL de ajuste de Gemini.
- `publish_hf_dataset.py`: sube los archivos exportados y la carpeta `agents/` al Dataset privado de Hugging Face.
- `export_agents.js`: genera el registro versionado de MEGA CHAT, DIRECTOR, BUILD, SCRIPTING, UI, VFX, GAMEPLAY y QA a partir del registro real del backend.
- `huggingface/README.md`: instrucciones del espacio de datasets.
- `dataset.schema.json`: esquema interno de los ejemplos MEGA.

## Recuperación de ejemplos durante la ejecución

El backend incorpora `mega-examples.js`, que carga los JSONL versionados en `training/exports/` y selecciona hasta dos ejemplos relevantes para MEGA BUILD o MEGA UI mediante coincidencia léxica local. Solo se envía a Gemini una versión resumida de cada ejemplo (solicitud, respuesta y estructura de acciones), con un límite de contexto; no se copian acciones completas ni se necesita consultar Hugging Face en cada petición.

Esto es recuperación de contexto (RAG ligero), no entrenamiento ni modificación de los pesos de Gemini. Los especialistas SCRIPTING, FX y GAMEPLAY no reciben ejemplos de BUILD/UI que no correspondan a su tarea. Las pruebas de recuperación están en `test/mega-examples.test.js`.

## Preparar el piloto

```bash
python training/prepare_gemini_dataset.py \
  --input training/mega-build-pilot.jsonl \
  --output training/exports/mega-build-gemini.jsonl
```

Para un experimento serio, Google recomienda comenzar con al menos 100 ejemplos y también recomienda un conjunto de validación. Separar entrenamiento, validación y prueba por proyecto/origen evita que construcciones casi idénticas aparezcan en varios conjuntos.

## Seguridad y calidad

- Utiliza ejemplos originales de MEGA o material cuya licencia permita expresamente ese uso.
- No guardes claves API, tokens, datos personales ni código privado de terceros.
- Revisa manualmente las acciones Roblox, coordenadas, dependencias, rutas, clases y código Luau.
- No incluyas respuestas que inventen APIs, assets o capacidades del plugin.
- Mantén un conjunto de prueba fijo que no se use para ajustar el modelo.
- No publiques datasets privados sin revisar permisos y contenido.

## Importante

La preparación y el almacenamiento de datasets pueden hacerse sin GPU local. El script de conversión usa la CPU solo durante unos segundos para procesar texto; no entrena ningún modelo. El ajuste real de Gemini no ocurre en Hugging Face y no es un servicio gratuito garantizado.

## Publicar desde GitHub sin usar tu PC

Abre GitHub Actions y ejecuta manualmente **Publish MEGA dataset to Hugging Face**. El flujo exporta las definiciones actuales de `agents/` y las publica en `Angiblox/mega-gemini-data/agents/`, además de subir los JSONL a `data/`. Requiere que el secreto `HF_TOKEN` ya esté configurado; no pegues el token en el código ni en el chat.
