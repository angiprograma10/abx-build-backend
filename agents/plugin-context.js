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
  const features = Array.isArray(plugin.features)
    ? [...new Set(plugin.features.filter(value => typeof value === 'string').map(value => value.trim().toUpperCase()).filter(Boolean))]
    : [];
  const lines = [
    'METADATOS DE LA SESIÓN DE ROBLOX STUDIO:',
    'Versión reportada del plugin: ' + (version || 'no reportada'),
    'Capacidades reportadas: ' + (capabilities.length ? capabilities.join(', ') : 'ninguna'),
    'Funciones del plugin reportadas: ' + (features.length ? features.join(', ') : 'ninguna')
  ];
  if (toolboxCapabilities.length) {
    lines.push('El plugin declara capacidades relacionadas con Toolbox/assets: ' + toolboxCapabilities.join(', ') + '. Son metadatos reportados, no una prueba de ejecución.');
    lines.push('Usa resultados de assets solo si aparecen en el contexto real de esta conversación/sesión. No inventes IDs ni afirmes que buscaste o insertaste assets sin un resultado registrado.');
  } else {
    lines.push('No se reporta una capacidad operativa de búsqueda/inserción de Toolbox. No asumas acceso directo: utiliza recursos nativos y assets/IDs que el usuario o el contexto proporcionen.');
  }
  if (features.includes('NATIVE_STUD_SURFACES')) lines.push('El plugin aplica superficies STUDS/INLET nativas a piezas compatibles cuando el estilo no se desactiva. Prefiere ese acabado en modelos clásicos, excepto vidrio, Neon y formas donde no corresponda.');
  if (features.includes('STUD_UI_ACCENTS')) lines.push('CREATE_TREE y CREATE_GUI admiten style.studs=true para acentos STUDS discretos en paneles sin layouts incompatibles.');
  if (features.includes('SEMANTIC_COLOR_FALLBACKS')) lines.push('El plugin aplica colores semánticos por nombre/material cuando falta color, pero los especialistas deben definir color explícito en cada objeto visual nuevo.');
  if (features.includes('RGB_COLOR_SUPPORT')) lines.push('El plugin admite colores RGB [r,g,b] 0..255 en los contratos que admiten Color3.');
  if (features.includes('QUEUE_AUTO_CONTINUE') && features.includes('QUEUE_PROGRESS_UI')) lines.push('La cola de acciones avanza automáticamente tras aceptar/rechazar cada acción y muestra el progreso restante. Mantén la confirmación manual antes de aplicar cada acción.');
  if (features.includes('ACTION_RESULT_MEMORY')) lines.push('Los reportes de acciones aplicadas/fallidas/rechazadas se guardan en memoria de sesión con resumen estructural; no dependas de código fuente enviado desde Studio.');
  if (features.includes('BUILD_QUALITY_AUDIT')) lines.push('AUDIT_BUILD_QUALITY está disponible como inspección estructural de solo lectura: úsala antes/después de construcciones grandes cuando aporte valor. Interpreta sus métricas como indicios estáticos; nunca como prueba de Play Test ni como permiso para modificar objetos automáticamente.');
  lines.push('Estas capacidades no amplían por sí mismas la lista de tipos de acción aceptados por el backend; nunca inventes acciones para cubrir una operación ausente.');
  return lines.join('\n');
}

module.exports = { buildPluginCapabilityContext, TOOLBOX_CAPABILITY_NAMES };
