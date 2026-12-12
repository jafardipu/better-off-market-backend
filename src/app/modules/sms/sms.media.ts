import axios from 'axios';
import crypto from 'crypto';
import { uploadToS3 } from '../../utils/s3';
import { MMS_TARGET_BYTES, MMS_WIDTH } from './sms.constants';

// Formats every carrier shows as-is.
const MMS_SAFE_FORMATS = new Set(['jpeg', 'png', 'gif']);
// Listing photos are capped at 100 MB per file on upload.
const MAX_DOWNLOAD_BYTES = 100 * 1024 * 1024;

// Loaded on first use, so a server whose sharp binary failed to install still
// boots (texts then go out without the picture).
type SharpFactory = typeof import('sharp').default;
let sharpFactory: SharpFactory | null = null;
const loadSharp = async (): Promise<SharpFactory> => {
    if (!sharpFactory) sharpFactory = (await import('sharp')).default;
    return sharpFactory;
};

// The picture for a listing's text alert: the cover photo itself when it is a
// public https JPEG/PNG/GIF of at most MMS_TARGET_BYTES; otherwise an
// ~800 px wide JPEG copy under that size, uploaded once to S3
// (sms-media/<listing>-<photo hash>.jpg). null = send the text without a
// picture (no photo, or the photo could not be read). Never throws.
export const prepareMmsImage = async (propertyId: string, photoUrl: string): Promise<string | null> => {
    if (!/^https?:\/\//i.test(photoUrl)) return null;
    try {
        const response = await axios.get<ArrayBuffer>(photoUrl, {
            responseType: 'arraybuffer',
            timeout: 60_000,
            maxContentLength: MAX_DOWNLOAD_BYTES,
            maxRedirects: 3,
        });
        const original = Buffer.from(response.data);
        const sharp = await loadSharp();
        const { format } = await sharp(original).metadata();

        if (
            /^https:\/\//i.test(photoUrl) &&
            original.length <= MMS_TARGET_BYTES &&
            MMS_SAFE_FORMATS.has(String(format))
        ) {
            return photoUrl;
        }

        let resized: Buffer | undefined;
        for (const quality of [80, 65, 50, 35]) {
            const output = await sharp(original, { failOn: 'none' })
                .autoOrient()
                .resize({ width: MMS_WIDTH, withoutEnlargement: true })
                .flatten({ background: '#ffffff' })
                .jpeg({ quality, mozjpeg: true })
                .toBuffer();
            resized = output;
            if (output.length <= MMS_TARGET_BYTES) break;
        }
        if (!resized) return null;

        const photoHash = crypto.createHash('sha1').update(photoUrl).digest('hex').slice(0, 12);
        return await uploadToS3({
            file: { buffer: resized, mimetype: 'image/jpeg' },
            fileName: `sms-media/${propertyId}-${photoHash}.jpg`,
        });
    } catch (error) {
        console.error(`Could not prepare the text-alert picture for listing ${propertyId} (${photoUrl}):`, error);
        return null;
    }
};
