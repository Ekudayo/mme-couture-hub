import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { config } from '../config.js';
import { asyncRoute } from '../lib/errors.js';
import { assert } from '../lib/validate.js';

const mimeExtensions = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

export function createUploadsRouter({ uploadsDir = config.uploadsDir } = {}) {
  const router = express.Router();

  router.post(
    '/',
    asyncRoute((req, res) => {
      const { dataUrl, name } = req.body || {};
      assert(typeof dataUrl === 'string', 'Upload a file as a data URL.', 422);
      const match = /^data:(image\/(?:png|jpeg|webp|gif));base64,([a-zA-Z0-9+/=]+)$/.exec(dataUrl);
      assert(match, 'Only PNG, JPEG, WEBP or GIF images are supported.', 422);
      const mime = match[1];
      const buffer = Buffer.from(match[2], 'base64');
      assert(buffer.length > 0, 'The uploaded image is empty.', 422);
      assert(buffer.length <= config.maxUploadBytes, 'Images must be 4MB or smaller.', 413);
      const extension = mimeExtensions[mime];
      const filename = `${Date.now()}-${crypto.randomBytes(5).toString('hex')}.${extension}`;
      fs.mkdirSync(uploadsDir, { recursive: true });
      fs.writeFileSync(path.join(uploadsDir, filename), buffer);
      res.status(201).json({
        file: {
          name: String(name || filename).slice(0, 140),
          url: `/uploads/${filename}`,
          type: mime,
          size: buffer.length,
        },
      });
    }),
  );

  return router;
}
