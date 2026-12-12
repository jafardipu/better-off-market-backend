import { Model } from 'mongoose';

export interface IGetInTouch {
    counties: string[];
    propertyTypes: string[];
    email: string;
    firstName?: string;
    manageToken?: string;
    // Text alerts (optional). The consent fields are the legal record of the
    // opt-in; they are set whenever the phone is newly set or changed.
    phone?: string;
    smsConsentAt?: Date;
    smsConsentIp?: string;
    // Replied STOP (or Twilio refused with 21610): no texts until START.
    smsOptedOutAt?: Date;
    isDeleted: boolean;
}

export interface IGetInTouchModel extends Model<IGetInTouch> {
    isEmailExist(email: string): Promise<IGetInTouch>;
}