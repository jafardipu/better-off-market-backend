"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const fs_1 = __importDefault(require("fs"));
const os_1 = __importDefault(require("os"));
const path_1 = __importDefault(require("path"));
const crypto_1 = __importDefault(require("crypto"));
const http_status_1 = __importDefault(require("http-status"));
const multer_1 = __importDefault(require("multer"));
const AppError_1 = __importDefault(require("../../error/AppError"));
const properties_constants_1 = require("./properties.constants");
// Listing uploads go to temp files, not memory: up to 100 photos of up to
// 100 MB each would not fit in RAM. properties.upload.middleware streams them
// to S3 (uploadToS3 reads file.path), and they are deleted when the response
// ends, whether it succeeded or not.
const uploadDir = path_1.default.join(os_1.default.tmpdir(), 'bom-property-uploads');
const upload = (0, multer_1.default)({
    storage: multer_1.default.diskStorage({
        destination: (req, file, cb) => {
            fs_1.default.mkdir(uploadDir, { recursive: true }, (err) => cb(err, uploadDir));
        },
        filename: (req, file, cb) => cb(null, crypto_1.default.randomUUID()),
    }),
    limits: {
        fileSize: properties_constants_1.MAX_PROPERTY_FILE_SIZE_MB * 1024 * 1024,
        files: properties_constants_1.MAX_PROPERTY_PHOTOS + properties_constants_1.MAX_PROPERTY_DOCUMENTS,
    },
});
const fieldsMiddleware = upload.fields([
    { name: 'photos', maxCount: properties_constants_1.MAX_PROPERTY_PHOTOS },
    { name: 'documents', maxCount: properties_constants_1.MAX_PROPERTY_DOCUMENTS },
]);
// The message is what the website shows in its toast.
const toUploadError = (err) => {
    if (!(err instanceof multer_1.default.MulterError))
        return err;
    switch (err.code) {
        case 'LIMIT_FILE_SIZE':
            return new AppError_1.default(http_status_1.default.BAD_REQUEST, `Each file must be ${properties_constants_1.MAX_PROPERTY_FILE_SIZE_MB} MB or smaller`);
        case 'LIMIT_UNEXPECTED_FILE':
            if (err.field === 'photos') {
                return new AppError_1.default(http_status_1.default.BAD_REQUEST, properties_constants_1.MAX_PROPERTY_PHOTOS_MESSAGE);
            }
            if (err.field === 'documents') {
                return new AppError_1.default(http_status_1.default.BAD_REQUEST, `A listing can have at most ${properties_constants_1.MAX_PROPERTY_DOCUMENTS} documents per upload`);
            }
            return new AppError_1.default(http_status_1.default.BAD_REQUEST, `Unexpected file field "${err.field}"`);
        case 'LIMIT_FILE_COUNT':
            return new AppError_1.default(http_status_1.default.BAD_REQUEST, `Too many files: at most ${properties_constants_1.MAX_PROPERTY_PHOTOS} photos and ${properties_constants_1.MAX_PROPERTY_DOCUMENTS} documents per request`);
        default:
            return new AppError_1.default(http_status_1.default.BAD_REQUEST, err.message);
    }
};
const removeTempFiles = (req) => {
    const files = req.files;
    Object.values(files !== null && files !== void 0 ? files : {})
        .flat()
        .forEach((file) => {
        if (file === null || file === void 0 ? void 0 : file.path)
            fs_1.default.unlink(file.path, () => undefined);
    });
};
const propertyUploadFields = (req, res, next) => {
    // 'close' fires after success, errors and client aborts alike. On its own
    // errors multer deletes what it already wrote.
    res.once('close', () => removeTempFiles(req));
    fieldsMiddleware(req, res, (err) => next(err ? toUploadError(err) : undefined));
};
exports.default = propertyUploadFields;
