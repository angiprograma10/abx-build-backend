'use strict';
const { getAgentSystemInstructions } = require('./registry');
module.exports = Object.freeze({ id: 'mega-director', getSystemInstructions: () => getAgentSystemInstructions('mega-director') });
