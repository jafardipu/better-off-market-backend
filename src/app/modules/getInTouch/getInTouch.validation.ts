import { z } from 'zod';

// Optional: the website no longer asks for it (older subscribers may have one).
const firstName = z
    .string({ invalid_type_error: 'First name must be text' })
    .trim()
    .max(50, 'First name must be 50 characters or fewer')
    .optional();
// Optional E.164 US number; null or "" = none. Only the type is checked here:
// the service checks the format, so the 400 carries the exact message.
const phone = z
    .string({ invalid_type_error: 'Please enter a valid 10-digit US phone number' })
    .nullable()
    .optional();
const counties = z
    .array(z.string(), { required_error: 'Please select at least one county' })
    .min(1, 'Please select at least one county');
const propertyTypes = z
    .array(z.string({ message: 'Please select at least one property type' }), {
        required_error: 'Please select at least one property type',
    })
    .min(1, 'Please select at least one property type');

const createGetInTouch = z.object({
    body: z.object({
        firstName,
        // Trimmed before the checks; the service also lowercases it.
        email: z
            .string()
            .trim()
            .min(1, "Email is required")
            .email("Please enter a valid email address"),
        counties,
        propertyTypes,
        phone,
    })
});

// Public manage link: same rules, but the email can't be changed there.
// phone: a number sets it, null (or "") removes it, left out keeps it.
const updateManagedSubscription = z.object({
    body: z.object({
        firstName,
        counties,
        propertyTypes,
        phone,
    })
});

export const getInTouchValidation = {
    createGetInTouch,
    updateManagedSubscription,
}
