import sharp from 'sharp';
import { ApiError } from '../../utils/ApiError.js';
import cloudinary from '../../config/cloudinary.js';

const sizes = {
  banner: [1920, 1080],
  hero: [1920, 1080],
  eventLogo: [512, 512],
  orgLogo: [512, 512],
  speakerPhoto: [600, 600],
  sponsorLogo: [400, 400],
  gallery: [1600, 1200],
};
export async function processAndUpload(file, { kind = 'banner', orgId } = {}) {
  if (!file) {
    throw new ApiError(400, 'FILE_REQUIRED', 'Choose an image to upload.');
  }
  if (file.size > 5 * 1024 * 1024) {
    throw new ApiError(413, 'FILE_TOO_LARGE', 'Images must be 5 MB or smaller.');
  }
  if (
    !['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'].includes(
      file.mimetype,
    )
  ) {
    throw new ApiError(
      415,
      'UNSUPPORTED_IMAGE',
      'Upload a JPG, PNG, WebP, GIF or AVIF image.',
    );
  }
  let base;
  try {
    base = sharp(file.buffer, {
      sequentialRead: true,
      limitInputPixels: 20_000_000,
      animated: false,
    }).rotate();
    const meta = await base.metadata();
    if (
      !meta.width ||
      !meta.height ||
      meta.width * meta.height > 20_000_000 ||
      !(
        ['jpeg', 'png', 'webp', 'gif'].includes(meta.format) ||
        (meta.format === 'heif' && meta.compression === 'av1')
      )
    ) {
      throw new Error('invalid');
    }
  } catch {
    throw new ApiError(415, 'INVALID_IMAGE', 'The uploaded file is not a valid image.');
  }
  const [width, height] = sizes[kind] || sizes.banner;
  const { data, info } = await base
    .resize(width, height, { fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 80, effort: 4 })
    .toBuffer({ resolveWithObject: true });
  const blur = await sharp(data).resize({ width: 20 }).webp({ quality: 45 }).toBuffer();
  if (!cloudinary.config().cloud_name) {
    return {
      url: `data:image/webp;base64,${data.toString('base64')}`,
      publicId: `local/${orgId}/${Date.now()}`,
      width: info.width,
      height: info.height,
      format: 'webp',
      bytes: info.size,
      blurDataURL: `data:image/webp;base64,${blur.toString('base64')}`,
    };
  }
  const uploaded = await new Promise((resolve, reject) => {
    return cloudinary.uploader
      .upload_stream(
        {
          folder: `events-platform/${orgId}/${kind}`,
          resource_type: 'image',
          format: 'webp',
          overwrite: false,
          unique_filename: true,
        },
        (err, result) => {
          return err ? reject(err) : resolve(result);
        },
      )
      .end(data);
  });

  return {
    url: uploaded.secure_url,
    publicId: uploaded.public_id,
    width: uploaded.width,
    height: uploaded.height,
    format: 'webp',
    bytes: uploaded.bytes,
    blurDataURL: `data:image/webp;base64,${blur.toString('base64')}`,
  };
}
export async function removeAsset(publicId, orgId) {
  if (
    !publicId ||
    publicId.startsWith('local/') ||
    !orgId ||
    !publicId.startsWith(`events-platform/${orgId}/`)
  ) {
    return;
  }
  try {
    await cloudinary.uploader.destroy(publicId);
  } catch (error) {
    console.error(JSON.stringify({ event: 'asset_cleanup_failed', type: error.name }));
  }
}
