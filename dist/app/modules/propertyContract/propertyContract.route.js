"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.propertyContractRoutes = void 0;
const express_1 = require("express");
const auth_1 = __importDefault(require("../../middleware/auth"));
const validateRequest_1 = __importDefault(require("../../middleware/validateRequest"));
const user_constants_1 = require("../user/user.constants");
const propertyContract_controller_1 = require("./propertyContract.controller");
const propertyContract_validation_1 = require("./propertyContract.validation");
const propertyContract_constants_1 = require("./propertyContract.constants");
const router = (0, express_1.Router)();
// Seller marks their listing Under Contract (ownership is checked in the service).
router.post('/', (0, auth_1.default)(user_constants_1.USER_ROLE.user), (0, validateRequest_1.default)(propertyContract_validation_1.propertyContractValidation.createPropertyContractValidationSchema), propertyContract_controller_1.propertyContractController.createPropertyContract);
router.get('/', (0, auth_1.default)(...propertyContract_constants_1.PROPERTY_CONTRACT_ADMIN_ROLES), propertyContract_controller_1.propertyContractController.getAllPropertyContracts);
router.get('/:id', (0, auth_1.default)(...propertyContract_constants_1.PROPERTY_CONTRACT_ADMIN_ROLES), propertyContract_controller_1.propertyContractController.getPropertyContractById);
exports.propertyContractRoutes = router;
