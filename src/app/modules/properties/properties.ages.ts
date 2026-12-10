import { z } from 'zod';

// "Major Components" ages. Meaning of the stored value:
//   missing / null = the seller didn't give an age (shown as nothing)
//   0              = "New"
//   1, 2, 3 …      = years old
// The web form sends a blank age as null; until the clearZeroComponentAges
// migration, a stored 0 meant "not entered".
export const COMPONENT_AGE_FIELDS = [
    'roofAge',
    'heatingAge',
    'coolingAge',
    'waterHeatingAge',
] as const;

const AGE_MESSAGE = 'Age must be a whole number of years, 0 or more (0 = New)';

const isBlank = (value: unknown) =>
    value === null || (typeof value === 'string' && value.trim() === '');

// Numeric strings ("5") are still accepted, as before; '' counts as blank.
const toAge = (value: unknown) => {
    if (isBlank(value)) return null;
    if (typeof value === 'string' && /^\d+$/.test(value.trim())) return Number(value);
    return value;
};

export const componentAgeSchema = z
    .preprocess(
        toAge,
        z
            .number({ invalid_type_error: AGE_MESSAGE })
            .int(AGE_MESSAGE)
            .min(0, AGE_MESSAGE)
            .nullable(),
    )
    .optional();

export const componentAgeValidationFields = Object.fromEntries(
    COMPONENT_AGE_FIELDS.map(field => [field, componentAgeSchema]),
) as Record<(typeof COMPONENT_AGE_FIELDS)[number], typeof componentAgeSchema>;

// validateRequest doesn't replace req.body, so the service normalizes the raw
// payload itself: numeric strings become numbers, and blank ages (null / '')
// are removed from the payload and returned, so update can $unset them.
export const takeClearedComponentAges = (payload: Record<string, unknown>) => {
    const cleared: string[] = [];
    for (const field of COMPONENT_AGE_FIELDS) {
        if (!(field in payload)) continue;
        const value = toAge(payload[field]);
        if (value === null) {
            delete payload[field];
            cleared.push(field);
        } else if (value !== undefined) {
            payload[field] = value;
        }
    }
    return cleared;
};
