"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.messages = exports.NOTIFICATION_TYPE = void 0;
// Machine-readable notification categories. Older notifications have no type.
exports.NOTIFICATION_TYPE = {
    property_under_contract: 'PROPERTY_UNDER_CONTRACT',
};
exports.messages = {
    booking: 'You have successfully booked a table',
    bookingForOwner: 'An user booked a table',
    cancelled: 'Your Booking has been cancelled',
    payment: 'You have received a payment from the admin. Please check your payment history page for details.',
};
