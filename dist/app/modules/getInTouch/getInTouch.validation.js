"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getInTouchValidation = void 0;
const zod_1 = require("zod");
// Optional: the website no longer asks for it (older subscribers may have one).
const firstName = zod_1.z
    .string({ invalid_type_error: 'First name must be text' })
    .trim()
    .max(50, 'First name must be 50 characters or fewer')
    .optional();
const counties = zod_1.z
    .array(zod_1.z.string(), { required_error: 'Please select at least one county' })
    .min(1, 'Please select at least one county');
const propertyTypes = zod_1.z
    .array(zod_1.z.string({ message: 'Please select at least one property type' }), {
    required_error: 'Please select at least one property type',
})
    .min(1, 'Please select at least one property type');
const createGetInTouch = zod_1.z.object({
    body: zod_1.z.object({
        firstName,
        // Trimmed before the checks; the service also lowercases it.
        email: zod_1.z
            .string()
            .trim()
            .min(1, "Email is required")
            .email("Please enter a valid email address"),
        counties,
        propertyTypes,
    })
});
// Public manage link: same rules, but the email can't be changed there.
const updateManagedSubscription = zod_1.z.object({
    body: zod_1.z.object({
        firstName,
        counties,
        propertyTypes,
    })
});
exports.getInTouchValidation = {
    createGetInTouch,
    updateManagedSubscription,
};
