'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { AGENTS, GLOBAL_VISUAL_RULE } = require('../agents/registry');

const outputDir = path.join(__dirname, 'huggingface', 'agents');
fs.mkdirSync(outputDir, { recursive: true });

const registry = {
  schemaVersion: 1,
  project: 'MEGA',
  purpose: 'Versioned specialist role registry for the MEGA Roblox Studio assistant.',
  important: 'These files are role specifications and curated knowledge. They are not independent trained neural networks and do not modify Gemini model weights.',
  globalVisualRule: GLOBAL_VISUAL_RULE,
  agents: Object.entries(AGENTS).map(([id, agent]) => ({ id, ...agent }))
};

fs.writeFileSync(path.join(outputDir, 'registry.json'), JSON.stringify(registry, null, 2) + '\n', 'utf8');
for (const agent of registry.agents) {
  fs.writeFileSync(path.join(outputDir, agent.id + '.json'), JSON.stringify({ schemaVersion: 1, globalVisualRule: GLOBAL_VISUAL_RULE, ...agent }, null, 2) + '\n', 'utf8');
}
console.log('Exported ' + registry.agents.length + ' MEGA specialist profiles to ' + outputDir);
