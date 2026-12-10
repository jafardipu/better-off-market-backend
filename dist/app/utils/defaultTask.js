"use strict";
var __awaiter = (this && this.__awaiter) || function (thisArg, _arguments, P, generator) {
    function adopt(value) { return value instanceof P ? value : new P(function (resolve) { resolve(value); }); }
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
};
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.defaultTask = defaultTask;
const contents_models_1 = __importDefault(require("../modules/contents/contents.models"));
const faqs_models_1 = __importDefault(require("../modules/faqs/faqs.models"));
const properties_constants_1 = require("../modules/properties/properties.constants");
const properties_models_1 = require("../modules/properties/properties.models");
const user_constants_1 = require("../modules/user/user.constants");
const user_models_1 = require("../modules/user/user.models");
function defaultTask() {
    return __awaiter(this, void 0, void 0, function* () {
        // Add your default task here
        // check admin is exist
        const admin = yield user_models_1.User.findOne({ role: user_constants_1.USER_ROLE === null || user_constants_1.USER_ROLE === void 0 ? void 0 : user_constants_1.USER_ROLE.admin });
        if (!admin) {
            yield user_models_1.User.create({
                name: 'Mr. Admin',
                email: 'admin@gmail.com',
                phoneNumber: '+8801321834780',
                password: '112233',
                role: 'admin',
                verification: {
                    otp: '0',
                    status: true,
                },
            });
        }
        const content = yield contents_models_1.default.findOne({});
        if (!content) {
            yield contents_models_1.default.create({
                aboutUs: '',
                termsAndConditions: '',
                privacyPolicy: '',
                supports: '',
                faq: '',
                banner: [],
            });
            console.log('Default content created');
        }
        else {
            console.log('Content already exists, seed skipped');
        }
        // One-time backfill: existing price-dropped listings without priceDroppedAt
        // use updatedAt so they can still rank until the next real reduction.
        // Cast like getPriceDroppedProperties: Mongoose's filter type doesn't allow
        // $expr next to field conditions.
        const backfillResult = yield properties_models_1.Property.updateMany({
            oldListingPrice: { $ne: null },
            status: { $in: [properties_constants_1.STATUS.active, properties_constants_1.STATUS.under_contact] },
            $expr: { $gt: ['$oldListingPrice', '$listingPrice'] },
            $or: [{ priceDroppedAt: null }, { priceDroppedAt: { $exists: false } }],
        }, [{ $set: { priceDroppedAt: '$updatedAt' } }]);
        if (backfillResult.modifiedCount > 0) {
            console.log(`Backfilled priceDroppedAt for ${backfillResult.modifiedCount} price-dropped listing(s)`);
        }
        // One-time FAQ order backfill: preserve current list order (-createdAt) as 1..n
        const faqsNeedingOrder = yield faqs_models_1.default.find({
            $or: [{ order: { $exists: false } }, { order: null }],
        }).sort({ createdAt: -1 });
        if (faqsNeedingOrder.length > 0) {
            const faqOrderOps = faqsNeedingOrder.map((faq, index) => ({
                updateOne: {
                    filter: { _id: faq._id },
                    update: { $set: { order: index + 1 } },
                },
            }));
            yield faqs_models_1.default.bulkWrite(faqOrderOps);
            console.log(`Backfilled order for ${faqsNeedingOrder.length} FAQ(s)`);
        }
    });
}
