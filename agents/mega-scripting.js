'use strict';
const { getAgentSystemInstructions } = require('./registry');
module.exports = Object.freeze({ id: 'mega-scripting', getSystemInstructions: () => getAgentSystemInstructions('mega-scripting') });
