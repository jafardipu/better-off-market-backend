import { Types } from 'mongoose';
import { isSmsSendingOn, sendSms } from './sms.client';
import { SMS_SEND_CONCURRENCY } from './sms.constants';
import { prepareMmsImage } from './sms.media';
import SmsAlert from './sms.models';

// Runs worker over items, at most `limit` at a time. A worker error is logged
// and never stops the others.
export const runWithConcurrency = async <T>(
    items: T[],
    limit: number,
    worker: (item: T) => Promise<void>,
) => {
    let next = 0;
    const lanes = Array.from({ length: Math.min(limit, items.length) }, async () => {
        while (next < items.length) {
            const item = items[next++];
            try {
                await worker(item);
            } catch (error) {
                console.error('Text alert worker failed:', error);
            }
        }
    });
    await Promise.all(lanes);
};

// The new-listing picture text to every phone given (already filtered to
// active subscribers who did not opt out). One text per phone per listing,
// ever (SmsAlert). Failures are logged and recorded, never retried, and never
// stop the other texts. Never throws.
export const sendNewListingTexts = async ({
    propertyId,
    phones,
    body,
    photoUrl,
}: {
    propertyId: string;
    phones: string[];
    body: string;
    photoUrl: string;
}) => {
    try {
        const unique = [...new Set(phones.map((phone) => String(phone ?? '').trim()).filter(Boolean))];
        if (!unique.length || !isSmsSendingOn()) return;

        const property = new Types.ObjectId(propertyId);
        const alreadyTexted = new Set(
            (await SmsAlert.find({ property, phone: { $in: unique } }).distinct('phone')).map(String),
        );
        const toText = unique.filter((phone) => !alreadyTexted.has(phone));
        if (!toText.length) return;

        const mediaUrl = await prepareMmsImage(propertyId, photoUrl);

        let sent = 0;
        let failed = 0;
        await runWithConcurrency(toText, SMS_SEND_CONCURRENCY, async (phone) => {
            try {
                await SmsAlert.create({ property, phone, status: 'sending' });
            } catch (error) {
                // Claimed by another run for this listing: that run sends it.
                if ((error as { code?: number })?.code === 11000) return;
                throw error;
            }

            const result = await sendSms({ to: phone, body, mediaUrl });
            if (result.sent) {
                sent += 1;
                await SmsAlert.updateOne({ property, phone }, { $set: { status: 'sent', sid: result.sid } });
                return;
            }
            failed += 1;
            const failure = result.skipped
                ? { error: 'Sending was switched off during the run' }
                : { error: result.error, ...(result.code ? { errorCode: result.code } : {}) };
            await SmsAlert.updateOne({ property, phone }, { $set: { status: 'failed', ...failure } });
            console.error(`New-listing text to ${phone} for listing ${propertyId} failed: ${failure.error}`);
        });
        console.info(
            `New-listing texts for listing ${propertyId}: ${sent} sent, ${failed} failed` +
                (mediaUrl ? '' : ' (no picture)'),
        );
    } catch (error) {
        console.error(`Failed to send new-listing texts for listing ${propertyId}:`, error);
    }
};
