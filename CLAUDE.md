# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Backend for BetterOffMarket, a real-estate marketplace. Sellers list properties, buyers make and counter offers, and the seller then submits contract details for the deal (the PDF agreement / e-signing flow is switched off; see "Core business flow"). It is an Express + TypeScript + Mongoose REST API (all routes under `/api/v1`) with a Socket.IO chat server. The `praying-backend` name in `package.json` is left over from a template.

## Commands

| Task | Command | Notes |
|---|---|---|
| Install | `npm install` | Required first: `npx tsc`/`eslint` fall back to unrelated npx downloads when `node_modules` is missing |
| Dev server | `npm run dev` | ts-node-dev with `--transpile-only`, so type errors do **not** stop it. Crashes at boot on Node 26 (seen locally): `jsonwebtoken` → `jwa` → `buffer-equal-constant-time` uses the removed `SlowBuffer`; use Node 22 LTS |
| Type-check | `npx tsc --noEmit` | Clean. The only error you may see is a missing-module error for `firebase.json` when that gitignored file isn't present. `tsconfig` targets `es6` with no `lib`, so ES2022+ APIs such as `Array.prototype.at` fail the server build even if local `@types/node` declares them; avoid them. Mongoose filters that mix `$expr` with field conditions need `as FilterQuery<IProperty>` |
| Build | `npm run build` | `tsc` → `dist/`. Exits non-zero (but still emits) when `firebase.json` is missing |
| Run build | `npm run start:prod` | `node dist/server.js`. `npm start` is only `tsc --watch` and does **not** start the server |
| Seed | `npm run seed` | Runs `defaultTask()` and exits |
| Buyer activity backfill | `npm run backfill:buyer-activity` | Safe to re-run (`$min` upserts only; never clears or moves a date later). `-- --dry-run` prints the per-field counts without writing. After a build: `node dist/scripts/backfillBuyerActivity.js` |
| Trim property addresses | `npm run trim:property-addresses` | One-time cleanup (the schema now trims `streetAddress`/`state`/`city`/`zipCode`/`county`). Raw collection, so soft-deleted listings are included and `updatedAt` isn't touched; only strings with extra whitespace match, so it's safe to re-run. `-- --dry-run` prints the counts |
| Recount property offers | `npm run recount:property-offers` | Recomputes the stored `Property.totalOffers` (offers not withdrawn and not deleted) for every listing, soft-deleted ones included; writes only drifted counts without touching `updatedAt`. Safe to re-run. `-- --dry-run` lists the changes |
| Fix offer turn data | `npm run fix:offer-last-action-by` | Sets `lastActionBy` on open (pending/countered) offers to the latest `history[].madeBy`; conditional writes, safe to re-run, `updatedAt` untouched. `-- --dry-run` lists the offers |
| Clean street addresses | `npm run clean:street-addresses` | One-time: cuts city/state/ZIP/country pieces out of `streetAddress` ("123 Cedar Gate Dr, Cincinnati, OH 45249" → "123 Cedar Gate Dr"; "Apt 4" kept). Same rule as the API check. Includes soft-deleted listings, `updatedAt` untouched, conditional writes; safe to re-run. `-- --dry-run` prints before/after |
| Orphan buyer activity report | `npm run report:orphan-buyer-activity` | Read-only. BuyerActivity docs whose `buyer` has no `users` doc (dashboard "Buyer account removed"): counts, date range, field sets, and whether the ids appear in favorites/offers/messages/chats |
| Delete orphan buyer activity | `npm run delete:orphan-buyer-activity` | Prints what it would delete; deletes only with `-- --confirm`. Soft-deleted users have a `users` doc, so their activity is kept |
| Clear zero component ages | `npm run clear:zero-component-ages` | **One-time, before the new web frontend goes live**: `$unset`s `roofAge`/`heatingAge`/`coolingAge`/`waterHeatingAge` where 0 (the old form saved a blank age as 0). Afterwards 0 means "New", so a real run writes a marker (`migrations._id = "clear-zero-component-ages"`) and a second real run refuses without `--force`. Includes soft-deleted listings, `updatedAt` untouched. `-- --dry-run` lists listings and per-field counts |
| Lost price drops | `npm run fix:lost-price-drops` | Without args: read-only list of listings whose price-alert history shows a lower current price but that don't show as reduced. `-- --set <id>=<old price> [--set …]` sets `oldListingPrice` (must be above the current price) + `priceDroppedAt` (alert date, else `updatedAt`) and checks the price-dropped rules; add `--dry-run` to preview. Conditional on the price read, `updatedAt` untouched |
| Scaffold module | `npm run generate` | Interactive: asks for the parent path (`src/app/modules`) and the module name. The generated service imports `../../builder/QueryBuilder`; change it to `../../class/builder/QueryBuilder` |
| Lint | `ESLINT_USE_FLAT_CONFIG=false npx eslint --ext .ts src` | `npm run lint:check` is broken: ESLint 8.57 prefers `eslint.config.mjs`, which imports packages that are not installed (`globals`, `typescript-eslint`). Forcing the legacy `.eslintrc` works; about 35 errors already exist |

- **Data scripts** (`src/scripts/*`, the `npm run` rows above) connect with `config.database_url` and exit if it's unset. dotenv doesn't override variables already in the shell, so `DATABASE_URL=<url> npm run <script>` aims one at a specific database (the local `.env` may not have `DATABASE_URL` at all). They use raw `Model.collection` access, so soft-delete hooks don't apply and `updatedAt` isn't touched; anything that writes has a dry-run mode (`--dry-run`, or for the delete script the default with `--confirm` to write). Never import one script from another: each runs on import.
- There are no tests (`npm test` is a stub), so there is no single-test command. No git hooks are active: `prepare` runs `husky`, but the repo has no `.husky/` directory.
- Prettier settings: single quotes, semicolons, `arrowParens: avoid`. `npm run prettier:check` actually rewrites files (`--write`).
- `dist/` is build output and gitignored (it used to be committed, which made `git pull` on the VPS fail on files the VPS had built itself). Deploy = `git pull` → `npm install` if needed → `npm run build` → restart. Never edit it by hand; a local `dist/` may hold stale output from deleted modules.

## Runtime requirements

- **`.env` at the repo root** (keys listed in `.env.example`). All env access goes through `src/app/config/index.ts`.
  - `ADMIN_DASHBOARD_URL` is the base URL for links in emails to admins (`/property-contracts?contractId=…`, `/listings/:id`). Config trims its trailing slash and has **no fallback**; `server.ts` warns at startup when it's missing. Admin emails must never link with `CLIENT_URL` (the user website); buyer and seller emails do.
- **`src/app/firebase/firebase.json`** (gitignored). `src/app/utils/firebase.ts` initializes firebase-admin when imported, so the server crashes at boot if this file is missing.
- **MongoDB with transaction support** (a replica set or Atlas). `acceptOffer` and FAQ reorder use sessions.
- **Start from the repo root.** The PDF templates (`offer_agreement.pdf`, `ohio_property_agreement.pdf`, `kentuncky_property_agreement.pdf`) are loaded via `process.cwd()`.
- **Startup order** (`src/server.ts`): connect Mongo → `defaultTask()` → Socket.IO on `SOCKET_PORT` → HTTP on `PORT`/`IP`.
  - `defaultTask()` creates a default admin user and a `Contents` doc if missing, and runs one-time data backfills.
  - Because `defaultTask()` runs on every boot, any migration added there must be idempotent.

## Architecture

### Module pattern
- **Location:** each feature lives in `src/app/modules/<name>/` as `.route`, `.controller`, `.service`, `.validation`, `.models` (sometimes `.model`), `.interface`, `.constants` and `.utils`. Routers are registered in `src/app/routes/index.ts`; `dashboard` lives outside `modules/`.
- **Filenames are inconsistent** (`otp.routes.ts`, `notificaiton.route.ts`, `.model.ts` vs `.models.ts`), so check the real name before importing.
- **Controllers:** wrap in `catchAsync` and reply with `sendResponse(res, { statusCode, success, message, data, meta })`.
- **Errors:** services throw `AppError(httpStatus.X, msg)`. `middleware/globalErrorhandler.ts` normalizes Zod, Mongoose validation/cast/duplicate-key and Multer errors into `{ success: false, message, errorSources }`.
- **List endpoints:** build the query with `new QueryBuilder(Model.find(), req.query).search(fields).filter().sort().paginate().fields()`, then return `{ data, meta }` using `countTotal()`. Preferred controller style passes `data: result.data, meta: result.meta`; some older controllers nest the whole object under `data`.
- **Validation:** `validateRequest(schema)` parses only `{ body, files, file, cookies }`. Schemas must therefore be `z.object({ body: z.object({...}) })`, and params and query are never validated.
- **Soft delete:** models carry `isDeleted` plus `pre('find' | 'findOne' | 'aggregate')` hooks that hide deleted docs. "Delete" means setting `isDeleted: true`. `countDocuments` is not covered by these hooks. `QueryBuilder.countTotal` counts with `countDocuments` on the filter, so `meta.total` includes deleted docs unless the base `find()` filter names `isDeleted` explicitly. **Property** hooks have an opt-out for admin views: `.setOptions({ includeDeleted: true })` (or `.option({ includeDeleted: true })` on an aggregate); the hook strips it before the query runs. Property deletes record `deletedAt` and `deletedBy` (`'seller'`/`'admin'`) and keep `status`. `GET /properties/dashboard?status=Deleted` lists deleted listings (sorted `-deletedAt,-updatedAt`), `statusCounts.Deleted` is on every tab, and `GET /properties/:id` (with `optionalAuth`) returns deleted listings only to admin roles.

### Auth
- **Mechanism:** `auth(...roles)` reads `Authorization: Bearer <jwt>` and sets `req.user` (`{ userId, role, ... }`). `optionalAuth()` sets `req.user` only for a valid token and never rejects (used by `PATCH /properties/increase-views/:id`).
- **Roles** (`USER_ROLE`): `user`, `admin`, `sub_admin`, `super_admin`.
- **No hierarchy:** `auth(USER_ROLE.admin)` rejects `super_admin`, so list every role you allow. `auth()` with no arguments rejects everyone.
- **Refresh-token cookie:** `POST /auth/login` sets the httpOnly `refreshToken` cookie, and `POST /auth/refresh-token` reads only that cookie.
  - `POST /auth/logout` (no auth) clears it.
  - Set and clear share `refreshTokenCookieOptions()` in `auth.utils.ts`: `httpOnly`, `path: '/'`, and `secure` + `sameSite: 'none'` in production.
  - `COOKIE_DOMAIN` (e.g. `.betteroffmarket.com`) sets `domain`, so sibling subdomains (admin dashboard, website) receive the cookie; unset means a host-only cookie.
  - Login adds `maxAge` (1 year). Never pass `maxAge` to `clearCookie`: Express 4 would re-set the cookie.
  - **Known issues:** an expired or invalid refresh token returns 500 (JWT errors aren't mapped to 401), and `auth()` doesn't `await` `User.IsUserExistId`, so a deleted user's still-valid token passes. User documents' `toJSON` drops `password` and `verification.otp` (they used to leak wherever a user was populated, e.g. the seller on the public `GET /properties/:id`, and in the login response); `.lean()`/aggregate results aren't covered, so project user fields there.

### Multipart uploads
Middleware order matters:

1. `upload.fields(...)`: multer `memoryStorage`, except property create/update, which use `properties.multer.ts` (disk storage in the OS temp dir, streamed to S3 by `uploadToS3` via `file.path`, temp files deleted on response `close`). Listings allow 5–100 photos (`MAX_PROPERTY_PHOTOS`), 10 documents, 100 MB per file; the over-limit check runs before any S3 upload. The HTTP server's `requestTimeout` is 60 min for these uploads
2. `parseData()`: the JSON payload arrives as a form field named `data` and replaces `req.body`
3. A module upload middleware (`properties.upload.middleware.ts`, `offer.upload.middleware.ts`): pushes buffers to S3 via `utils/s3.ts` and writes the resulting **URLs** into `req.body`
4. `validateRequest`: Zod sees URLs, not files
5. The controller

Further details:
- Property photos are ordered by a `photoOrder` array of `{type:'url',url}` / `{type:'file',index}` entries. This array also decides which existing photos are kept; dropped ones are deleted from S3 (`properties.files.ts`).
- Property documents: `documents[].name` is the public name buyers see. The `data` JSON may carry `documentNames` (by index of the kept-URL list `documents`) and `uploadedDocumentNames` (by index of the uploaded `documents` files); both optional, `""`/missing = stored name or original file name. `takeDocumentNames` (`properties.files.ts`) strips HTML, trims, caps at 100 chars (400 otherwise) and removes both keys from the body before any S3 upload. Kept documents keep their `_id`, size and URL.
- S3 is an S3-compatible endpoint (`S3_API`). Public URLs are `${S3_BASE_URL}/${key}`.
- `middleware/fileUpload.ts` (disk storage) is legacy.

### Core business flow
- **Contracts / e-signing are OFF (attorney advice, possibly temporary).** The old code is commented out, not deleted, under the marker `// OLD FLOW (contracts / e-signing) — disabled for now on attorney advice.`; its replacement sits next to it under `// NEW FLOW: …`. Restoring means uncommenting. Never delete the commented code, the `Agreement` model or its fields. `grep -rn "OLD FLOW" src` lists every switch-off point (accept flow in `offer.service.ts`, agreement route registration in `routes/index.ts`).
- **Property status** (`STATUS` in `properties.constants.ts`): `Pending` on create → admin approves to `Active` (or `Rejected`) → `Under Contract` only when the seller submits contract details (`POST /property-contracts`) → `Sold`, set by the seller with `PATCH /properties/:id` while Under Contract. The constant key is spelled `STATUS.under_contact`.
- **`PATCH /properties/:id` permissions** (`updateProperty`): role `user` may edit only their own listing (403 otherwise) and follows the seller status rules (no Under Contract here; Sold only from Under Contract). Admin roles (`admin`/`super_admin`/`sub_admin`) may edit any listing in two ways: (a) a body with ONLY `status` (dashboard status action): only Active → Under Contract, Under Contract → Active, Under Contract → Sold (same status or anything else is 400); (b) any other body (dashboard Edit listing form, same multipart format as the seller site): a full edit where `status` is dropped, so it never changes status. Nobody can write `seller`, `approvedDate`, `isDeleted`, the `total*` counters, timestamps, `oldListingPrice` or `priceDroppedAt` through this endpoint (`PROTECTED_PROPERTY_FIELDS`). An admin's Under Contract does **not** create a `PropertyContract` record. A status change is a conditional update on the old status (409 if it changed meanwhile). Status changes have no notifications; only a price change notifies: the area subscribers (`GetInTouch`, email) and every user who saved the listing (`Favorite`, not the seller, not blocked/deleted users; email + Notification + push via `properties.priceAlert.ts`, fire-and-forget, listing must be Active/Under Contract after the update). The change is detected by comparing the DB price with the new one, never from the client's `oldListingPrice`. A saver whose latest alert for that listing in the past hour had the same price is skipped (checked on `Notification.type = 'saved_property_price_change'` + `metadata`).
- **Price drops** (web badge/strikethrough, `GET /properties/price-dropped`: `oldListingPrice > listingPrice`, Active/Under Contract, not deleted, every property type, sorted `-priceDroppedAt,-updatedAt`; `status`/`isDeleted`/`sort` query params are ignored): `oldListingPrice`/`priceDroppedAt` are server-kept, whatever any client sends. In `updateProperty`, a lower price sets `oldListingPrice` = the saved price before the change (so a second drop shows only the latest step) and `priceDroppedAt` = now; a price at or above `oldListingPrice` `$unset`s both; a raise still below it keeps the drop. A price change is a conditional update on the read price (409 if it changed meanwhile). Create strips both fields. There is no price history: the only record of earlier prices is the saved-listing alert (`Notification` `saved_property_price_change`, `metadata.newPrice`, since 2026-12-06).
- **Street field holds only the street:** create and update reject a `streetAddress` whose comma-separated pieces after the first include the city, state, ZIP or country (`properties.address.ts`, a port of the website's `formatListingAddress.ts`; keep the two identical). On update the check runs only when `streetAddress` is sent, using stored city/state/ZIP for parts not sent.
- **Major Components ages** (`roofAge`, `heatingAge`, `coolingAge`, `waterHeatingAge`; `properties.ages.ts`): missing/`null` = not given (show nothing), `0` = "New", `n` = years old ("1 year old", "n years old"). Create/update accept `null`/`""` or a whole number ≥ 0 (numeric strings too). On update a `null` age is `$unset` (`takeClearedComponentAges`, applied in the service because `validateRequest` doesn't replace the body); on create it's dropped, so the model default stores `null`. Mongoose docs return `null` for a missing age; `.lean()` results omit it. The backend itself never displays ages (no email/PDF uses them).
- **Known gap:** the seller rules don't block Pending/Rejected → Active, so a seller can bypass approval through this endpoint.
- **Offers:** status goes `pending` ↔ `countered`; the latest terms live in `currentTerms`. Every action (counter/accept/reject/withdraw/edit/delete) gets the caller's side from `resolveOfferParty` (`offer.party.ts`): seller if the caller's id equals the offer's seller, else buyer if it equals the buyer, else 403. Never from the account role (one account buys and sells). Turn refusals are logged with `logTurnRefusal`. A counter is a conditional update on `status` + `lastActionBy` + `currentRound` (409 if it changed meanwhile). `accepted`, `rejected` and `withdrawn` are terminal (`CLOSED_OFFER_STATUSES`).
- **Withdraw** (`PATCH /offers/:id/withdraw`): allowed on any open offer (`pending` or `countered`), but only by the party who made the latest terms (`lastActionBy`). So a seller withdraws their own counter and a buyer their offer or counter. It sets the offer and its last `history` entry to `withdrawn` (closing the negotiation; the buyer may make a new offer). It is a conditional update on `status` + `lastActionBy`, so 409 if the other party acted meanwhile. The other party gets a notification plus an "An offer was withdrawn" email.
- **Accept (current flow):** `acceptOffer` only marks the offer accepted, then notifies the buyer ("Congratulations! You've Reached an Agreement!") and, when the buyer clicked Accept, the seller (link `?contractDetails=1` opens the contract-details pop-up). It does not touch the property status.
  - **Accept email:** on every accept, both buyer and seller also get a "Congratulations! You've Reached an Agreement on <street>, <city>" email.
    - It is built by `buildOfferAcceptedEmail` in `offer.utils.ts` from the template `public/view/offer_accepted.html`.
    - It contains a deal summary, every accepted `currentTerms` field (notes excluded), next steps, and a disclaimer that it is not a purchase agreement.
    - The seller's button carries `?contractDetails=1` only when the buyer accepted.
  - **Who can accept:** only the buyer or seller (403 otherwise), and only terms the other party made (`lastActionBy` must differ, else 400). These are the same rules as reject.
- **Contract details** (`propertyContract` module): one record per submission. From an accepted offer (`offerId`) it links `offer` + `buyer`, sets `offer.isContractDetailsSubmitted`, and is allowed even if the property is already Under Contract. The seller must answer `buyerContactSource` and certify.
- **Buyer activity** (`buyerActivity` module): one doc per buyer + property with the FIRST time of view, save, RSVP, message-to-seller, offer and counter. Written only via `recordBuyerActivity` (`$min` upsert, never throws, fire-and-forget). It records only for an existing, non-deleted account with role `user` (`isTrackableBuyer`; the backfill applies the same rule), since `optionalAuth`/`auth` only verify the JWT. The admin list returns `buyerId` next to `buyer` (`null` when the users doc is missing). Never store `null` in those date fields: `null` sorts below dates, so `$min` could never set them.
  - **Messages:** with `propertyInfo` → `recordBuyerMessagedSeller` (that listing, only if the receiver is its seller). Without a listing (chat opened from Messages, a profile, or an old "Message Seller" link) → `recordBuyerMessagedSellerWithoutListing`: credited on every listing the receiver sells where the sender already has a BuyerActivity doc or an offer (deleted offers count). The backfill applies the same rule to old messages, using the first message at or after the earliest activity on that listing, and skips the automatic RSVP message.
  - **Saves:** unsaving hard-deletes the `Favorite`, so a save removed before tracking went live (commit b4e940a) can't be backfilled.
  - Admin contracts are flagged `needsReview` when the answer is `independent`/`unsure` but activity exists (input for a possible 2% Buyer Platform Fee).
- **Old `acceptOffer` (disabled)** ran in a transaction. It:
  - sets the property to Under Contract;
  - fills the PDF form templates with pdf-lib in `offer.utils.ts`: `offer_agreement.pdf` plus the Ohio or Kentucky property agreement, chosen by `property.countyType === 'OHIO'`;
  - uploads both PDFs to S3;
  - creates an `Agreement`.
- **Agreements (disabled; routes are not registered, so they 404)** are keyed by **offer id** in routes.
  1. Each side adds authorized signers (`/agreements/seller-authorize/:offerId`, `/buyer-authorize/:offerId`).
  2. Each signer is emailed `${CLIENT_URL}/agreement/<offerId>?email=…&user=seller|buyer`.
  3. `PATCH /agreements/:offerId/sign` is **unauthenticated**; the signer is matched by email plus role.
  4. `agreement.utils.ts` downloads the current PDF from S3, stamps names, signatures and dates at hard-coded coordinates, and re-uploads it.
  5. When every buyer and seller signer has signed, the agreement becomes `completed`, the property becomes `Sold`, and completion emails go out.
- **Template coupling:** form field names and coordinate layouts in `offer.utils.ts` and `agreement.utils.ts` are tied to those exact PDF files, so update the code whenever a template changes.
- **Ohio check mismatch:** generation checks `countyType` for Ohio, but signing checks `property.state`.

### Notifications and email
- **Addresses in notifications and emails** are Street, City, State, Zip, with **no county** (client request). `propertyAddress()` in `properties.utils.ts` only adds county when it's passed as the 5th argument; only the dashboard chart labels (`buildPropertyLabel`) still pass it.
- **`sendNotificationMessage`** (`modules/notification/notification.utils.ts`) saves a `Notification` doc and sends an FCM push if the user has an `fcmToken`. It is usually called fire-and-forget.
- **Email** goes through `utils/mailSender.ts` (nodemailer, Gmail SMTP). Every email is sent as `"BetterOffMarket" <NODEMAILER_HOST_EMAIL>`; the optional `EMAIL_FROM_NAME` overrides the name. Keep the address equal to the SMTP login, since Gmail rewrites any other `from` address.
- **Latent bug:** `secure` is `true` when `NODE_ENV=production`, but port 587 needs `secure: false` (STARTTLS), so email would fail if production ever sets `NODE_ENV=production`.
- **Templates** are `public/view/*.html` with `{{placeholder}}` string replacement.
  - Label/value tables (`.field-table`) use a **percentage** label width (never fixed px or `nowrap`), plus a `@media (max-width: 480px)` block that stacks each label above its value and shrinks the outer (`.outer`) and `.content` padding. Fixed-width labels squeezed values into a 2-letter column in the Gmail phone app. The base `.btn` rule comes after the media block, so phone overrides need `!important`. Copy this from `property_under_contract.html` for new templates. The disabled-flow templates (`agreement.html`, `buyer_doc_completed.html`) still use the old fixed widths.
  - Use `utils/activityEmail.ts` (`sendActivityEmail`) for generic activity emails because it HTML-escapes values. Its optional `property: { address, url? }` adds a "Property" row (address linked when `url` is set).
  - **New-message email** (`send_message`): when the message has `propertyInfo` (sent from a listing's "Message Seller" button), the email shows that listing's address from the DB, linked to `${CLIENT_URL}/properties-list/:id`. For a deleted listing it shows the message's address without a link.
- **Area subscriptions** (`getInTouch`): `POST /get-in-touch` is public and upserts by email (lowercased, case-insensitive match, reactivates an unsubscribed row; counties/types replaced; `firstName` is optional and the website no longer sends it, so a stored one is kept unless a new one is sent). Subscription emails have no greeting line (client request) and then sends the "You're Subscribed…" confirmation (`subscription_confirmed.html`, fire-and-forget). Each row has a `manageToken` (64 hex, `select: false`, created once and kept; older rows get one lazily via `ensureManageToken`). Public, token-only routes `GET/PATCH/DELETE /get-in-touch/manage/:token` read, update or unsubscribe (`isDeleted: true`); unknown/unsubscribed tokens 404. Links go to `{CLIENT_URL or https://betteroffmarket.com}/subscription-preferences/:token`. Responses never include the token. The other get-in-touch routes are admin-only. On listing approval, `notifySubscribersOfNewListing` (`properties.listingAlert.ts`) sends "New Property Matches Your Preferences" (template `public/view/new_property_match.html`, from the website team, with a per-subscriber manage/unsubscribe footer) to active subscribers whose `counties` match the listing county (case-insensitive, optional " County") AND whose `propertyTypes` match its type; specs follow the website card's `handlePropertiesSpecifications` (first 3 non-empty). Price changes still use the older `subscription_area.html` email.
- **`public/`** is served statically.

### Realtime (`src/app/socket/`)
- **Port:** Socket.IO listens on `SOCKET_PORT`, separate from the REST `PORT`.
- **Handshake:** the JWT is read from `handshake.auth.token` or `headers.token`.
- **Rooms, not socket ids:** on connect every socket joins the room named after its `userId`. Every push to a user (`new-message::<chatId>`, `chat_list` pushes, `typing::<chatId>`) uses `io.to(userId)`, so it reaches all their tabs and devices. Replies to a request (`my_chat_list`, `message_page`) go back on the requesting `socket` and its ack. Never route by a stored socket id (that was the "Messages spins forever" bug).
- **Presence** (`socket/utils/onlineUsers.ts`) is an in-memory `Map<userId, Set<socketId>>`. A user is offline only when their set is empty, and `onlineUser` (array of user ids) is broadcast on every connect/disconnect. In-memory state assumes a single process; the redis adapter, bullmq and cron dependencies are installed but unused.
- **Client events:** `message_page`, `my_chat_list`, `seen`, `send_message`, `typing`. The server emits `chat_list`, `message`, `new-message::<chatId>`, `typing::<chatId>`, `onlineUser`. Payload shapes are a contract with the website; don't change them.
- **Chat list** (`socket/services/getChatList.ts`): chats sorted by `Chat.updatedAt` (bumped on every message by `send_message` and the RSVP message) and paged before the message `$lookup`s, which use the MongoDB 5.0+ `localField` + `pipeline` form. Pushes after `send_message`/`seen` use `CHAT_LIST_PUSH_LIMIT` (100, what the website requests) via `pushChatLists`.
- **Emitting from REST code:** use `getIO()` from `socket/utils/io.ts`, `io.to(userId)` and `pushChatLists` (see the open-house RSVP message in `properties.service.ts`).
- **Admin REST chat views** (`modules/chat`): `GET /chats` (dashboard "Conversations") lists only user-to-user chats. Chats with any participant whose role is not `user` are excluded with `participants: { $nin: adminIds }` before pagination. The admin's own chats are served only by the socket events.

### Admin user counts
Every "users" figure for the admin dashboard counts only `role: user`, not deleted: `GET /users` (base filter; a `role` query param is ignored), `GET /stats/about-page` `registeredUsers` (the dashboard home tile), `GET /stats/user-overview` and `GET /dashboard/analytics` `totalUsers`. Admin roles are never users.

### Frontend coupling
`BASIC_INFO_CONFIG` in `properties.constants.ts` mirrors a frontend config and must be kept in sync with it.
