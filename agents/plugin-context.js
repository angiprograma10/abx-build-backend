'use strict';

const TOOLBOX_CAPABILITY_NAMES = new Set([
  'TOOLBOX',
  'TOOLBOX_SEARCH',
  'TOOLBOX_INSERT',
  'ASSET_SEARCH',
  'ASSET_INSERT'
]);

function buildPluginCapabilityContext(plugin = {}) {
  const version = typeof plugin.version === 'string' ? plugin.version.trim() : '';
  const capabilities = Array.isArray(plugin.capabilities)
    ? [...new Set(plugin.capabilities.filter(value => typeof value === 'string').map(value => value.trim().toUpperCase()).filter(Boolean))]
    : [];
  const toolboxCapabilities = capabilities.filter(value => TOOLBOX_CAPABILITY_NAMES.has(value));
  const lines = [
    'METADATOS DE LA SESIÓN DE ROBLOX STUDIO:',
    'Versión reportada del plugin: ' + (version || 'no reportada'),
    'Capacidades reportadas: ' + (capabilities.length ? capabilities.join(', ') : 'ninguna')
  ];
  if (toolboxCapabilities.length) {
    lines.push('El plugin declara capacidades relacionadas con Toolbox/assets: ' + toolboxCapabilities.join(', ') + '. Son metadatos reportados, no una prueba de ejecución.');
    lines.push('Usa resultados de assets solo si aparecen en el contexto real de esta conversación/sesión. No inventes IDs ni afirmes que buscaste o insertaste assets sin un resultado registrado.');
  } else {
    lines.push('No se reporta una capacidad operativa de búsqueda/inserción de Toolbox. No asumas acceso directo: utiliza recursos nativos y assets/IDs que el usuario o el contexto proporcionen.');
  }
  lines.push('Estas capacidades no amplían por sí mismas la lista de tipos de acción aceptados por el backend; nunca inventes acciones para cubrir una operación ausente.');
  return lines.join('\n');
}

module.exports = { buildPluginCapabilityContext, TOOLBOX_CAPABILITY_NAMES };
