import { Router } from 'express';
import {
  createFollowUp,
  deleteFollowUp,
  getFollowUpById,
  listFollowUps,
  updateFollowUp,
} from '../controllers/followUpController.js';

const router = Router();

router.get('/', listFollowUps);
router.get('/:id', getFollowUpById);
router.post('/', createFollowUp);
router.patch('/:id', updateFollowUp);
router.delete('/:id', deleteFollowUp);

export default router;
