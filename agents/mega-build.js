'use strict';
const { getAgentSystemInstructions } = require('./registry');
module.exports = Object.freeze({ id: 'mega-build', getSystemInstructions: () => getAgentSystemInstructions('mega-build') });
