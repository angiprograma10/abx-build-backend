'use strict';

const readline = require('node:readline');
const { spawn } = require('node:child_process');
const path = require('node:path');

const BACKEND_URL = (process.env.MEGA_BACKEND_URL || 'https://abx-build-backend.onrender.com').replace(/\/+$/, '');
const pairArg = process.argv.find((value, index) => process.argv[index - 1] === '--pair');
const pairingCode = pairArg || process.env.MEGA_PAIRING_CODE || '';
const ALLOWED_TOOLS = new Set([
  'list_roblox_studios', 'get_studio_state', 'script_read', 'script_search',
  'script_grep', 'get_console_output', 'screen_capture'
]);
if (!pairingCode) {
  console.error('Falta el código temporal. Abre MEGA → Ajustes → Conectar Roblox Studio.');
  process.exit(2);
}

let child;
let nextId = 1;
let stdoutReader;
const pending = new Map();
let stopping = false;
function log(message) { console.log('[MEGA Bridge] ' + message); }

function sendRpc(method, params = {}, timeoutMs = 20000) {
  if (!child || !child.stdin.writable) return Promise.reject(new Error('El proceso MCP no está disponible.'));
  const id = nextId++;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error('Tiempo de espera agotado en MCP: ' + method));
    }, timeoutMs);
    pending.set(id, { resolve, reject, timer });
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
  });
}
function notify(method, params = {}) {
  if (child && child.stdin.writable) child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method, params }) + '\n');
}
function startMcpProcess() {
  if (process.platform === 'win32') {
    const localAppData = process.env.LOCALAPPDATA;
    if (!localAppData) throw new Error('No se encontró LOCALAPPDATA de Windows.');
    const batchPath = path.join(localAppData, 'Roblox', 'mcp.bat');
    child = spawn('cmd.exe', ['/d', '/s', '/c', '"' + batchPath + '"'], {
      windowsHide: true, stdio: ['pipe', 'pipe', 'pipe']
    });
  } else if (process.platform === 'darwin') {
    child = spawn('/Applications/RobloxStudio.app/Contents/MacOS/StudioMCP', [], {
      stdio: ['pipe', 'pipe', 'pipe']
    });
  } else {
    throw new Error('Esta primera versión admite Windows y macOS.');
  }
  child.stderr.on('data', data => {
    const message = String(data).trim();
    if (message) log('MCP: ' + message.slice(0, 300));
  });
  child.on('exit', code => {
    for (const entry of pending.values()) {
      clearTimeout(entry.timer);
      entry.reject(new Error('El proceso MCP terminó.'));
    }
    pending.clear();
    if (!stopping) log('El proceso MCP terminó (código ' + code + ').');
  });
  stdoutReader = readline.createInterface({ input: child.stdout });
  stdoutReader.on('line', line => {
    let message;
    try { message = JSON.parse(line); } catch { return; }
    if (message.id === undefined || message.id === null) return;
    const entry = pending.get(message.id);
    if (!entry) return;
    pending.delete(message.id);
    clearTimeout(entry.timer);
    if (message.error) entry.reject(new Error(message.error.message || 'Error MCP.'));
    else entry.resolve(message.result || {});
  });
}
async function initializeMcp() {
  startMcpProcess();
  const initialized = await sendRpc('initialize', {
    protocolVersion: '2024-11-05',
    capabilities: {},
    clientInfo: { name: 'mega-local-bridge', version: '0.1.0' }
  });
  if (!initialized.protocolVersion) throw new Error('El servidor MCP no respondió a initialize.');
  notify('notifications/initialized');
  const listed = await sendRpc('tools/list', {});
  const tools = Array.isArray(listed.tools) ? listed.tools : [];
  const allowed = tools.map(tool => tool.name).filter(name => ALLOWED_TOOLS.has(name));
  if (!allowed.includes('list_roblox_studios')) {
    throw new Error('Roblox Studio no publicó list_roblox_studios.');
  }
  log('MCP iniciado. Herramientas de solo lectura: ' + allowed.join(', '));
  return allowed;
}
async function requestJson(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: { 'content-type': 'application/json', ...(options.headers || {}) },
    signal: AbortSignal.timeout(15000)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || ('HTTP ' + response.status));
  return data;
}
async function main() {
  const claim = await requestJson(BACKEND_URL + '/bridge/pair/claim', {
    method: 'POST', body: JSON.stringify({ pairingCode })
  });
  const token = claim.bridgeToken;
  if (!token) throw new Error('El backend no devolvió credenciales del puente.');
  const tools = await initializeMcp();
  const auth = { authorization: 'Bearer ' + token };
  await requestJson(BACKEND_URL + '/bridge/heartbeat', {
    method: 'POST', headers: auth, body: JSON.stringify({ tools })
  });
  log('Conectado a MEGA. Esta versión solo permite consultas de lectura.');
  let lastHeartbeat = Date.now();
  while (!stopping) {
    try {
      if (Date.now() - lastHeartbeat >= 15000) {
        await requestJson(BACKEND_URL + '/bridge/heartbeat', {
          method: 'POST', headers: auth, body: JSON.stringify({ tools })
        });
        lastHeartbeat = Date.now();
      }
      const poll = await requestJson(BACKEND_URL + '/bridge/next', { headers: auth });
      if (!poll.command) {
        await new Promise(resolve => setTimeout(resolve, 1200));
        continue;
      }
      const { id, tool, args } = poll.command;
      let result;
      try {
        if (!ALLOWED_TOOLS.has(tool)) throw new Error('Herramienta no permitida por el puente.');
        result = await sendRpc('tools/call', { name: tool, arguments: args || {} }, 45000);
      } catch (error) {
        result = { isError: true, content: [{ type: 'text', text: String(error.message || error).slice(0, 1200) }] };
      }
      await requestJson(BACKEND_URL + '/bridge/result', {
        method: 'POST', headers: auth, body: JSON.stringify({ commandId: id, result })
      });
    } catch (error) {
      log('Conexión temporalmente interrumpida: ' + String(error.message || error).slice(0, 180));
      await new Promise(resolve => setTimeout(resolve, 2500));
    }
  }
}
function shutdown() {
  if (stopping) return;
  stopping = true;
  if (child) child.kill();
  if (stdoutReader) stdoutReader.close();
  log('Puente detenido.');
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
main().catch(error => {
  console.error('[MEGA Bridge] ' + String(error.message || error));
  shutdown();
  process.exitCode = 1;
});
