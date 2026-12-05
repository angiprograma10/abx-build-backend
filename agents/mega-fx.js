'use strict';
const { getAgentSystemInstructions } = require('./registry');
module.exports = Object.freeze({ id: 'mega-fx', getSystemInstructions: () => getAgentSystemInstructions('mega-fx') });
