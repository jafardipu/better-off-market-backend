
import { model, Schema } from 'mongoose';
import { IGetInTouch, IGetInTouchModel, } from './getInTouch.interface';
import { US_PHONE_MESSAGE, US_PHONE_REGEX } from '../sms/sms.constants';

const getInTouchSchema = new Schema<IGetInTouch>(
  {
    counties: { type: [String], required: true },
    propertyTypes: { type: [String], required: true },
    email: { type: String, required: true, unique: true, trim: true, lowercase: true },
    // Optional in the schema: subscribers from before this field have none.
    // New subscribes require it (getInTouch.validation).
    firstName: { type: String, trim: true, maxlength: 50, default: '' },
    // Credential for the public manage/unsubscribe link. Sparse: older rows get
    // one lazily (ensureManageToken) the first time they need it. Hidden from
    // queries unless selected ('+manageToken'), so admin lists never show it.
    manageToken: { type: String, unique: true, sparse: true, index: true, select: false },
    // Text alerts (modules/sms): US number in E.164, absent = email only.
    // Indexed for STOP/START replies, which match on the phone.
    phone: { type: String, trim: true, match: [US_PHONE_REGEX, US_PHONE_MESSAGE], index: true },
    smsConsentAt: { type: Date },
    smsConsentIp: { type: String },
    smsOptedOutAt: { type: Date },
    // true = unsubscribed (hidden by the hooks below, never alerted).
    isDeleted: { type: 'boolean', default: false },
  },
  {
    timestamps: true,
  }
);

// Unsubscribed rows are hidden unless a find() opts out (admin list only):
//   GetInTouch.find(...).setOptions({ includeDeleted: true })
// The option is removed before the query runs, so it never reaches MongoDB.
getInTouchSchema.pre('find', function (next) {
  const options = this.getOptions() as Record<string, unknown>;
  if (options.includeDeleted) delete options.includeDeleted;
  else this.where({ isDeleted: false });
  next();
});

getInTouchSchema.pre('findOne', function (next) {
  this.where({ isDeleted: false });
  next();
});

getInTouchSchema.pre('aggregate', function (next) {
  this.pipeline().unshift({ $match: { isDeleted: { $ne: true } } });
  next();
});

getInTouchSchema.statics.isEmailExist = async function (email: string) {
  return await this.findOne({ email });
}


const GetInTouch = model<IGetInTouch, IGetInTouchModel>(
  'GetInTouch',
  getInTouchSchema
);
export default GetInTouch;