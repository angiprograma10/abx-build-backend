# MEGA specialist registry

This folder contains the versioned role specifications, complete specialist prompt instructions and shared quality rules used by MEGA's backend.

## Specialists
- MEGA CHAT
- MEGA DIRECTOR
- MEGA BUILD
- MEGA SCRIPTING
- MEGA UI
- MEGA VFX
- MEGA GAMEPLAY
- MEGA QA

registry.json contains the full registry and shared visual requirements. Each specialist also has an individual JSON file.

## Important
These are specialist instructions, responsibilities and acceptance criteria, not eight independently trained neural networks. Hugging Face stores and versions these files; the current production inference remains on the configured Gemini models.

The backend publishing workflow uploads this folder to agents/ in Angiblox/mega-gemini-data.
