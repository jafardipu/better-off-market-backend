import { z } from 'zod';

// Optional: the website no longer asks for it (older subscribers may have one).
const firstName = z
    .string({ invalid_type_error: 'First name must be text' })
    .trim()
    .max(50, 'First name must be 50 characters or fewer')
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
    })
});

// Public manage link: same rules, but the email can't be changed there.
const updateManagedSubscription = z.object({
    body: z.object({
        firstName,
        counties,
        propertyTypes,
    })
});

export const getInTouchValidation = {
    createGetInTouch,
    updateManagedSubscription,
}
