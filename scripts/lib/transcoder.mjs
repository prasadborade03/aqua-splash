import sharp from 'sharp';

const THUMB_MAX_SIZE = 400;
const THUMB_WEBP_QUALITY = 78;
const FULL_MAX_SIZE = 1000;
const FULL_WEBP_QUALITY = 82;
const WEBP_EFFORT = 4;

/**
 * Transcode an accepted image buffer into aspect-preserving WebP `thumb` (<=400px) and `full` (<=1000px) buffers.
 * @param {Buffer | Uint8Array} imageBuffer
 * @returns {Promise<{
 *   thumb: Buffer,
 *   full: Buffer,
 *   thumbInfo: { width: number, height: number, size: number },
 *   fullInfo: { width: number, height: number, size: number }
 * }>}
 */
export async function transcodeToWebP(imageBuffer) {
  if (!Buffer.isBuffer(imageBuffer) && !(imageBuffer instanceof Uint8Array)) {
    throw new TypeError('Expected imageBuffer to be a Buffer or Uint8Array.');
  }
  if (imageBuffer.byteLength === 0) {
    throw new RangeError('Expected imageBuffer to be non-empty.');
  }

  const base = sharp(imageBuffer).rotate();

  const [thumbResult, fullResult] = await Promise.all([
    base
      .clone()
      .resize(THUMB_MAX_SIZE, THUMB_MAX_SIZE, {
        fit: 'inside',
        withoutEnlargement: true,
      })
      .webp({ quality: THUMB_WEBP_QUALITY, effort: WEBP_EFFORT })
      .toBuffer({ resolveWithObject: true }),
    base
      .clone()
      .resize(FULL_MAX_SIZE, FULL_MAX_SIZE, {
        fit: 'inside',
        withoutEnlargement: true,
      })
      .webp({ quality: FULL_WEBP_QUALITY, effort: WEBP_EFFORT })
      .toBuffer({ resolveWithObject: true }),
  ]);

  return {
    thumb: thumbResult.data,
    full: fullResult.data,
    thumbInfo: {
      width: thumbResult.info.width,
      height: thumbResult.info.height,
      size: thumbResult.info.size ?? thumbResult.data.length,
    },
    fullInfo: {
      width: fullResult.info.width,
      height: fullResult.info.height,
      size: fullResult.info.size ?? fullResult.data.length,
    },
  };
}
