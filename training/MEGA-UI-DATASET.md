# MEGA UI dataset

Primer lote de ejemplos sintéticos originales para interfaces de Roblox Studio.

- `mega-ui-pilot.jsonl`: fuente con mensajes y especialista.
- `exports/mega-ui-gemini.jsonl`: formato Gemini `contents`.
- Usa `CREATE_TREE` bajo `StarterGui`; no afirma que los botones funcionen sin scripts/eventos.
- UDim2: arreglos `[scaleX, offsetX, scaleY, offsetY]`; AnchorPoint `[x,y]`; RGB `[r,g,b]`.
- Las clases y propiedades deben respetar el validador de `server.js`.

Hugging Face almacena/versiona los archivos; subirlos no entrena Gemini.
