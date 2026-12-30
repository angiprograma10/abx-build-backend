'use strict';

const readline = require('node:readline');
const { spawn } = require('node:child_process');
const { access } = require('node:fs/promises');
const path = require('node:path');

const BACKEND_URL = (process.env.MEGA_BACKEND_URL || 'https://abx-build-backend.onrender.com').replace(/\/+$/, '');
const NODE_MAJOR = Number(process.versions.node.split('.')[0]);
if (!Number.isInteger(NODE_MAJOR) || NODE_MAJOR < 24) {
  console.error('[MEGA Bridge] Necesita Node.js 24 LTS o 26 LTS. Actualiza Node.js y vuelve a intentarlo.');
  process.exit(2);
}
const pairArgIndex = process.argv.indexOf('--pair');
const pairingCode = pairArgIndex >= 0 ? (process.argv[pairArgIndex + 1] || '') : (process.env.MEGA_PAIRING_CODE || '');
const ALLOWED_TOOLS = new Set([
  'list_roblox_studios', 'get_studio_state', 'script_read', 'script_search',
  'script_grep', 'get_console_output', 'screen_capture'
]);

if (!pairingCode || !/^[A-Za-z0-9_-]{10}$/.test(pairingCode)) {
  console.error('Falta un código temporal válido. Abre MEGA → Studio MCP → Generar código.');
  process.exit(2);
}

let child = null;
let stdoutReader = null;
let nextId = 1;
let bridgeToken = '';
let mcpEra = 'legacy';
let mcpProtocolVersion = '2025-11-25';
const MCP_CLIENT_INFO = { name: 'mega-local-bridge', version: '0.3.0' };
let heartbeatTimer = null;
let stopping = false;
let intentionalStop = false;
const pending = new Map();

function log(message) {
  console.log('[MEGA Bridge] ' + message);
}
function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}
function shutdown(reason = '') {
  if (stopping) return;
  stopping = true;
  if (reason) log(reason);
  if (stdoutReader) stdoutReader.close();
  if (child && child.exitCode === null && !child.killed) {
    intentionalStop = true;
    const forceStop = setTimeout(() => {
      if (child && child.exitCode === null && !child.killed) child.kill();
    }, 3000);
    if (typeof forceStop.unref === 'function') forceStop.unref();
    child.once('exit', () => clearTimeout(forceStop));
    if (child.stdin && child.stdin.writable) child.stdin.end();
    else child.kill();
  }
  for (const entry of pending.values()) {
    clearTimeout(entry.timer);
    entry.reject(new Error('El puente se está cerrando.'));
  }
  pending.clear();
}
function sendRpc(method, params = {}, timeoutMs = 20000) {
  if (stopping || !child || !child.stdin || !child.stdin.writable) {
    return Promise.reject(new Error('El proceso MCP no está disponible.'));
  }
  const id = nextId++;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error('Tiempo de espera agotado en MCP: ' + method));
    }, timeoutMs);
    pending.set(id, { resolve, reject, timer });
    const message = JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n';
    child.stdin.write(message, error => {
      if (!error) return;
      const entry = pending.get(id);
      if (!entry) return;
      pending.delete(id);
      clearTimeout(entry.timer);
      reject(error);
    });
  });
}
function notify(method, params = {}) {
  if (!stopping && child && child.stdin && child.stdin.writable) {
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method, params }) + '\n');
  }
}
function startMcpProcess() {
  if (process.platform === 'win32') {
    const localAppData = process.env.LOCALAPPDATA;
    if (!localAppData) throw new Error('Windows no proporcionó la carpeta LOCALAPPDATA.');
    const batchPath = path.join(localAppData, 'Roblox', 'mcp.bat');
    return access(batchPath).then(() => {
      child = spawn('cmd.exe', ['/d', '/c', 'call "' + batchPath + '"'], {
        windowsHide: true,
        stdio: ['pipe', 'pipe', 'pipe']
      });
    }).catch(error => {
      if (error && error.code === 'ENOENT') {
        throw new Error('No se encontró Roblox\\\\mcp.bat. Actualiza Roblox Studio y vuelve a intentarlo.');
      }
      throw error;
    });
  }
  if (process.platform === 'darwin') {
    const binaryPath = '/Applications/RobloxStudio.app/Contents/MacOS/StudioMCP';
    return access(binaryPath).then(() => {
      child = spawn(binaryPath, [], { stdio: ['pipe', 'pipe', 'pipe'] });
    }).catch(() => {
      throw new Error('No se encontró StudioMCP en la ruta estándar de macOS.');
    });
  }
  throw new Error('Esta versión del puente admite Windows y macOS; Linux aún no está implementado.');
}
function attachMcpProcessHandlers() {
  child.stderr.on('data', data => {
    const message = String(data).trim();
    if (message) log('MCP: ' + message.slice(0, 300));
  });
  child.on('error', error => {
    shutdown('No se pudo iniciar el proceso MCP: ' + String(error.message || error).slice(0, 180));
  });
  child.on('exit', code => {
    if (!intentionalStop) shutdown('El proceso MCP terminó (código ' + code + ').');
  });
  stdoutReader = readline.createInterface({ input: child.stdout, crlfDelay: Infinity });
  stdoutReader.on('line', line => {
    if (!line.trim()) return;
    let message;
    try { message = JSON.parse(line); } catch {
      log('Se recibió una línea no JSON desde MCP; se ignoró.');
      return;
    }
    if (message.id === undefined || message.id === null) return;
    const entry = pending.get(message.id);
    if (!entry) return;
    pending.delete(message.id);
    clearTimeout(entry.timer);
    if (message.error) {
      const error = new Error(message.error.message || 'Error del servidor MCP.');
      error.rpcCode = message.error.code;
      error.rpcData = message.error.data;
      entry.reject(error);
    } else {
      entry.resolve(message.result || {});
    }
  });
}
function modernMeta() {
  return {
    'io.modelcontextprotocol/protocolVersion': mcpProtocolVersion,
    'io.modelcontextprotocol/clientInfo': MCP_CLIENT_INFO,
    'io.modelcontextprotocol/clientCapabilities': {}
  };
}
async function initializeMcp() {
  await startMcpProcess();
  if (!child) throw new Error('No se pudo iniciar Roblox Studio MCP.');
  attachMcpProcessHandlers();

  let modernSupported = null;
  try {
    const discovery = await sendRpc('server/discover', {
      _meta: {
        'io.modelcontextprotocol/protocolVersion': '2026-07-28',
        'io.modelcontextprotocol/clientInfo': MCP_CLIENT_INFO,
        'io.modelcontextprotocol/clientCapabilities': {}
      }
    }, 3500);
    if (Array.isArray(discovery.supportedVersions) && discovery.supportedVersions.length) {
      modernSupported = discovery.supportedVersions;
    } else {
      throw new Error('Respuesta server/discover incompleta.');
    }
  } catch (error) {
    if (error.rpcCode === -32022 && Array.isArray(error.rpcData?.supported) && error.rpcData.supported.length) {
      modernSupported = error.rpcData.supported;
    } else {
      // La especificación MCP indica que un error no reconocido o timeout al
      // sondear server/discover identifica un servidor legacy en stdio.
      mcpEra = 'legacy';
    }
  }

  let listed;
  if (modernSupported) {
    const selected = modernSupported.find(version => version === '2026-07-28') || modernSupported[0];
    if (typeof selected !== 'string' || !/^\\d{4}-\\d{2}-\\d{2}$/.test(selected)) {
      throw new Error('Roblox Studio anunció una versión MCP moderna no reconocida.');
    }
    mcpEra = 'modern';
    mcpProtocolVersion = selected;
    listed = await sendRpc('tools/list', { _meta: modernMeta() });
    log('Protocolo MCP moderno detectado (' + selected + ').');
  } else {
    const initialized = await sendRpc('initialize', {
      protocolVersion: '2025-11-25',
      capabilities: {},
      clientInfo: MCP_CLIENT_INFO
    });
    if (!initialized.protocolVersion) throw new Error('El servidor MCP no confirmó el protocolo legacy.');
    mcpEra = 'legacy';
    mcpProtocolVersion = initialized.protocolVersion;
    notify('notifications/initialized');
    listed = await sendRpc('tools/list', {});
    log('Protocolo MCP legacy detectado (' + mcpProtocolVersion + ').');
  }

  const available = Array.isArray(listed.tools)
    ? listed.tools.map(item => item?.name).filter(name => typeof name === 'string')
    : [];
  const allowed = [...new Set(available.filter(name => ALLOWED_TOOLS.has(name)))];
  if (!allowed.includes('list_roblox_studios')) {
    throw new Error('Roblox Studio no publicó list_roblox_studios. Comprueba que Studio MCP esté habilitado y actualizado.');
  }
  log('MCP iniciado. Herramientas de solo lectura disponibles: ' + allowed.join(', '));
  return allowed;
}
function mcpCallParams(tool, args) {
  const params = { name: tool, arguments: args || {} };
  if (mcpEra === 'modern') params._meta = modernMeta();
  return params;
}
async function requestJson(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: { 'content-type': 'application/json', ...(options.headers || {}) },
    signal: AbortSignal.timeout(15000)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error || ('El backend respondió HTTP ' + response.status + '.'));
    error.status = response.status;
    throw error;
  }
  return data;
}
async function disconnectBackend() {
  if (!bridgeToken) return;
  try {
    await requestJson(BACKEND_URL + '/bridge/disconnect', {
      method: 'POST',
      headers: { authorization: 'Bearer ' + bridgeToken },
      body: '{}'
    });
  } catch (_) {
    // La sesión también expira por heartbeat si no se puede avisar al backend.
  }
  bridgeToken = '';
}
async function main() {
  try {
    log('Iniciando el canal local de Roblox Studio MCP…');
    const tools = await initializeMcp();
    if (stopping) return;

    const claim = await requestJson(BACKEND_URL + '/bridge/pair/claim', {
      method: 'POST',
      body: JSON.stringify({ pairingCode })
    });
    bridgeToken = claim.bridgeToken || '';
    if (!bridgeToken) throw new Error('El backend no entregó la credencial del puente.');

    const auth = { authorization: 'Bearer ' + bridgeToken };
    const heartbeat = await requestJson(BACKEND_URL + '/bridge/heartbeat', {
      method: 'POST',
      headers: auth,
      body: JSON.stringify({ tools })
    });
    if (!heartbeat.connected) throw new Error('Roblox Studio no confirmó la conexión.');

    log('Conectado a MEGA. Este paquete solo permite herramientas de lectura. Mantén esta terminal abierta.');
    let heartbeatBusy = false;
    heartbeatTimer = setInterval(async () => {
      if (stopping || heartbeatBusy) return;
      heartbeatBusy = true;
      try {
        await requestJson(BACKEND_URL + '/bridge/heartbeat', {
          method: 'POST',
          headers: auth,
          body: JSON.stringify({ tools })
        });
      } catch (error) {
        if (error.status === 401 || error.status === 403) {
          shutdown(String(error.message || error) + ' Se necesita volver a vincular el puente.');
        } else {
          log('No se pudo renovar el heartbeat: ' + String(error.message || error).slice(0, 140));
        }
      } finally {
        heartbeatBusy = false;
      }
    }, 15000);

    while (!stopping) {
      try {
        const poll = await requestJson(BACKEND_URL + '/bridge/next', { headers: auth });
        if (!poll.command) {
          await delay(1000);
          continue;
        }
        const command = poll.command;
        let result;
        try {
          if (!ALLOWED_TOOLS.has(command.tool) || !tools.includes(command.tool)) {
            throw new Error('Herramienta no permitida o no publicada por esta versión de Studio.');
          }
          result = await sendRpc('tools/call', mcpCallParams(command.tool, command.args), 45000);
        } catch (error) {
          result = {
            isError: true,
            content: [{ type: 'text', text: String(error.message || error).slice(0, 1200) }]
          };
        }
        await requestJson(BACKEND_URL + '/bridge/result', {
          method: 'POST',
          headers: auth,
          body: JSON.stringify({ commandId: command.id, result })
        });
      } catch (error) {
        if (error.status === 401 || error.status === 403) {
          shutdown(String(error.message || error) + ' Se necesita volver a vincular el puente.');
          break;
        }
        log('Conexión temporalmente interrumpida: ' + String(error.message || error).slice(0, 180));
        await delay(2500);
      }
    }
  } finally {
    if (heartbeatTimer) clearInterval(heartbeatTimer);
    await disconnectBackend();
    if (!stopping) shutdown();
    log('Puente detenido.');
  }
}

process.once('SIGINT', () => shutdown('Cierre solicitado desde la terminal.'));
process.once('SIGTERM', () => shutdown('El sistema solicitó cerrar el puente.'));
main().catch(error => {
  console.error('[MEGA Bridge] ' + String(error.message || error));
  shutdown();
  process.exitCode = 1;
});
