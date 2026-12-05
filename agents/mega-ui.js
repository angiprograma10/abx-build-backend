'use strict';
const { getAgentSystemInstructions } = require('./registry');
module.exports = Object.freeze({ id: 'mega-ui', getSystemInstructions: () => getAgentSystemInstructions('mega-ui') });
