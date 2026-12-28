import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth';
import { assertValidImages, upload } from '../middleware/upload';
import { analyzeComplaint, createAiAttestation } from '../services/ai';
import { asyncHandler } from '../utils/errors';
import { parseWith } from '../utils/validate';

const router = Router();

const analyzeSchema = z.object({
  title: z.string().trim().min(3, 'Title must be at least 3 characters.').max(140),
  description: z.string().trim().min(10, 'Description must be at least 10 characters.').max(3000),
  address: z.string().trim().max(300).optional().default(''),
  area: z.string().trim().max(120).optional().default(''),
  district: z.string().trim().max(120).optional().default(''),
  state: z.string().trim().max(120).optional().default(''),
  pincode: z.string().trim().max(12).optional().default(''),
});

router.post(
  '/analyze',
  requireAuth,
  upload.array('images', 1),
  asyncHandler(async (req, res) => {
    const data = parseWith(analyzeSchema, req.body);
    const files = assertValidImages(req.files as Express.Multer.File[] | undefined);
    const image = files[0] ? { buffer: files[0].buffer, mimetype: files[0].mimetype } : undefined;

    const analysisInput = {
      title: data.title,
      description: data.description,
      address: data.address || undefined,
      area: data.area || undefined,
      district: data.district || undefined,
      state: data.state || undefined,
      pincode: data.pincode || undefined,
      image,
    };
    const analysis = await analyzeComplaint(analysisInput);
    const attestation = createAiAttestation(req.user!.id, analysisInput, analysis);

    res.json({ analysis, attestation });
  })
);

export default router;
