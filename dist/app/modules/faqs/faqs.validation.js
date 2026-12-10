"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.faqsValidation = void 0;
const zod_1 = require("zod");
const createFaqsValidationSchema = zod_1.z.object({
    body: zod_1.z.object({
        question: zod_1.z.string({ required_error: 'Question is required' }),
        answer: zod_1.z.string({ required_error: 'Answer is required' }),
    }),
});
const updateFaqsValidationSchema = zod_1.z.object({
    body: zod_1.z.object({
        question: zod_1.z.string({ required_error: 'Question is required' }).optional(),
        answer: zod_1.z.string({ required_error: 'Answer is required' }).optional(),
    }),
});
const reorderFaqsValidationSchema = zod_1.z.object({
    body: zod_1.z.object({
        orders: zod_1.z
            .array(zod_1.z.object({
            id: zod_1.z.string({ required_error: 'FAQ id is required' }),
            order: zod_1.z.coerce.number({
                required_error: 'order is required',
                invalid_type_error: 'order must be a number',
            }),
        }))
            .min(1, 'orders must include at least one FAQ'),
    }),
});
exports.faqsValidation = {
    createFaqsValidationSchema,
    updateFaqsValidationSchema,
    reorderFaqsValidationSchema,
};
