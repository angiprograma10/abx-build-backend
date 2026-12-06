'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { AGENTS, GLOBAL_VISUAL_RULE } = require('../agents/registry');
const mega = require('../mega-ai');

const outputDir = path.join(__dirname, 'huggingface', 'agents');
fs.mkdirSync(outputDir, { recursive: true });

const registry = {
  schemaVersion: 2,
  project: 'MEGA',
  purpose: 'Versioned specialist registry and task standards for the MEGA Roblox AI engine.',
  important: 'These are role specifications, policies and curated context. Neural weights live in the base model and the MEGA-trained adapter; role files alone are not trained neural networks.',
  globalVisualRule: GLOBAL_VISUAL_RULE,
  sharedPrompt: {
    developerPersona: mega.MEGA_DEVELOPER_PERSONA,
    intentAndVisualRules: mega.MEGA_INTENT_AND_VISUAL_RULES,
    pluginActionGuide: mega.MEGA_PLUGIN_ACTION_GUIDE,
    changeModeRules: mega.MEGA_CHANGE_MODE_RULES
  },
  agents: Object.entries(AGENTS).map(([id, agent]) => ({
    id,
    ...agent,
    roleInstructions: id === 'qa'
      ? mega.QA_INSTRUCTIONS
      : (mega.MEGA_ROLES[id] ? mega.MEGA_ROLES[id].instructions : [])
  }))
};

fs.writeFileSync(path.join(outputDir, 'registry.json'), JSON.stringify(registry, null, 2) + '\n', 'utf8');
for (const agent of registry.agents) {
  fs.writeFileSync(path.join(outputDir, agent.id + '.json'), JSON.stringify({ schemaVersion: 2, globalVisualRule: GLOBAL_VISUAL_RULE, ...agent }, null, 2) + '\n', 'utf8');
}
console.log('Exported ' + registry.agents.length + ' MEGA specialist profiles to ' + outputDir);
