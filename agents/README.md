# MEGA Agent System

This directory contains the backend-owned specialist contracts used by MEGA. These are not separate trained neural networks. They are modular role specifications injected into the configured MEGA inference runtime.

## Agents

- `mega-chat`: conversation and help without unnecessary Studio actions.
- `mega-director`: interprets the request, inspects context, delegates only necessary work and integrates the delivery.
- `mega-build`: physical 3D construction, geometry, composition, color and materials.
- `mega-scripting`: Luau implementation, client/server boundaries, events and debugging.
- `mega-ui`: interface architecture, visual hierarchy, responsive layout, colors and interactions.
- `mega-fx`: VFX, lighting, particles, beams, trails, atmosphere and color.
- `mega-gameplay`: game loops, rules, progression, rewards and player feedback.
- `mega-qa`: requirements traceability, action contract checks, visual consistency, scope and regression review.

## Runtime contract

`index.js` exports a frozen registry and helpers. `mega-ai.js` injects the matching specialist contract into every model call. Existing model IDs, tier routing, action validation and plugin protocol remain unchanged.

Every specialist must:
1. Respect the user's exact scope and existing project context.
2. Produce complete, actionable outputs, not pseudo-code or empty placeholders.
3. Use explicit, coherent color choices for every visual deliverable, unless the user explicitly requests a monochrome or uncolored result.
4. Use only actions supported by the plugin contract.
5. Never claim that Roblox Studio executed or tested an action unless Studio confirms it.
