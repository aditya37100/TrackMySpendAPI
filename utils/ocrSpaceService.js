const axios = require('axios');
const sharp = require('sharp');

const OCR_SPACE_ENDPOINT = 'https://api.ocr.space/parse/image';
const MAX_FREE_BYTES = 950 * 1024;

/**
 * Prepare an image buffer to stay within OCR.space's 1 MB free-tier limit.
 */
async function prepareImageForOcrSpace(imageBuffer) {
  let output = await sharp(imageBuffer)
    .rotate()
    .resize({ width: 1600, withoutEnlargement: true })
    .jpeg({ quality: 85 })
    .toBuffer();

  if (output.length > MAX_FREE_BYTES) {
    output = await sharp(imageBuffer)
      .rotate()
      .resize({ width: 1100, withoutEnlargement: true })
      .jpeg({ quality: 75 })
      .toBuffer();
  }

  return output;
}

/**
 * Extract raw text from a receipt image buffer using OCR.space.
 */
async function extractTextFromImage(imageBuffer) {
  const apiKey = process.env.OCR_SPACE_API_KEY;
  if (!apiKey) {
    throw new Error('OCR_SPACE_API_KEY is not configured');
  }

  const prepared = await prepareImageForOcrSpace(imageBuffer);
  const base64Image = `data:image/jpeg;base64,${prepared.toString('base64')}`;

  const params = new URLSearchParams({
    apikey: apiKey,
    base64Image,
    language: 'eng',
    OCREngine: process.env.OCR_SPACE_ENGINE || '2',
    detectOrientation: 'true',
    isTable: 'true',
    scale: 'true',
  });

  const { data } = await axios.post(OCR_SPACE_ENDPOINT, params.toString(), {
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    timeout: 25000,
  });

  if (data?.IsErroredOnProcessing) {
    const errMsg = Array.isArray(data.ErrorMessage)
      ? data.ErrorMessage.join('; ')
      : data.ErrorMessage || 'OCR.space processing error';
    throw new Error(errMsg);
  }

  const text = data?.ParsedResults?.[0]?.ParsedText?.trim() || '';
  if (!text) {
    throw new Error('OCR.space returned empty text');
  }

  return { text };
}

module.exports = {
  extractTextFromImage,
};
