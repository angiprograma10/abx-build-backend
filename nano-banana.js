'use strict';

const DEFAULT_IMAGE_MODEL = 'gemini-3.1-flash-lite-image';
const MAX_IMAGE_BASE64 = 1_400_000;

function isNanoBananaEnabled() {
  return String(process.env.MEGA_NANO_BANANA_ENABLED || '').trim().toLowerCase() === 'true';
}

function getNanoBananaStatus() {
  return {
    enabled: isNanoBananaEnabled(),
    configured: Boolean(process.env.GEMINI_API_KEY),
    model: String(process.env.MEGA_NANO_BANANA_MODEL || DEFAULT_IMAGE_MODEL).trim(),
    provider: 'google-nano-banana'
  };
}

async function generateNanoBananaImage({ apiKey, prompt, signal }) {
  if (!isNanoBananaEnabled()) {
    const error = new Error('Nano Banana está desactivado.');
    error.code = 'MEGA_NANO_BANANA_DISABLED';
    error.httpStatus = 503;
    throw error;
  }
  if (!apiKey) {
    const error = new Error('Falta configurar la clave de Gemini para generar imágenes.');
    error.code = 'MEGA_NANO_BANANA_NOT_CONFIGURED';
    error.httpStatus = 503;
    throw error;
  }
  const model = String(process.env.MEGA_NANO_BANANA_MODEL || DEFAULT_IMAGE_MODEL).trim();
  if (!/^[a-zA-Z0-9.-]{4,100}$/.test(model)) {
    const error = new Error('El identificador del modelo Nano Banana no es válido.');
    error.code = 'MEGA_NANO_BANANA_MODEL_INVALID';
    error.httpStatus = 503;
    throw error;
  }
  const response = await fetch(
    'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent',
    {
      method: 'POST',
      signal,
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey
      },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: String(prompt || '').slice(0, 7000) }] }],
        generationConfig: {
          responseModalities: ['TEXT', 'IMAGE'],
          imageConfig: { aspectRatio: '16:9', imageSize: '1K' }
        }
      })
    }
  );
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error('Nano Banana no pudo generar la imagen (HTTP ' + response.status + ').');
    error.code = 'MEGA_NANO_BANANA_PROVIDER_ERROR';
    error.httpStatus = 503;
    error.providerStatus = response.status;
    throw error;
  }
  const parts = payload?.candidates?.[0]?.content?.parts || [];
  const imagePart = parts.find(part => part?.inlineData?.data || part?.inline_data?.data);
  const inline = imagePart?.inlineData || imagePart?.inline_data;
  const imageBase64 = inline?.data;
  const mimeType = String(inline?.mimeType || inline?.mime_type || 'image/png').toLowerCase();
  if (typeof imageBase64 !== 'string' || imageBase64.length < 1000 ||
      imageBase64.length > MAX_IMAGE_BASE64 ||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(imageBase64) ||
      !['image/png', 'image/jpeg', 'image/webp'].includes(mimeType)) {
    const error = new Error('Nano Banana respondió, pero no devolvió una imagen válida.');
    error.code = 'MEGA_NANO_BANANA_INVALID_IMAGE';
    error.httpStatus = 503;
    throw error;
  }
  return { imageBase64, mimeType, model };
}

module.exports = {
  DEFAULT_IMAGE_MODEL,
  isNanoBananaEnabled,
  getNanoBananaStatus,
  generateNanoBananaImage
};
