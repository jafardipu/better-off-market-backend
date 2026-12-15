import { Router } from 'express';
import { otpRoutes } from '../modules/otp/otp.routes';
import { userRoutes } from '../modules/user/user.route';
import { authRoutes } from '../modules/auth/auth.route';
import { notificationRoutes } from '../modules/notification/notificaiton.route';
import { contentsRoutes } from '../modules/contents/contents.route';
import { propertiesRoutes } from '../modules/properties/properties.route';
import { favoriteRoutes } from '../modules/favorite/favorite.route';
import { reviewsRoutes } from '../modules/reviews/reviews.route';
import { reportsRoutes } from '../modules/reports/reports.route';
import { getInTouchRoutes } from '../modules/getInTouch/getInTouch.route';
import { offerRoutes } from '../modules/offer/offer.route';
import { uploadRoutes } from '../modules/upload/upload.route';
import { statsRoutes } from '../modules/stats/stats.route';
import { dashboardRoutes } from '../dashboard/dashboard.route';
import { faqsRoutes } from '../modules/faqs/faqs.route';
import { chatRoutes } from '../modules/chat/chat.route';
import { contactRouter } from '../modules/contactUs/contactUs.route';
// OLD FLOW (contracts / e-signing) — disabled for now on attorney advice.
// import { agreementRoute } from '../modules/agreement/agreement.route';
import { propertyContractRoutes } from '../modules/propertyContract/propertyContract.route';
// NEW FLOW: buyer activity tracking for admins
import { buyerActivityRoutes } from '../modules/buyerActivity/buyerActivity.route';
import { smsRoutes } from '../modules/sms/sms.route';
import { pageViewRoutes } from '../modules/pageView/pageView.route';

const router = Router();
const moduleRoutes = [
  {
    path: '/users',
    route: userRoutes,
  },
  {
    path: '/auth',
    route: authRoutes,
  },
  {
    path: '/otp',
    route: otpRoutes,
  },
  {
    path: '/notifications',
    route: notificationRoutes,
  },
  {
    path: '/contents',
    route: contentsRoutes,
  },
  {
    path: '/properties',
    route: propertiesRoutes,
  },
  {
    path: '/favorites',
    route: favoriteRoutes,
  },
  {
    path: '/reviews',
    route: reviewsRoutes,
  },
  {
    path: '/reports',
    route: reportsRoutes,
  },
  {
    path: '/get-in-touch',
    route: getInTouchRoutes,
  },
  {
    path: '/offers',
    route: offerRoutes,
  },
  {
    path: '/upload',
    route: uploadRoutes,
  },
  {
    path: '/stats',
    route: statsRoutes,
  },
  {
    path: '/faqs',
    route: faqsRoutes,
  },
  {
    path: '/dashboard',
    route: dashboardRoutes,
  },
  {
    path: '/chats',
    route: chatRoutes,
  },
  {
    path: '/contact-us',
    route: contactRouter,
  },
  // OLD FLOW (contracts / e-signing) — disabled for now on attorney advice.
  // {
  //   path: '/agreements',
  //   route: agreementRoute,
  // },
  {
    path: '/property-contracts',
    route: propertyContractRoutes,
  },
  // NEW FLOW: buyer activity tracking for admins
  {
    path: '/buyer-activities',
    route: buyerActivityRoutes,
  },
  // Twilio incoming-message webhook (text alerts)
  {
    path: '/sms',
    route: smsRoutes,
  },
  // Website page-visit counts
  {
    path: '/page-views',
    route: pageViewRoutes,
  },
];
moduleRoutes.forEach(route => router.use(route.path, route.route));

export default router;
