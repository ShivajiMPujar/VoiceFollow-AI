import { Router } from 'express';
import {
  analyzeVoiceNoteTranscript,
  transcribeVoiceNote,
} from '../controllers/voiceNoteController.js';
import { handleAudioUpload } from '../middleware/uploadMiddleware.js';
import { aiRateLimiter } from '../middleware/rateLimitMiddleware.js';

const router = Router();

router.post('/transcribe', handleAudioUpload, transcribeVoiceNote);
router.post('/analyze', aiRateLimiter, analyzeVoiceNoteTranscript);

export default router;
