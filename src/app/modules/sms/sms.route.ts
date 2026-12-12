import { Router } from 'express';
import { smsController } from './sms.controller';

const router = Router();

// Twilio webhook (form-encoded). No auth: verified by X-Twilio-Signature.
router.post('/inbound', smsController.inbound);

export const smsRoutes = router;
