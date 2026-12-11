'use strict';

const crypto = require('crypto');

const DEFAULT_SPACE_URL = 'https://black-forest-labs-flux-1-schnell.hf.space';
const SPACE_MODEL_ID = 'black-forest-labs/FLUX.1-schnell';
const MAX_IMAGE_BYTES = 1_800_000; // Keeps one selected reference under the backend's 3 MB JSON limit.
const MAX_PROMPT_LENGTH = 7000;

function getHuggingFaceToken() {
  return String(process.env.HF_TOKEN || process.env.HUGGINGFACEHUB_API_TOKEN || '').trim();
}

function getSpaceUrl() {
  const configured = String(process.env.MEGA_FREE_IMAGE_SPACE_URL || DEFAULT_SPACE_URL).trim();
  const parsed = new URL(configured);
  if (parsed.protocol !== 'https:' || !parsed.hostname.endsWith('.hf.space')) {
    throw new Error('MEGA_FREE_IMAGE_SPACE_URL debe apuntar a un Space HTTPS de Hugging Face.');
  }
  return parsed.origin;
}

function getFreeImageStatus() {
  let spaceUrl = DEFAULT_SPACE_URL;
  try { spaceUrl = getSpaceUrl(); } catch {}
  return {
    enabled: true,
    configured: Boolean(getHuggingFaceToken()),
    provider: 'huggingface-zerogpu',
    model: SPACE_MODEL_ID,
    spaceUrl,
    billingMode: 'free-daily-quota',
    dailyGpuQuotaMinutes: 5,
    paidFallback: false
  };
}

function makeHeaders(token, json = false) {
  const headers = { Authorization: 'Bearer ' + token };
  if (json) headers['Content-Type'] = 'application/json';
  return headers;
}

async function fetchJson(url, options, phase) {
  const response = await fetch(url, options);
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error('Hugging Face FLUX no pudo completar la solicitud (HTTP ' + response.status + ').');
    error.code = response.status === 401 || response.status === 403
      ? 'MEGA_HF_FLUX_AUTH'
      : response.status === 429 || response.status === 402
        ? 'MEGA_HF_FLUX_QUOTA'
        : 'MEGA_HF_FLUX_PROVIDER';
    error.httpStatus = response.status;
    error.phase = phase;
    throw error;
  }
  return payload;
}

function parseEventData(block) {
  const dataLine = block.split(/\r?\n/).find(line => line.startsWith('data:'));
  if (!dataLine) return null;
  const raw = dataLine.slice(5).trim();
  if (!raw || raw === '[DONE]') return null;
  try { return JSON.parse(raw); } catch { return null; }
}

async function waitForCompletion(spaceUrl, token, eventId, signal) {
  const safeEventId = String(eventId || '').trim();
  if (!/^[a-zA-Z0-9_-]{1,200}$/.test(safeEventId)) {
    const error = new Error('Hugging Face devolvió un identificador de generación inválido.');
    error.code = 'MEGA_HF_FLUX_SCHEMA';
    error.phase = 'call-submit';
    throw error;
  }

  const response = await fetch(
    spaceUrl + '/gradio_api/call/infer/' + encodeURIComponent(safeEventId),
    { method: 'GET', headers: makeHeaders(token), signal }
  );
  if (!response.ok || !response.body) {
    const error = new Error('No se pudo leer el resultado de FLUX (HTTP ' + response.status + ').');
    error.code = response.status === 429 || response.status === 402
      ? 'MEGA_HF_FLUX_QUOTA'
      : 'MEGA_HF_FLUX_QUEUE';
    error.httpStatus = response.status;
    error.phase = 'call-result';
    throw error;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let pending = '';
  try {
    while (true) {
      if (signal && signal.aborted) {
        const error = new Error('La generación de imagen fue cancelada.');
        error.name = 'AbortError';
        throw error;
      }
      const { value, done } = await reader.read();
      if (done) break;
      pending += decoder.decode(value, { stream: true });
      let separator;
      while ((separator = pending.indexOf('\n\n')) >= 0) {
        const block = pending.slice(0, separator);
        pending = pending.slice(separator + 2);
        const eventType = block.split(/\r?\n/).find(line => line.startsWith('event:'))?.slice(6).trim();
        const payload = parseEventData(block);
        if (eventType === 'error') {
          const error = new Error('El Space gratuito de FLUX devolvió un error al generar la imagen.');
          error.code = 'MEGA_HF_FLUX_GENERATION';
          error.phase = 'call-result';
          throw error;
        }
        if (eventType === 'complete' && payload !== null) {
          const output = Array.isArray(payload)
            ? payload
            : payload?.data || payload?.output?.data || payload?.output || null;
          if (Array.isArray(output) && output.length) return output;
          const error = new Error('FLUX terminó la llamada, pero devolvió una respuesta sin imagen.');
          error.code = 'MEGA_HF_FLUX_EMPTY_RESULT';
          error.phase = 'call-result';
          throw error;
        }
      }
    }
  } finally {
    try { reader.releaseLock(); } catch {}
  }

  const error = new Error('Hugging Face cerró el flujo sin un evento complete con imagen.');
  error.code = 'MEGA_HF_FLUX_EMPTY_RESULT';
  error.phase = 'call-result';
  throw error;
}

function findImageReference(value) {
  if (!value) return null;
  if (typeof value === 'string') {
    if (/^data:image\/(png|jpeg|webp);base64,/i.test(value)) {
      const match = value.match(/^data:(image\/(?:png|jpeg|webp));base64,(.+)$/i);
      return match ? { dataBase64: match[2], mimeType: match[1].toLowerCase() } : null;
    }
    if (/^https:\/\//i.test(value)) return { url: value };
    if (value.startsWith('/')) return { path: value };
    return null;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findImageReference(item);
      if (found) return found;
    }
    return null;
  }
  if (typeof value === 'object') {
    if (typeof value.data === 'string' && value.mime_type) {
      return { dataBase64: value.data, mimeType: String(value.mime_type).toLowerCase() };
    }
    if (typeof value.url === 'string') return { url: value.url };
    if (typeof value.path === 'string') return { path: value.path };
    if (typeof value.name === 'string' && value.name.startsWith('/')) return { path: value.name };
    for (const key of ['image', 'images', 'value', 'data']) {
      if (value[key] !== undefined) {
        const found = findImageReference(value[key]);
        if (found) return found;
      }
    }
  }
  return null;
}

async function retrieveImage(reference, spaceUrl, token, signal) {
  if (reference.dataBase64) {
    const buffer = Buffer.from(reference.dataBase64, 'base64');
    return { buffer, mimeType: reference.mimeType || 'image/png' };
  }
  let imageUrl = reference.url;
  if (!imageUrl && reference.path) {
    imageUrl = spaceUrl + '/gradio_api/file=' + encodeURIComponent(reference.path);
  }
  if (!imageUrl) throw new Error('FLUX no devolvió una referencia de imagen.');
  const parsed = new URL(imageUrl, spaceUrl);
  if (parsed.protocol !== 'https:' || parsed.hostname !== new URL(spaceUrl).hostname) {
    throw new Error('El Space de FLUX devolvió una URL de archivo no permitida.');
  }
  const response = await fetch(parsed.toString(), {
    method: 'GET',
    headers: makeHeaders(token),
    signal
  });
  if (!response.ok) {
    const error = new Error('No se pudo descargar la imagen de FLUX (HTTP ' + response.status + ').');
    error.code = response.status === 429 || response.status === 402
      ? 'MEGA_HF_FLUX_QUOTA'
      : 'MEGA_HF_FLUX_DOWNLOAD';
    error.httpStatus = response.status;
    throw error;
  }
  const buffer = Buffer.from(await response.arrayBuffer());
  if (!buffer.length || buffer.length > MAX_IMAGE_BYTES) {
    const error = new Error('La imagen generada supera el límite permitido o está vacía.');
    error.code = 'MEGA_HF_FLUX_IMAGE_SIZE';
    throw error;
  }
  const contentType = String(response.headers.get('content-type') || '').split(';')[0].toLowerCase();
  const mimeType = ['image/png', 'image/jpeg', 'image/webp'].includes(contentType)
    ? contentType
    : 'image/png';
  return { buffer, mimeType };
}

async function generateFreeImage({ prompt, signal, seed } = {}) {
  const token = getHuggingFaceToken();
  if (!token) {
    const error = new Error('Falta HF_TOKEN en Render para acceder a la cuota gratuita personal de Hugging Face ZeroGPU.');
    error.code = 'MEGA_HF_FLUX_AUTH_REQUIRED';
    error.httpStatus = 503;
    throw error;
  }

  let spaceUrl;
  try { spaceUrl = getSpaceUrl(); }
  catch (cause) {
    const error = new Error('La URL configurada para el Space gratuito de FLUX no es válida.');
    error.code = 'MEGA_HF_FLUX_SPACE_CONFIG';
    error.cause = cause;
    throw error;
  }

  const safeSeed = Number.isInteger(seed) ? Math.max(0, Math.min(2147483647, seed)) : Math.floor(Math.random() * 2147483647);
  const submitted = await fetchJson(
    spaceUrl + '/gradio_api/call/infer',
    {
      method: 'POST',
      headers: makeHeaders(token, true),
      signal,
      body: JSON.stringify({
        data: [String(prompt || '').slice(0, MAX_PROMPT_LENGTH), safeSeed, true, 1024, 1024, 4]
      })
    },
    'call-submit'
  );
  if (!submitted || typeof submitted.event_id !== 'string' || !submitted.event_id.trim()) {
    const error = new Error('FLUX no devolvió un event_id al aceptar la solicitud.');
    error.code = 'MEGA_HF_FLUX_SCHEMA';
    error.phase = 'call-submit';
    throw error;
  }

  const outputs = await waitForCompletion(spaceUrl, token, submitted.event_id, signal);
  const imageReference = findImageReference(outputs);
  if (!imageReference) {
    const error = new Error('El modelo FLUX no devolvió una imagen reconocible.');
    error.code = 'MEGA_HF_FLUX_INVALID_OUTPUT';
    throw error;
  }
  const image = await retrieveImage(imageReference, spaceUrl, token, signal);
  return {
    imageBase64: image.buffer.toString('base64'),
    mimeType: image.mimeType,
    model: SPACE_MODEL_ID,
    provider: 'huggingface-zerogpu'
  };
}

module.exports = {
  DEFAULT_SPACE_URL,
  SPACE_MODEL_ID,
  getFreeImageStatus,
  generateFreeImage
};
