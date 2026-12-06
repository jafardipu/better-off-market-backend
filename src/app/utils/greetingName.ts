// First name for email greetings ("Hello Jane," not "Hello Jane Smith,").
// Users have a single `name` field, so this is its first word; returns
// `fallback` when the name is empty. Only for the greeting line: names shown
// elsewhere in an email (deal summary, sender, etc.) stay full.
export const greetingName = (name: string | null | undefined, fallback = 'there') =>
    name?.trim().split(/\s+/)[0] || fallback;
