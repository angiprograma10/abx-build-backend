# MEGA backend capability matrix

This document separates what the backend currently validates from what has been verified in a live Roblox Studio plugin session.

## Evidence levels

- **Backend validated**: `server.js` recognizes and sanitizes the action payload.
- **Model output supported**: the MEGA specialist prompts describe the action or class.
- **Plugin runtime unverified**: the plugin source is installed inside Roblox Studio and is not stored in this repository. Backend acceptance alone does not prove that the plugin executes an action.
- **Studio verified**: only mark this after a real plugin execution and inspection in Roblox Studio.

## Current backend action families

| Family | Backend contract | Important limits / notes | Plugin runtime |
|---|---|---|---|
| Physical parts and structures | `CREATE_PART`, `CREATE_STRUCTURE`, `CREATE_MODEL_BLUEPRINT`, `CREATE_TREE` | Blueprint: 1–250 parts; structure limit is configured separately; supported shapes are validated. | Unverified |
| Scripts and values | `CREATE_SCRIPT`, `CREATE_VALUE`, `CREATE_REMOTE`, `CREATE_SYSTEM` | Script size capped; privileged/dynamic execution APIs and arbitrary `require()` are rejected. | Unverified |
| GUI trees | `CREATE_GUI`, `CREATE_TREE`, `CREATE_UI_*`, `SET_UI_*` | Tree node/depth limits; supported classes and properties are allow-listed; layout repair avoids mixed layout/position modes. | Unverified |
| Editing existing projects | `SET_PROPERTIES`, `SET_ATTRIBUTE`, `DELETE_INSTANCE`, `MOVE_INSTANCE`, `DUPLICATE_INSTANCE`, `INSPECT_*`, `FIND_*` | Paths are sanitized; protected root instances cannot be deleted. | Unverified |
| Effects and environment | `CREATE_HIGHLIGHT`, `CREATE_BEAM`, `CREATE_TRAIL`, `CREATE_PARTICLE_EMITTER`, `CREATE_POST_EFFECT`, `CREATE_ATMOSPHERE`, sound/decal/texture actions | Asset IDs are checked where applicable; arbitrary asset discovery is not implied. | Unverified |
| Gameplay helpers | spawn sets, checkpoints, zones, path nodes, moving platforms, portals, collectibles, shops, quests, teams, round/currency/progression configs | These are structured action contracts, not proof that a complete gameplay system is implemented by a single action. | Unverified |
| Project inspection and diagnostics | performance, script/UI audits, hierarchy, bounds, lighting, sound, terrain, tags, regression and capability reports | Reports require the plugin to return real Studio data. | Unverified |

## Plugin handshake protocol (v1)

The website continues to use `POST /connect`. The plugin reports its metadata separately through `POST /plugin/hello`, so the plugin does not falsely mark the website as connected.

The plugin sends this metadata payload to `/plugin/hello`:

```json
{
  "code": "12345",
  "pluginVersion": "10.4.0",
  "capabilities": ["CREATE_PART", "CREATE_TREE", "CREATE_SCRIPT"]
}
```

The backend stores a sanitized version string and up to 200 unique capability identifiers in the active session. The response includes `protocolVersion: 1`, the reported plugin version, and the number of capabilities received. This handshake does not change the session connection flag.

Important:
- A version stated by the user is useful project context, but it is not the same as a version reported by the running plugin.
- A capability reported by the plugin is a declaration, not proof of successful execution.
- This protocol records metadata only. It does not yet filter the action queue or certify any Studio action.
- The plugin must be updated to send `pluginVersion` and `capabilities`; older clients continue to connect without them.

## Rules for further development

1. Do not add an action name to model prompts unless it is present in the backend allow-list and has a defined validator.
2. Do not describe an action as usable in Studio until the installed plugin executes it successfully.
3. Keep action validation strict: required fields, path checks, enum/property allow-lists, payload-size limits and bounded arrays.
4. Keep scripts server-authoritative for currency, inventory, rewards, purchases and progression. Never treat client-provided values as trusted.
5. Preserve existing project objects unless the user's request explicitly authorizes changing or deleting them.
6. Every new action family needs validator tests and a Studio acceptance test before being called production-ready.
7. Dataset retrieval is context injection (lightweight RAG); it is not Gemini fine-tuning or weight training.

## Next implementation milestones

1. Build a contract test suite for every action family and malformed payloads.
2. Add capability negotiation so the backend can distinguish actions supported by the connected plugin version from merely known server-side actions. Until the plugin reports its version/capabilities, do not assume compatibility.
3. Add integration/QA checks for dependency order, duplicate or contradictory actions, and references to instances that have not been created.
4. Expand specialist coverage using only verified action contracts.
5. Run Studio acceptance scenarios for BUILD, UI, SCRIPTING, GAMEPLAY and FX, then update the evidence level in this matrix.
