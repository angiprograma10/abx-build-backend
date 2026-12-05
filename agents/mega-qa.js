'use strict';
const { getAgentSystemInstructions } = require('./registry');
module.exports = Object.freeze({ id: 'qa', getSystemInstructions: () => getAgentSystemInstructions('qa') });
