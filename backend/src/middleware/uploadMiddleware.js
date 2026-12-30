import multer from 'multer';
import { MAX_AUDIO_SIZE_BYTES } from '../utils/audioValidation.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_AUDIO_SIZE_BYTES,
    files: 1,
    fields: 5,
  },
});

export function handleAudioUpload(req, res, next) {
  upload.single('audio')(req, res, (err) => {
    if (!err) return next();

    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        const mapped = new Error(
          `Audio file exceeds the maximum allowed size of ${MAX_AUDIO_SIZE_BYTES / (1024 * 1024)} MB.`
        );
        mapped.statusCode = 413;
        mapped.code = 'AUDIO_TOO_LARGE';
        return next(mapped);
      }
      const mapped = new Error(`Upload error: ${err.message}`);
      mapped.statusCode = 400;
      mapped.code = 'UPLOAD_ERROR';
      return next(mapped);
    }

    return next(err);
  });
}
