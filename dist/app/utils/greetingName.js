"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.greetingName = void 0;
// First name for email greetings ("Hello Jane," not "Hello Jane Smith,").
// Users have a single `name` field, so this is its first word; returns
// `fallback` when the name is empty. Only for the greeting line: names shown
// elsewhere in an email (deal summary, sender, etc.) stay full.
const greetingName = (name, fallback = 'there') => (name === null || name === void 0 ? void 0 : name.trim().split(/\s+/)[0]) || fallback;
exports.greetingName = greetingName;
