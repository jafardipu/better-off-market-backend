import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import { NextFunction, Request, Response } from 'express';
import httpStatus from 'http-status';
import multer from 'multer';
import AppError from '../../error/AppError';
import {
    MAX_PROPERTY_DOCUMENTS,
    MAX_PROPERTY_FILE_SIZE_MB,
    MAX_PROPERTY_PHOTOS,
    MAX_PROPERTY_PHOTOS_MESSAGE,
} from './properties.constants';

// Listing uploads go to temp files, not memory: up to 100 photos of up to
// 100 MB each would not fit in RAM. properties.upload.middleware streams them
// to S3 (uploadToS3 reads file.path), and they are deleted when the response
// ends, whether it succeeded or not.
const uploadDir = path.join(os.tmpdir(), 'bom-property-uploads');

const upload = multer({
    storage: multer.diskStorage({
        destination: (req, file, cb) => {
            fs.mkdir(uploadDir, { recursive: true }, (err) => cb(err, uploadDir));
        },
        filename: (req, file, cb) => cb(null, crypto.randomUUID()),
    }),
    limits: {
        fileSize: MAX_PROPERTY_FILE_SIZE_MB * 1024 * 1024,
        files: MAX_PROPERTY_PHOTOS + MAX_PROPERTY_DOCUMENTS,
    },
});

const fieldsMiddleware = upload.fields([
    { name: 'photos', maxCount: MAX_PROPERTY_PHOTOS },
    { name: 'documents', maxCount: MAX_PROPERTY_DOCUMENTS },
]);

// The message is what the website shows in its toast.
const toUploadError = (err: unknown) => {
    if (!(err instanceof multer.MulterError)) return err;

    switch (err.code) {
        case 'LIMIT_FILE_SIZE':
            return new AppError(
                httpStatus.BAD_REQUEST,
                `Each file must be ${MAX_PROPERTY_FILE_SIZE_MB} MB or smaller`,
            );
        case 'LIMIT_UNEXPECTED_FILE':
            if (err.field === 'photos') {
                return new AppError(httpStatus.BAD_REQUEST, MAX_PROPERTY_PHOTOS_MESSAGE);
            }
            if (err.field === 'documents') {
                return new AppError(
                    httpStatus.BAD_REQUEST,
                    `A listing can have at most ${MAX_PROPERTY_DOCUMENTS} documents per upload`,
                );
            }
            return new AppError(
                httpStatus.BAD_REQUEST,
                `Unexpected file field "${err.field}"`,
            );
        case 'LIMIT_FILE_COUNT':
            return new AppError(
                httpStatus.BAD_REQUEST,
                `Too many files: at most ${MAX_PROPERTY_PHOTOS} photos and ${MAX_PROPERTY_DOCUMENTS} documents per request`,
            );
        default:
            return new AppError(httpStatus.BAD_REQUEST, err.message);
    }
};

const removeTempFiles = (req: Request) => {
    const files = req.files as Record<string, Express.Multer.File[]> | undefined;
    Object.values(files ?? {})
        .flat()
        .forEach((file) => {
            if (file?.path) fs.unlink(file.path, () => undefined);
        });
};

const propertyUploadFields = (req: Request, res: Response, next: NextFunction) => {
    // 'close' fires after success, errors and client aborts alike. On its own
    // errors multer deletes what it already wrote.
    res.once('close', () => removeTempFiles(req));
    fieldsMiddleware(req, res, (err?: unknown) => next(err ? toUploadError(err) : undefined));
};

export default propertyUploadFields;
