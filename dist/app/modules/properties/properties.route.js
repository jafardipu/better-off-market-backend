"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.propertiesRoutes = void 0;
const express_1 = require("express");
const properties_multer_1 = __importDefault(require("./properties.multer"));
const properties_controller_1 = require("./properties.controller");
const validateRequest_1 = __importDefault(require("../../middleware/validateRequest"));
const properties_validation_1 = require("./properties.validation");
const parseData_1 = __importDefault(require("../../middleware/parseData"));
const auth_1 = __importDefault(require("../../middleware/auth"));
const user_constants_1 = require("../user/user.constants");
const properties_upload_middleware_1 = __importDefault(require("./properties.upload.middleware"));
// NEW FLOW: buyer activity tracking
const optionalAuth_1 = __importDefault(require("../../middleware/optionalAuth"));
const router = (0, express_1.Router)();
router.post('/', (0, auth_1.default)(user_constants_1.USER_ROLE.user), properties_multer_1.default, (0, parseData_1.default)(), properties_upload_middleware_1.default, (0, validateRequest_1.default)(properties_validation_1.propertyValidation.createPropertyValidationSchema), properties_controller_1.propertyController.createProperty);
router.get('/', properties_controller_1.propertyController.getAllProperties);
router.get('/dashboard', (0, auth_1.default)(user_constants_1.USER_ROLE.admin), properties_controller_1.propertyController.getAllPropertiesForDashboard);
router.get('/property-type-counts', properties_controller_1.propertyController.getPropertyTypeCounts);
router.get('/web-content', properties_controller_1.propertyController.getAllPropertiesForWeb);
router.get('/price-dropped', properties_controller_1.propertyController.getPriceDroppedProperties);
router.get('/my-listing', (0, auth_1.default)(user_constants_1.USER_ROLE.user), properties_controller_1.propertyController.getMyListingProperties);
router.get('/my-rsvps', (0, auth_1.default)(user_constants_1.USER_ROLE.user), properties_controller_1.propertyController.getMyOpenHouseRsvps);
router.get('/seller/:sellerId/dashboard', properties_controller_1.propertyController.getPropertiesBySellerForDashboard);
router.get('/seller/:sellerId', properties_controller_1.propertyController.getPropertiesBySeller);
router.get('/:id/rsvps', (0, auth_1.default)(user_constants_1.USER_ROLE.user), properties_controller_1.propertyController.getPropertyOpenHouseRsvps);
// Public. With an admin token, deleted listings are returned too.
router.get('/:id', (0, optionalAuth_1.default)(), properties_controller_1.propertyController.getPropertyById);
// Sellers edit their own listing; admin roles may change any listing's status
// with a plain JSON body ({ status }), multipart is optional.
router.patch('/:id', (0, auth_1.default)(user_constants_1.USER_ROLE.user, user_constants_1.USER_ROLE.admin, user_constants_1.USER_ROLE.super_admin, user_constants_1.USER_ROLE.sub_admin), properties_multer_1.default, (0, parseData_1.default)(), properties_upload_middleware_1.default, (0, validateRequest_1.default)(properties_validation_1.propertyValidation.updatePropertyValidationSchema), properties_controller_1.propertyController.updateProperty);
// NEW FLOW: buyer activity tracking — optional auth so a logged-in viewer is
// recorded; guests and invalid/expired tokens are counted as before (never 401).
router.patch('/increase-views/:id', (0, optionalAuth_1.default)(), properties_controller_1.propertyController.increaseViewCount);
router.patch('/increase-rsvp/:id', (0, auth_1.default)(user_constants_1.USER_ROLE.user), properties_controller_1.propertyController.increaseRSVPCount);
router.delete('/:id', (0, auth_1.default)(user_constants_1.USER_ROLE.user, user_constants_1.USER_ROLE.admin), properties_controller_1.propertyController.deleteProperty);
// ============================================== admin routes ================================================
router.patch('/approve/:id', (0, auth_1.default)(user_constants_1.USER_ROLE.admin), properties_controller_1.propertyController.approveProperty);
router.patch('/reject/:id', (0, auth_1.default)(user_constants_1.USER_ROLE.admin), properties_controller_1.propertyController.rejectProperty);
exports.propertiesRoutes = router;
