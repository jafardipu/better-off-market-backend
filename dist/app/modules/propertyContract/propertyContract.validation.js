"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.propertyContractValidation = void 0;
const zod_1 = require("zod");
const propertyContract_constants_1 = require("./propertyContract.constants");
const propertyContract_utils_1 = require("./propertyContract.utils");
// Missing, null, empty and whitespace-only values are all "not provided".
const optionalText = (label, max) => zod_1.z.preprocess(propertyContract_utils_1.blankToNull, zod_1.z
    .string({ invalid_type_error: `${label} must be text` })
    .trim()
    .max(max, `${label} must be ${max} characters or fewer`)
    .nullish());
const createPropertyContractValidationSchema = zod_1.z.object({
    body: zod_1.z.object({
        propertyId: zod_1.z
            .string({
            required_error: 'propertyId is required',
            invalid_type_error: 'propertyId must be a string',
        })
            .trim()
            .refine(propertyContract_utils_1.isObjectIdString, 'propertyId is not a valid id'),
        buyerName: optionalText('Buyer name', propertyContract_constants_1.BUYER_NAME_MAX_LENGTH),
        closingDate: zod_1.z.preprocess(propertyContract_utils_1.blankToNull, zod_1.z
            .string({
            invalid_type_error: 'Anticipated closing date must be a date (YYYY-MM-DD)',
        })
            .trim()
            .refine(value => (0, propertyContract_utils_1.parseDateOnly)(value) !== null, 'Anticipated closing date must be a valid date (YYYY-MM-DD)')
            .nullish()),
        titleCompany: optionalText('Title company', propertyContract_constants_1.TITLE_COMPANY_MAX_LENGTH),
        // NEW FLOW: sent when the pop-up is opened from an accepted offer.
        offerId: zod_1.z.preprocess(propertyContract_utils_1.blankToNull, zod_1.z
            .string({ invalid_type_error: 'offerId must be a string' })
            .trim()
            .refine(propertyContract_utils_1.isObjectIdString, 'offerId is not a valid id')
            .nullish()),
        // NEW FLOW: required answer and certification (manual and offer flows).
        buyerContactSource: zod_1.z.enum(propertyContract_constants_1.BUYER_CONTACT_SOURCES, { errorMap: () => ({ message: propertyContract_constants_1.BUYER_CONTACT_SOURCE_REQUIRED_MESSAGE }) }),
        certified: zod_1.z.literal(true, {
            errorMap: () => ({ message: propertyContract_constants_1.CERTIFICATION_REQUIRED_MESSAGE }),
        }),
    }),
});
exports.propertyContractValidation = {
    createPropertyContractValidationSchema,
};
