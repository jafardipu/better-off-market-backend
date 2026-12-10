"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.buyerActivityRoutes = void 0;
const express_1 = require("express");
const auth_1 = __importDefault(require("../../middleware/auth"));
const buyerActivity_controller_1 = require("./buyerActivity.controller");
const buyerActivity_constants_1 = require("./buyerActivity.constants");
const router = (0, express_1.Router)();
// Admin Buyer Activity page, plus the per-user (?buyer=) and per-listing
// (?property=) views.
router.get('/', (0, auth_1.default)(...buyerActivity_constants_1.BUYER_ACTIVITY_ADMIN_ROLES), buyerActivity_controller_1.buyerActivityController.getAllBuyerActivities);
exports.buyerActivityRoutes = router;
