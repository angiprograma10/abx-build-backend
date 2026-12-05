'use strict';

const registry = require('./registry');
const agents = Object.freeze({
  chat: require('./mega-chat'),
  director: require('./mega-director'),
  build: require('./mega-build'),
  scripting: require('./mega-scripting'),
  ui: require('./mega-ui'),
  fx: require('./mega-fx'),
  gameplay: require('./mega-gameplay'),
  qa: require('./mega-qa')
});

module.exports = {
  ...registry,
  agents
};
