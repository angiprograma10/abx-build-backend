# MEGA AI — datos y entrenamiento de especialistas

Cada especialidad tendrá su propio conjunto de datos y su propio adaptador LoRA:

- `mega-build`
- `mega-scripting`
- `mega-ui`
- `mega-fx`
- `mega-gameplay`
- Opcionalmente `mega-director` y `mega-qa`

## Modelo base y compatibilidad

El modelo base aprobado para esta línea de trabajo es **`openai/gpt-oss-20b`**. No uses instrucciones, dependencias ni configuraciones de Qwen para entrenar este modelo.

Puntos de referencia:
- [OpenAI: fine-tuning de gpt-oss con Transformers](https://developers.openai.com/cookbook/articles/gpt-oss/fine-tune-transfomers)
- [Hugging Face: recetas de entrenamiento gpt-oss](https://github.com/huggingface/gpt-oss-recipes)
- [OpenAI: repositorio oficial gpt-oss](https://github.com/openai/gpt-oss)

La receta oficial de fine-tuning muestra Transformers `>=4.55.0`, TRL `>=0.20.0` y PEFT `>=0.17.0`, además de LoRA sobre capas lineales y parámetros de proyección de expertos porque gpt-oss-20b es una arquitectura MoE. La configuración exacta debe validarse con las versiones instaladas y el hardware elegido.

## No mezclar roles

Un ejemplo de BUILD debe enseñar diseño espacial y acciones de construcción. Un ejemplo de SCRIPTING debe enseñar Luau, eventos, arquitectura cliente/servidor y validación. UI debe enseñar árboles CREATE_TREE, layout y contratos de interacción. FX debe enseñar propiedades y relaciones visuales. GAMEPLAY debe enseñar mecánicas y estados.

Los conjuntos pueden compartir ejemplos de proyectos completos como contexto, pero cada ejemplo debe marcar claramente qué especialista está aprendiendo.

## Formato

Un archivo JSONL contiene un objeto JSON por línea con:
- `specialist`: identificador del especialista.
- `source_id`: identificador único del ejemplo.
- `license`: procedencia/licencia del contenido.
- `messages`: mensajes con roles `system`, `user` y `assistant`.

La salida del asistente debe respetar el contrato del plugin: JSON con `reply` y `actions`. Consulta `dataset.schema.json` para el formato mínimo.

## Piloto MEGA BUILD

`mega-build-pilot.jsonl` contiene tres ejemplos originales de arquitectura: torre medieval, faro costero y pabellón moderno. Es un **piloto de formato y flujo**, no un conjunto suficientemente grande para afirmar que el especialista ya aprendió ni para publicar un adaptador.

Validación y entrenamiento de prueba:

```bash
python training/train_lora.py --data training/mega-build-pilot.jsonl --output-dir artifacts/mega-build-pilot
```

El script valida el JSONL, registra el hash SHA-256 del dataset y prepara un adaptador LoRA. Requiere una GPU CUDA compatible y memoria suficiente; la receta de referencia de OpenAI usa una H100 de 80 GB. No se debe ejecutar en una máquina sin GPU compatible ni asumir que una GPU menor funcionará con estos valores.

El adaptador resultante queda en modo piloto. Antes de promoverlo:
1. Crear conjuntos separados de entrenamiento, validación y prueba por proyecto/origen.
2. Evaluar geometría, escala, apoyos, huecos, colisiones, paleta, materiales y fidelidad a la petición.
3. Probar el adaptador con la misma versión de base en el runtime de inferencia.
4. Confirmar compatibilidad de carga LoRA con la versión de vLLM utilizada por MEGA.
5. Comparar contra el modelo base y el prompt actual; promover solo si hay mejoras medibles sin regresiones.

## Calidad y procedencia

- Utiliza código original, ejemplos propios y documentación reutilizable conforme a sus licencias.
- Registra fuente, licencia, autoría y fecha de cada conjunto externo que se incorpore.
- No incluyas secretos, tokens, datos personales, código privado ni assets sin permiso.
- Revisa manualmente los ejemplos antes de entrenar; descarta respuestas con APIs inventadas, rutas incorrectas o código que no pueda validarse.
- Separa entrenamiento, validación y prueba por proyecto/origen para evitar que ejemplos casi idénticos aparezcan en más de una partición.
- Conserva un conjunto de evaluación fijo que no se use para entrenar.

## Registro obligatorio de cada adaptador

- Identificador y versión del modelo base.
- Commit/hash del dataset.
- Configuración de entrenamiento.
- Métricas de validación y prueba.
- Informe de regresiones.
- Ruta/versión del adaptador exportado.

La promoción a producción debe ser manual después de aprobar el benchmark de Roblox Studio.
