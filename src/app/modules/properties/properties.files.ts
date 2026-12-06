import httpStatus from 'http-status';
import AppError from '../../error/AppError';
import config from '../../config';
import { deleteManyFromS3 } from '../../utils/s3';
import { IDocument } from './properties.interface';

export type PhotoOrderEntry =
    | { type: 'url'; url: string }
    | { type: 'file'; index: number };

import {
    MAX_PROPERTY_PHOTOS,
    MAX_PROPERTY_PHOTOS_MESSAGE,
    MIN_PROPERTY_PHOTOS,
} from './properties.constants';

export const resolvePhotoOrder = (
    photoOrder: unknown,
    uploadedUrls: string[],
    existingUrls?: string[],
): string[] => {
    if (!Array.isArray(photoOrder)) {
        throw new AppError(httpStatus.BAD_REQUEST, 'photoOrder must be an array');
    }

    const ownedUrls = new Set(existingUrls ?? []);
    const photos: string[] = [];

    photoOrder.forEach((item, position) => {
        const entry = item as Partial<PhotoOrderEntry> | null;
        if (!entry || typeof entry !== 'object') {
            throw new AppError(
                httpStatus.BAD_REQUEST,
                `Invalid photoOrder item at position ${position}`,
            );
        }

        if (entry.type === 'url') {
            const url = typeof entry.url === 'string' ? entry.url.trim() : '';
            if (!url) {
                throw new AppError(
                    httpStatus.BAD_REQUEST,
                    `photoOrder url is missing at position ${position}`,
                );
            }
            if (existingUrls && !ownedUrls.has(url)) {
                throw new AppError(
                    httpStatus.BAD_REQUEST,
                    'photoOrder contains a photo URL that does not belong to this property',
                );
            }
            photos.push(url);
            return;
        }

        if (entry.type === 'file') {
            const index = entry.index;
            if (
                typeof index !== 'number' ||
                !Number.isInteger(index) ||
                index < 0 ||
                index >= uploadedUrls.length ||
                !uploadedUrls[index]
            ) {
                throw new AppError(
                    httpStatus.BAD_REQUEST,
                    `Invalid photo file index at position ${position}`,
                );
            }
            photos.push(uploadedUrls[index]);
            return;
        }

        throw new AppError(
            httpStatus.BAD_REQUEST,
            `Invalid photoOrder type at position ${position}`,
        );
    });

    if (photos.length < MIN_PROPERTY_PHOTOS) {
        throw new AppError(
            httpStatus.BAD_REQUEST,
            'Minimum 5 high-res photos required',
        );
    }

    if (photos.length > MAX_PROPERTY_PHOTOS) {
        throw new AppError(httpStatus.BAD_REQUEST, MAX_PROPERTY_PHOTOS_MESSAGE);
    }

    return photos;
};

export const isUrlList = (value: unknown): value is string[] =>
    Array.isArray(value) && value.every((item) => typeof item === 'string');

// ---- Document public names ----
// `documentNames[i]` names the existing document `documents[i]` (a URL);
// `uploadedDocumentNames[i]` names the i-th uploaded "documents" file. Both
// arrays are optional (older clients don't send them); a missing array, a
// missing index or "" means the stored name / the file's original name.

export const MAX_DOCUMENT_NAME_LENGTH = 100;

export type DocumentNames = {
    existing?: (string | undefined)[];
    uploaded?: (string | undefined)[];
};

const parseNameList = (value: unknown, field: string) => {
    if (value === undefined || value === null) return undefined;
    if (!Array.isArray(value)) {
        throw new AppError(httpStatus.BAD_REQUEST, `${field} must be an array of strings`);
    }

    return value.map((item, index) => {
        if (item === undefined || item === null) return undefined;
        if (typeof item !== 'string') {
            throw new AppError(
                httpStatus.BAD_REQUEST,
                `Document name at position ${index + 1} must be text`,
            );
        }
        // Strip HTML tags and any stray angle brackets, then trim.
        const name = item.replace(/<[^>]*>/g, '').replace(/[<>]/g, '').trim();
        if (name.length > MAX_DOCUMENT_NAME_LENGTH) {
            throw new AppError(
                httpStatus.BAD_REQUEST,
                `Document name at position ${index + 1} must be ${MAX_DOCUMENT_NAME_LENGTH} characters or fewer`,
            );
        }
        return name || undefined;
    });
};

// Reads and validates both arrays and removes them from the body (they are
// not Property fields). Call before uploading anything.
export const takeDocumentNames = (body: Record<string, unknown> | undefined): DocumentNames => {
    if (!body) return {};
    const names: DocumentNames = {
        existing: parseNameList(body.documentNames, 'documentNames'),
        uploaded: parseNameList(body.uploadedDocumentNames, 'uploadedDocumentNames'),
    };
    delete body.documentNames;
    delete body.uploadedDocumentNames;
    return names;
};

// Keeps each listed document's stored fields (incl. _id) and applies its new
// public name, if one was given.
export const resolveKeptDocuments = (
    urls: string[],
    existingDocuments: IDocument[],
    names?: DocumentNames['existing'],
): IDocument[] => {
    const byUrl = new Map(existingDocuments.map((document) => [document.url, document]));

    return urls.map((url, index) => {
        const document = byUrl.get(url) as (IDocument & { _id?: unknown }) | undefined;
        if (!document) {
            throw new AppError(
                httpStatus.BAD_REQUEST,
                'documents contains a URL that does not belong to this property',
            );
        }

        return {
            ...(document._id ? { _id: document._id } : {}),
            name: names?.[index] || document.name,
            size: document.size,
            updated: document.updated,
            url: document.url,
        };
    });
};

export const urlsRemovedFrom = (previous: string[], next: string[]): string[] => {
    const kept = new Set(next);
    return previous.filter((url) => !kept.has(url));
};

const toS3Key = (url: string): string | null => {
    const base = config.aws.s3BaseUrl?.replace(/\/$/, '');
    if (!base || !url.startsWith(`${base}/`)) return null;

    const key = url.slice(base.length + 1).split('?')[0];
    if (!key) return null;

    try {
        return decodeURIComponent(key);
    } catch {
        return key;
    }
};

export const deleteRemovedPropertyFiles = async (urls: string[]) => {
    const keys = [...new Set(urls.map(toS3Key).filter((key): key is string => Boolean(key)))];
    if (!keys.length) return;

    try {
        await deleteManyFromS3(keys);
    } catch (error) {
        console.error('Failed to delete removed property files:', error);
    }
};
