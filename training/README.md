# MEGA — dataset y entrenamiento del motor propio

## Dirección oficial

MEGA dejará de depender progresivamente de Gemini y tendrá un motor de inteligencia propio, especializado en Roblox Studio. Gemini es únicamente un respaldo temporal durante la transición.

La arquitectura objetivo contiene:
1. **Modelo base abierto**: modelo de código con licencia compatible, elegido mediante benchmark.
2. **Dataset MEGA**: ejemplos originales y revisados para Roblox Studio, Luau, construcción 3D, UI, gameplay, VFX, arquitectura e integración.
3. **Adaptador MEGA**: pesos LoRA entrenados sobre el modelo base. Este adaptador contiene la especialización aprendida de MEGA.
4. **Runtime propio**: servicio de inferencia que carga el modelo base y el adaptador, expuesto mediante una API compatible con OpenAI.
5. **Backend MEGA**: orquesta los especialistas, valida contratos, repara respuestas y envía solo acciones aceptadas al plugin.

Los agentes son roles de trabajo y políticas de ingeniería; el adaptador y el modelo base son los componentes que contienen los pesos neuronales. No se debe afirmar que un agente individual es una red independiente hasta que existan y se evalúen checkpoints separados.

## Qué hace Hugging Face

Hugging Face Hub versiona y almacena datasets y repositorios de modelos. Hugging Face Spaces puede alojar un prototipo de inferencia. **El Hub no entrena automáticamente nuestro modelo por guardar el dataset.**

Hay dos rutas de inferencia que no debemos confundir:
- **Inference Providers**: enruta solicitudes a proveedores de inferencia y es un servicio facturable. No se habilita en MEGA sin una autorización explícita.
- **Nuestro propio Space/endpoint**: ejecuta el modelo base y el adaptador MEGA. La carpeta `mega-hf-space/` incluye el prototipo del endpoint OpenAI-compatible.

En cuentas gratuitas ZeroGPU hay cuota diaria limitada. La documentación actual indica cinco minutos diarios para cuentas gratuitas, con asignación dinámica y límite de 120 segundos por ejecución. Esto sirve para pruebas controladas, no para prometer disponibilidad de producción. El entrenamiento LoRA necesita acceso a GPU y no se puede asegurar que el cupo gratuito disponible alcance para entrenarlo.

## Estado del modelo piloto

Candidato inicial para benchmark: `Qwen/Qwen2.5-Coder-1.5B-Instruct`, un modelo de código abierto con licencia Apache 2.0. Es solamente una base de comparación; no es todavía el modelo MEGA entrenado. Antes de elegirlo para producción hay que medir salida Luau, JSON, razonamiento, latencia, uso de memoria y calidad 3D/Roblox.

El Space prototipo puede cargar un adaptador opcional desde `MEGA_LORA_ADAPTER_ID`. No se debe configurar un adaptador como modelo principal hasta que supere el conjunto de pruebas reservado.

## Formato de datos

Cada línea JSONL usa el esquema de `training/dataset.schema.json`:

- `specialist`: responsable de la respuesta.
- `source_id`: identificador del caso, no un dato personal.
- `license`: procedencia y licencia.
- `verified`: solo `true` después de revisión humana.
- `messages`: conversación system/user/assistant. La respuesta debe respetar el contrato del especialista.

**Solo los ejemplos con `verified: true` entran al entrenamiento.** Los ejemplos piloto existentes no se consideran verificados automáticamente. No entrenar con respuestas que tengan acciones incorrectas, APIs inventadas, coordenadas defectuosas, código inseguro, contenido privado o material sin permiso.

## Corpus profesional inicial v1

Se añadieron ocho archivos independientes, uno por especialista, con 32 ejemplos originales sintéticos. Después se añadió un paquete v2 con 8 ejemplos de razonamiento, uno por agente, para un total de 40 ejemplos semilla:

- `training/mega-mega-chat-professional-v1.jsonl`
- `training/mega-mega-director-professional-v1.jsonl`
- `training/mega-mega-build-professional-v1.jsonl`
- `training/mega-mega-scripting-professional-v1.jsonl`
- `training/mega-mega-ui-professional-v1.jsonl`
- `training/mega-mega-fx-professional-v1.jsonl`
- `training/mega-mega-gameplay-professional-v1.jsonl`
- `training/mega-qa-professional-v1.jsonl`
- `training/mega-reasoning-seeds-v2.jsonl`

Cada registro incluye el contrato del especialista, una petición concreta, una respuesta de referencia, procedencia y un identificador estable. Los ejemplos están marcados `verified: false` deliberadamente: son semillas originales de alta calidad, no ejemplos ya revisados en Roblox Studio. No deben entrar a LoRA hasta que una persona compruebe cada salida, especialmente coordenadas, nombres de propiedades, scripts y acciones del plugin.

El paquete adicional `training/mega-reasoning-seeds-v2.jsonl` ejercita: CHAT (no inventar diagnósticos), DIRECTOR (preservar componentes existentes), BUILD (coordenadas y alcance preciso), SCRIPTING (autoridad de servidor y compras), UI (distinguir visual de funcional), FX (cambio local), GAMEPLAY (probabilidades y validación) y QA (auditoría adversarial). También queda `verified: false` y CI valida las ocho acciones/estructuras. Los 40 ejemplos siguen siendo semillas sintéticas pendientes de revisión humana; todavía no forman un dataset SFT verificado.

El conjunto reservado de evaluación vive en `training/evaluations/`. Incluye casos de CHAT, DIRECTOR, BUILD, SCRIPTING, UI, FX, GAMEPLAY y QA. **No mezclar esos prompts de evaluación con el entrenamiento.** Se deben ejecutar contra el modelo base y el adaptador para comparar calidad sin fuga de datos.

CI comprueba JSONL, metadatos, estructura de respuesta y compatibilidad de cada acción con `validateAction`. Esa validación determinista no sustituye una revisión visual ni Play Test en Studio.

## Flujo

1. Crear ejemplos originales para cada especialista.
2. Validar JSON, estructura, contrato de acciones y procedencia.
3. Revisar manualmente y marcar `verified: true`. El script `train_specialist.py` aplica también este filtro y excluye cualquier fila no verificada; el umbral mínimo de piloto es de 20 ejemplos revisados por especialista.
4. Convertir únicamente los ejemplos verificados al formato SFT de `training/prepare_sft.py`.
5. Publicar el JSONL crudo y el SFT versionado en el dataset privado de Hugging Face.
6. Separar train/validation/test por proyecto o familia de tareas para evitar fugas entre conjuntos.
7. Entrenar un adaptador LoRA con `training/train_lora.py` cuando exista GPU suficiente.
8. Comparar base vs adaptado con el mismo conjunto de evaluación, incluyendo los benchmarks de agentes y pruebas reales del contrato del plugin.
9. Publicar el adaptador como checkpoint versionado y conectar el Space.
10. Cambiar el tráfico por etapas: primero pruebas internas, después una fracción de solicitudes y finalmente motor propio principal. Mantener Gemini solo como respaldo hasta superar los criterios de aceptación.

## Herramientas de datos

Validar el dataset:

```bash
for dataset in training/mega-*-professional-v1.jsonl; do
  python training/validate_dataset.py "$dataset"
done
python training/validate_dataset.py training/mega-reasoning-seeds-v2.jsonl
```

Preparar SFT usando solo ejemplos verificados:

```bash
python training/prepare_sft.py \
  --input training/mega-mega-chat-professional-v1.jsonl \
  --input training/mega-mega-director-professional-v1.jsonl \
  --input training/mega-mega-build-professional-v1.jsonl \
  --input training/mega-mega-scripting-professional-v1.jsonl \
  --input training/mega-mega-ui-professional-v1.jsonl \
  --input training/mega-mega-fx-professional-v1.jsonl \
  --input training/mega-mega-gameplay-professional-v1.jsonl \
  --input training/mega-qa-professional-v1.jsonl \
  --input training/mega-reasoning-seeds-v2.jsonl \
  --output training/sft/mega-roblox-sft.jsonl
```

Instalar las dependencias de entrenamiento en un entorno con GPU compatible:

```bash
python -m pip install -r training/training-requirements.txt
```

Entrenar el adaptador (solo con un conjunto SFT verificado y tras comprobar que hay al menos 20 ejemplos revisados del especialista):

```bash
python training/train_lora.py --dataset training/sft/mega-roblox-sft.jsonl --output-dir ./mega-roblox-lora
```

El entrenamiento requiere una GPU CUDA con memoria suficiente. No se ejecuta automáticamente en el Hub ni al publicar el Dataset. El script ajusta un adaptador LoRA y supervisa solo las respuestas del asistente; no modifica el modelo base. No inicia infraestructura paga y no publica el modelo salvo que se indique explícitamente `--push-to-hub`.

**El Space ZeroGPU no es nuestro entorno de entrenamiento.** Su cuota gratuita es demasiado reducida para prometer un fine-tuning fiable; se reserva para pruebas breves de inferencia.

## Seguridad

- Nunca guardar tokens, contraseñas, claves o información personal en el dataset.
- Mantener el dataset privado por defecto.
- Usar solo ejemplos originales o material con licencia compatible.
- No incluir código privado de terceros ni respuestas no verificadas.
- Mantener un conjunto de prueba que nunca se use durante el entrenamiento.
- No desactivar la validación del backend para compensar debilidades del modelo.

## Publicación desde GitHub

El workflow **Publish MEGA dataset to Hugging Face** puede seguir publicando el conjunto. El token debe estar guardado como secreto `HF_TOKEN`; no debe copiarse al código, al sitio web ni al plugin.

Repositorio histórico predeterminado: `Angiblox/mega-gemini-data`. Se conserva por compatibilidad; puede seguir almacenando los datasets MEGA aunque su nombre antiguo mencione Gemini.


## Endurecimiento del entrenamiento por especialista

El script `training/train_specialist.py` crea un adaptador LoRA separado por agente. Su base predeterminada es `Qwen/Qwen2.5-Coder-1.5B-Instruct`, una escala más realista para el primer piloto que un modelo de 20B; sigue siendo necesario comprobar memoria GPU y licencia/model card antes de entrenar.

Reglas nuevas de integridad:
- Solo entran filas con `verified: true`; las semillas actuales permanecen excluidas.
- Cada fila verificada debe incluir `project_id`, `source_id` y licencia/procedencia explícita.
- Train/validation se separa por `project_id`, nunca por filas individuales, para evitar que variantes de un mismo proyecto aparezcan en ambos lados.
- Se requieren al menos 5 proyectos independientes y 20 ejemplos verificados del especialista antes del piloto.
- La validación predeterminada es 20%; se registra cuántos proyectos y ejemplos quedaron en cada lado.
- Los parámetros críticos se validan antes de descargar el modelo o reservar GPU.

Comando de simulación (solo cuando existan suficientes ejemplos verificados y con metadatos completos):

```bash
python training/train_specialist.py \\
  --dataset training/curated/mega-verified.jsonl \\
  --specialist mega-scripting \\
  --dry-run
```

Un `dry-run` solo valida la preparación y la separación; no descarga pesos ni entrena. La finalización de CI tampoco significa que se haya entrenado un modelo. El primer checkpoint solo se considerará candidato tras superar benchmark reservado y revisión humana en Roblox Studio.
