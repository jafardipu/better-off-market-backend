import { Router } from 'express';
import { authControllers } from './auth.controller';
import auth from '../../middleware/auth';
import validateRequest from '../../middleware/validateRequest';
import { authValidation } from './auth.validation';
import { USER_ROLE } from '../user/user.constants';

const router = Router();

// router.post(
//   '/google-login',
//   validateRequest(authValidation.googleLogin),
//   authControllers.googleLogin,
// );

router.post(
  '/login',
  validateRequest(authValidation.loginZodValidationSchema),
  authControllers.login,
);

// No auth: must work even when the access token has expired.
router.post('/logout', authControllers.logout);

router.post(
  '/refresh-token',
  validateRequest(authValidation.refreshTokenValidationSchema),
  authControllers.refreshToken,
);

router.patch(
  '/change-password',
  auth(
    USER_ROLE.super_admin,
    USER_ROLE.sub_admin,
    USER_ROLE.admin,
    USER_ROLE.user,
  ),
  authControllers.changePassword,
);

router.patch('/forgot-password', authControllers.forgotPassword);
router.patch('/reset-password', authControllers.resetPassword);

router.get('/reset-password-page', authControllers.resetPasswordLink);

router.get('/password-reset-success', (req, res) => {
  res.render('successMessage', {
    hadeTitle: 'Password Reset Successful',
    title: 'Password Reset Successful 🎉',
    description:
      'Your password has been updated securely. You can now log in with your new credentials.',
  });
});

export const authRoutes = router;
