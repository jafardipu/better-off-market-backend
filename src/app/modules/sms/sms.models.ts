import { model, Schema, Types } from 'mongoose';

// One row per listing + phone for the new-listing text alert. Inserted BEFORE
// the text is sent, and the unique index makes a second insert fail, so the
// same listing is never texted twice to the same phone (re-approval, two
// approvals at once, a restart mid-run). Failed sends stay failed: no retry.
export interface ISmsAlert {
    property: Types.ObjectId;
    phone: string;
    status: 'sending' | 'sent' | 'failed';
    sid?: string;
    errorCode?: number;
    error?: string;
}

const smsAlertSchema = new Schema<ISmsAlert>(
    {
        property: { type: Schema.Types.ObjectId, ref: 'Property', required: true },
        phone: { type: String, required: true },
        status: { type: String, enum: ['sending', 'sent', 'failed'], required: true },
        sid: { type: String },
        errorCode: { type: Number },
        error: { type: String },
    },
    { timestamps: true },
);

smsAlertSchema.index({ property: 1, phone: 1 }, { unique: true });

const SmsAlert = model<ISmsAlert>('SmsAlert', smsAlertSchema);
export default SmsAlert;
