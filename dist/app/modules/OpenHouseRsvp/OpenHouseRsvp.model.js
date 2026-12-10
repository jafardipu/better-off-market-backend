"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.OpenHouseRsvp = void 0;
const mongoose_1 = require("mongoose");
const openHouseRsvpSchema = new mongoose_1.Schema({
    property: { type: mongoose_1.Schema.Types.ObjectId, ref: 'Property', required: true },
    seller: { type: mongoose_1.Schema.Types.ObjectId, ref: 'User', required: true },
    buyer: { type: mongoose_1.Schema.Types.ObjectId, ref: 'User', required: true },
}, { timestamps: { createdAt: true, updatedAt: false } });
openHouseRsvpSchema.index({ property: 1, buyer: 1 }, { unique: true });
openHouseRsvpSchema.index({ seller: 1, createdAt: -1 });
openHouseRsvpSchema.index({ buyer: 1, createdAt: -1 });
exports.OpenHouseRsvp = (0, mongoose_1.model)('OpenHouseRsvp', openHouseRsvpSchema);
