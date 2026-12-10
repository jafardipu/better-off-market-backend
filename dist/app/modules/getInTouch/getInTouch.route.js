"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.getInTouchRoutes = void 0;
const express_1 = require("express");
const getInTouch_controller_1 = require("./getInTouch.controller");
const validateRequest_1 = __importDefault(require("../../middleware/validateRequest"));
const getInTouch_validation_1 = require("./getInTouch.validation");
const auth_1 = __importDefault(require("../../middleware/auth"));
const user_constants_1 = require("../user/user.constants");
const router = (0, express_1.Router)();
const adminRoles = [user_constants_1.USER_ROLE.admin, user_constants_1.USER_ROLE.super_admin, user_constants_1.USER_ROLE.sub_admin];
// Public: the website's subscription form (no token).
router.post('/', (0, validateRequest_1.default)(getInTouch_validation_1.getInTouchValidation.createGetInTouch), getInTouch_controller_1.getInTouchController.createGetInTouch);
// Public manage/unsubscribe link from the emails: no auth, the 64-char random
// token is the credential. Unknown or unsubscribed tokens get 404.
router.get('/manage/:token', getInTouch_controller_1.getInTouchController.getManagedSubscription);
router.patch('/manage/:token', (0, validateRequest_1.default)(getInTouch_validation_1.getInTouchValidation.updateManagedSubscription), getInTouch_controller_1.getInTouchController.updateManagedSubscription);
router.delete('/manage/:token', getInTouch_controller_1.getInTouchController.unsubscribeManagedSubscription);
// Admin only: these expose or change every subscriber's email. Neither the
// website nor the dashboard calls them today.
router.patch('/:id', (0, auth_1.default)(...adminRoles), getInTouch_controller_1.getInTouchController.updateGetInTouch);
router.delete('/:id', (0, auth_1.default)(...adminRoles), getInTouch_controller_1.getInTouchController.deleteGetInTouch);
router.get('/:id', (0, auth_1.default)(...adminRoles), getInTouch_controller_1.getInTouchController.getGetInTouchById);
router.get('/', (0, auth_1.default)(...adminRoles), getInTouch_controller_1.getInTouchController.getAllGetInTouch);
exports.getInTouchRoutes = router;
