# MEGA hybrid runtime architecture

## Current implementation status

MEGA is transitioning from a Gemini-backed prototype to a hybrid product. The `mega-core.js` module is the first local execution layer. It is a deterministic rule/recipe engine, **not a trained language model**, and must never be presented as one.

### Bounded offline fallback

The backend attempts a local recipe when a MEGA model request cannot reach its inference service, or when the MEGA inference engine is not configured. The first supported intent is deliberately narrow:

- The user requests a specific number of Coins for each normal character jump.
- MEGA CORE generates a server-side `CREATE_SCRIPT` recipe using the normal Humanoid jumping state.
- The recipe does not create a trampoline or alter jump physics.
- The backend validates the action through the same `validateAction` gate used for model-generated actions.
- Unsupported requests still return the normal unavailable response. The fallback must not invent a partial build or claim general offline intelligence.

The response identifies `providerUsed: mega-core-offline` and `degraded: true`, allowing the website to distinguish local fallback from model inference.

## Reliability boundaries

- Session state, action queues, rate limits and quota ledger are currently in process memory. A Render restart clears them; multiple instances do not share them.
- Compact Studio feedback signals (applied/failed/rejected counts by action type) are persisted per MEGA profile in PostgreSQL and reused as quality context. They are not model-weight training and contain no script source or full action payload.
- The website and Studio plugin still need network connectivity to communicate with the Render backend.
- Offline CORE only handles deterministic recipes that have been explicitly implemented and tested. It cannot replace a general-purpose model.
- A successful backend response means an action passed backend validation and was returned for the plugin. It does not prove Roblox Studio applied it successfully.

## Next engineering milestones

1. Persist sessions, action queues, plugin reports and quotas in a shared store with TTL and atomic queue operations.
2. Add request IDs, idempotency keys, bounded retry/backoff and explicit session recovery.
3. Expand offline recipes only where deterministic behavior can be specified and tested.
4. Add capability negotiation based on the running plugin's reported version and capabilities; never infer execution support from an action allow-list alone.
5. Train and evaluate small specialist models using curated Roblox/Luau examples; measure action validity, requirement coverage, Studio acceptance and regression rate before promoting a model.
6. Add integration tests for the plugin/backend protocol and a Studio acceptance suite for each action family.

## Production-readiness rule

Do not call MEGA production-ready based only on Node syntax checks, unit tests, dataset size, model names or line count. Require passing backend tests, persistence/recovery tests, plugin compatibility tests and real Studio acceptance evidence.
