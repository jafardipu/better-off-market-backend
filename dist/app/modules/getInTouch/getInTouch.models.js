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
Object.defineProperty(exports, "__esModule", { value: true });
const mongoose_1 = require("mongoose");
const getInTouchSchema = new mongoose_1.Schema({
    counties: { type: [String], required: true },
    propertyTypes: { type: [String], required: true },
    email: { type: String, required: true, unique: true, trim: true, lowercase: true },
    // Optional in the schema: subscribers from before this field have none.
    // New subscribes require it (getInTouch.validation).
    firstName: { type: String, trim: true, maxlength: 50, default: '' },
    // Credential for the public manage/unsubscribe link. Sparse: older rows get
    // one lazily (ensureManageToken) the first time they need it. Hidden from
    // queries unless selected ('+manageToken'), so admin lists never show it.
    manageToken: { type: String, unique: true, sparse: true, index: true, select: false },
    // true = unsubscribed (hidden by the hooks below, never alerted).
    isDeleted: { type: 'boolean', default: false },
}, {
    timestamps: true,
});
getInTouchSchema.pre('find', function (next) {
    this.where({ isDeleted: false });
    next();
});
getInTouchSchema.pre('findOne', function (next) {
    this.where({ isDeleted: false });
    next();
});
getInTouchSchema.pre('aggregate', function (next) {
    this.pipeline().unshift({ $match: { isDeleted: { $ne: true } } });
    next();
});
getInTouchSchema.statics.isEmailExist = function (email) {
    return __awaiter(this, void 0, void 0, function* () {
        return yield this.findOne({ email });
    });
};
const GetInTouch = (0, mongoose_1.model)('GetInTouch', getInTouchSchema);
exports.default = GetInTouch;
