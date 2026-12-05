'use strict';
const { getAgentSystemInstructions } = require('./registry');
module.exports = Object.freeze({ id: 'mega-gameplay', getSystemInstructions: () => getAgentSystemInstructions('mega-gameplay') });
