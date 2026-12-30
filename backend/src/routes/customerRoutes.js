import { Router } from 'express';
import {
  createCustomer,
  getCustomerById,
  listCustomers,
  matchCustomerEndpoint,
} from '../controllers/customerController.js';

const router = Router();

router.get('/', listCustomers);
router.post('/match', matchCustomerEndpoint);
router.get('/:id', getCustomerById);
router.post('/', createCustomer);

export default router;
