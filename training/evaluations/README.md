# MEGA — conjunto de evaluación BUILD y UI

Estos archivos son pruebas reservadas para medir la calidad de MEGA BUILD y MEGA UI. **No son datos de entrenamiento** y no deben mezclarse con los JSONL que se publican como ejemplos de entrenamiento.

## Archivos
- `mega-build-eval.jsonl`: 3 pruebas de construcción 3D.
- `mega-ui-eval.jsonl`: 3 pruebas de interfaces.

## Cómo evaluar
1. Ejecutar cada prompt en MEGA con el especialista indicado.
2. Guardar la respuesta y las acciones generadas.
3. Puntuar cada criterio como aprobado/no aprobado.
4. Marcar cualquier condición de fallo.
5. Repetir después de cambios en instrucciones, backend o modelos y comparar resultados.

## Puntuación
Por prueba: un punto por cada criterio aprobado. Registrar también si ocurrió una condición de fallo. No aprobar una prueba si la respuesta no es JSON válido, si el backend rechaza acciones o si falta una parte principal solicitada.

## Regla de separación
No copiar estas pruebas al conjunto de entrenamiento. Mantenerlas reservadas permite comprobar si las mejoras de MEGA realmente funcionan en solicitudes que no se usaron para construir los ejemplos.
