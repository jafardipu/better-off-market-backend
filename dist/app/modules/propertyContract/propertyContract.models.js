"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PropertyContract = void 0;
const mongoose_1 = require("mongoose");
const properties_constants_1 = require("../properties/properties.constants");
const propertyContract_constants_1 = require("./propertyContract.constants");
// One record per "Mark Under Contract" submission. A property can go
// Under Contract → Active → Under Contract again, so records are never reused.
const propertyContractSchema = new mongoose_1.Schema({
    property: {
        type: mongoose_1.Schema.Types.ObjectId,
        ref: 'Property',
        required: true,
    },
    seller: {
        type: mongoose_1.Schema.Types.ObjectId,
        ref: 'User',
        required: true,
    },
    buyerName: {
        type: String,
        trim: true,
        maxlength: propertyContract_constants_1.BUYER_NAME_MAX_LENGTH,
        default: null,
    },
    closingDate: {
        type: Date,
        default: null,
    },
    titleCompany: {
        type: String,
        trim: true,
        maxlength: propertyContract_constants_1.TITLE_COMPANY_MAX_LENGTH,
        default: null,
    },
    previousStatus: {
        type: String,
        enum: properties_constants_1.STATUS_OPTIONS,
        required: true,
    },
    // NEW FLOW: contract details from accepted offers. All optional so older
    // records still load.
    offer: {
        type: mongoose_1.Schema.Types.ObjectId,
        ref: 'Offer',
        default: null,
    },
    buyer: {
        type: mongoose_1.Schema.Types.ObjectId,
        ref: 'User',
        default: null,
    },
    buyerContactSource: {
        type: String,
        enum: [...propertyContract_constants_1.BUYER_CONTACT_SOURCES, null],
        default: null,
    },
    certifiedAt: {
        type: Date,
        default: null,
    },
    source: {
        type: String,
        enum: propertyContract_constants_1.CONTRACT_SOURCES,
        default: propertyContract_constants_1.CONTRACT_SOURCE.manual,
    },
}, {
    timestamps: true,
});
propertyContractSchema.index({ createdAt: -1 });
propertyContractSchema.index({ property: 1, createdAt: -1 });
propertyContractSchema.index({ seller: 1, createdAt: -1 });
// NEW FLOW: at most one contract per offer (records without an offer are not indexed).
propertyContractSchema.index({ offer: 1 }, { unique: true, partialFilterExpression: { offer: { $type: 'objectId' } } });
// NEW FLOW: buyer + property lookups from buyer activity.
propertyContractSchema.index({ buyer: 1, property: 1, createdAt: -1 });
exports.PropertyContract = (0, mongoose_1.model)('PropertyContract', propertyContractSchema);
