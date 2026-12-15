import { Router } from 'express';
import { getInTouchController } from './getInTouch.controller';
import validateRequest from '../../middleware/validateRequest';
import { getInTouchValidation } from './getInTouch.validation';
import auth from '../../middleware/auth';
import { USER_ROLE } from '../user/user.constants';

const router = Router();

const adminRoles = [USER_ROLE.admin, USER_ROLE.super_admin, USER_ROLE.sub_admin];

// Public: the website's subscription form (no token).
router.post('/', validateRequest(getInTouchValidation.createGetInTouch), getInTouchController.createGetInTouch);
// Public manage/unsubscribe link from the emails: no auth, the 64-char random
// token is the credential. Unknown or unsubscribed tokens get 404.
router.get('/manage/:token', getInTouchController.getManagedSubscription);
router.patch(
    '/manage/:token',
    validateRequest(getInTouchValidation.updateManagedSubscription),
    getInTouchController.updateManagedSubscription,
);
router.delete('/manage/:token', getInTouchController.unsubscribeManagedSubscription);

// Admin only: these expose or change every subscriber's details. GET / is the
// dashboard's Subscribers page; nothing calls the /:id routes today.
router.patch('/:id', auth(...adminRoles), getInTouchController.updateGetInTouch);
router.delete('/:id', auth(...adminRoles), getInTouchController.deleteGetInTouch);
router.get('/:id', auth(...adminRoles), getInTouchController.getGetInTouchById);
router.get('/', auth(...adminRoles), getInTouchController.getAllGetInTouch);

export const getInTouchRoutes = router;