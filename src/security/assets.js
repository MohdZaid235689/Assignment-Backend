import { ApiError } from '../utils/ApiError.js';

export function assertOwnedAssets(landing, user) {
  const assets = [landing.hero?.bannerImage];
  for (const section of landing.sections || []) {
    for (const item of section.content?.items || []) {
      assets.push(item.photo, item.logo);
    }
  }
  for (const asset of assets.filter(Boolean)) {
    if (
      !asset.publicId?.startsWith(`events-platform/${user.id}/`) &&
      !asset.publicId?.startsWith(`local/${user.id}/`) &&
      asset.publicId !== user.logo?.publicId
    ) {
      throw new ApiError(
        403,
        'FOREIGN_ASSET',
        'Upload this image through your own organization workspace.',
      );
    }
  }
}
