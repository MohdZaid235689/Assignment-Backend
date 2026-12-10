import { Router } from 'express';
import { upload, uploadLimit } from '../../security/uploads.js';
import { requireAuth } from '../../middleware/auth.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { processAndUpload } from './image.service.js';
import { z } from 'zod';

const router = Router();
router.post(
  '/image',
  requireAuth,
  uploadLimit,
  upload.single('file'),
  asyncHandler(async (req, res) => {
    const { kind } = z
      .object({
        kind: z.enum([
          'banner',
          'hero',
          'eventLogo',
          'orgLogo',
          'speakerPhoto',
          'sponsorLogo',
          'gallery',
        ]),
      })
      .strict()
      .parse(req.body);
    res.status(201).json({
      success: true,
      data: await processAndUpload(req.file, { kind, orgId: req.user.id }),
    });
  }),
);
export default router;
