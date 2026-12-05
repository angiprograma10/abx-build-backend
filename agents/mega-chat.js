'use strict';
const { getAgentSystemInstructions } = require('./registry');
module.exports = Object.freeze({ id: 'mega-chat', getSystemInstructions: () => getAgentSystemInstructions('mega-chat') });
