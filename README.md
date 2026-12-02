# Smart School Connect

Smart School Connect is a React/Vite client and Express API starter for a school portal. Firebase Authentication owns identity; the API verifies Firebase ID tokens and uses MongoDB/Mongoose for profiles, roles, classes, assignments, messages, announcements, notifications, and AI conversation records.

## Run locally

Requirements: Node.js 22+ and a MongoDB Atlas database.

1. If they do not already exist, copy `frontend/.env.example` to `frontend/.env` and `backend/.env.example` to `backend/.env`. Do not overwrite existing environment files.
2. Set the Firebase web app values and API URL in `frontend/.env`. In Firebase Console, enable Email/Password and Google providers and authorize the app/action-link domains.
3. Set MongoDB Atlas, Firebase Admin project ID/client email/private key, and `CLIENT_URL` in `backend/.env`. Keep all service-account and SMTP credentials server-only. `FIREBASE_PRIVATE_KEY` should be one quoted value with escaped `\n` sequences.
4. Configure `GEMINI_API_KEY` for the AI assistant; the optional `GEMINI_MODEL` defaults to `gemini-3.8-flash`. `NVIDIA_API_KEY` is used only by the existing teacher message-rewrite flow when Nemotron is selected; `NVIDIA_MODEL` can override its default.
5. Configure SMTP for invitations with `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, and `SMTP_FROM`. Account invitations are intentionally rejected with a clear configuration error until these are set.
6. From the project root run `npm install`, `npm install --prefix backend`, and `npm install --prefix frontend`.
7. Run `npm run dev`. The web app is served at `http://localhost:5173`; the API health check is at `http://localhost:4000/health`.
8. Run `npm run build` and `npm test` from the root for TypeScript/production builds and backend policy/access tests.

Never commit `.env` files or service-account credentials. Firebase web configuration is public client configuration; Firebase Admin, SMTP, and AI credentials are server-only.

## Vercel multi-service deployment

Deploy the repository root as one Vercel project. [vercel.json](./vercel.json) defines the `backend` Express service from `backend/` (serverless entrypoint `src/index.ts`, with dependencies installed from that service's lockfile) and the `frontend` Vite service from `frontend/`. Vercel routes `/api/*` to Express and all other paths to the frontend; the backend receives the original `/api/...` path, matching its existing `app.use("/api", ...)` mount. The frontend service rewrites app routes to `index.html` for React Router deep links. The Vercel entrypoint exports the Express app and initializes MongoDB and relationship backfills once per warm function instance; local development continues to use `src/server.ts`.

The browser uses same-origin `/api` requests by default. `VITE_API_BASE_URL` is optional; if configured on Vercel, set it to `/api`, not a localhost URL. Local Vite development proxies `/api` to `http://localhost:4000`. The browser's request is public ingress through the shared rewrite, not a private server-to-server call, so no service binding is needed. There are no backend-to-frontend or backend-to-backend Vercel calls in this repository. Only `/api/*` is routed to the backend; the existing `/health` endpoint is not exposed by the current rewrites.

Configure these values in Vercel's backend service environment (never commit secrets): `MONGODB_URI`, `DB_NAME`, `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`, `CLIENT_URL`, and `GEMINI_API_KEY`. Also set `NVIDIA_API_KEY` if Nemotron is needed for the legacy teacher message-rewrite action, plus SMTP and school-admin settings used by the existing features. The frontend service needs `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, and `VITE_FIREBASE_APP_ID`. Set `CLIENT_URL` and `AUTH_ACTION_CONTINUE_URL` to the canonical deployment origin and an allowed Firebase action URL; add the Vercel/custom domain to Firebase Authorized Domains. Set environment variables for Preview and Production separately as appropriate.

Vercel services documentation: https://vercel.com/docs/services. The configuration has not been deployed or verified against a linked Vercel project; validate it with `vercel dev` and a Preview deployment after setting the required environment variables.

## Registration and administrator provisioning

Public registration offers Student, Teacher, and Parent request types. The authoritative role is always set by the backend: teacher and parent requests remain pending, and student admission follows `STUDENT_REGISTRATION_POLICY` (`pending` by default; `active` enables automatic student admission). All protected API routes require a verified Firebase email and an active MongoDB profile. Pending, rejected, and suspended accounts cannot access school APIs.

After public email/password registration or first-time Google registration, the new Firebase session is signed out and the user is returned to `/login`. The requested registration role is synchronized with MongoDB before redirect when the API is available; if synchronization fails, the login page displays the error and retries on sign-in.

An administrator-created account is created in Firebase Admin and MongoDB without a password. The configured SMTP service sends a Firebase password-setup link and email-verification link. Admin-created profiles are active but cannot use protected APIs until email verification. The invitation flow cleans up newly created Firebase/MongoDB accounts if link generation or delivery fails. Do not put SMTP passwords in source control or chat.

To securely bootstrap the first administrator:

1. Create and verify the operator's account in Firebase Authentication.
2. Put that Firebase UID in `SCHOOL_ADMIN_UIDS` and temporarily in `SCHOOL_ADMIN_BOOTSTRAP_UID` in the server-only `backend/.env`.
3. From the project root run `npm run admin:bootstrap --prefix backend`. The script verifies the Firebase account and creates/updates its MongoDB profile as `admin`; there is no public admin-registration route.
4. Remove `SCHOOL_ADMIN_BOOTSTRAP_UID` after the one-time operation. Keep the approved UID in `SCHOOL_ADMIN_UIDS`.

The admin UI is at `/admin`. Review teacher/parent requests only after email verification. Link at least one active student to a parent before approving that parent. Assign teacher classes and student class sections through User Management; pending accounts remain blocked until approved.

Teachers can create their own class sections from the **Class sections** page and add active students who are unassigned or already in one of their sections. Moving a student from another teacher's section remains administrator-only. Homework and announcements target selected sections; teacher messages can target students in a section and their linked parents. Opening the Messages page records incoming messages as read, and senders can see recipient read status. Students, teachers, and parents can update their own name, phone, and profile image; the name/image are synchronized to Firebase Authentication and MongoDB.

## Data and authorization

MongoDB keeps the single existing `users` collection, extended with `requestedRole`, approval/rejection fields, account status, `lastLoginAt`, and `lastSeenAt`. Firebase token `auth_time` updates `lastLoginAt`; authenticated clients send a presence heartbeat every 30 seconds to update `lastSeenAt`. The teacher dashboard considers a student online when the last heartbeat is no more than two minutes old. Unique Firebase UID and email indexes prevent duplicate profiles. `parentStudents` stores verified many-to-many parent/student links; `teacherClasses` stores class assignments; `messageReadReceipts` stores one recipient-specific read record per message; `adminAuditLogs` records privileged actions. Existing embedded parent/class relationships are backfilled idempotently at API startup and maintained as compatibility mirrors. Atlas replica-set transactions are used for relationship updates and student enrollment.

Protected requests use `Authorization: Bearer <Firebase ID token>`. The API verifies/revocation-checks the token, reloads the MongoDB profile, and applies role, status, email-verification, and relationship checks. Teacher access is limited to assigned classes; parent access is limited to active linked children. AI requests remain backend-only and authorized against source data.

## API overview

Except for `POST /api/auth/sync`, endpoints require a Firebase ID token, an active MongoDB profile, and a verified email. Sync accepts a requested account type but creates a restricted student role; only administrator approval can activate a requested teacher or parent role. School-administrator endpoints additionally require the profile role to be `admin` and its Firebase UID to appear in `SCHOOL_ADMIN_UIDS`.

| Area | Routes |
| --- | --- |
| Auth/profile | `POST /api/auth/sync`, `POST /api/auth/presence`, `GET /api/auth/me`, `GET /api/users/me`, `PATCH /api/users/me` |
| Student | `GET /api/student/dashboard`, `/api/student/homework`, `/api/student/announcements`, `/api/student/progress` |
| Teacher | `GET /api/teacher/dashboard`, `/api/teacher/classes`, `/api/teacher/students`, `/api/teacher/homework`, `/api/teacher/submissions`, `/api/teacher/announcements`; `POST /api/teacher/classes`, `/api/teacher/homework`, and `/api/teacher/announcements`; `PATCH` or `DELETE /api/teacher/homework/:id` |
| Parent | `GET /api/parent/dashboard`, `/api/parent/children`, `/api/parent/announcements`, `/api/parent/children/:studentId/homework`, `/api/parent/children/:studentId/progress` |
| School admin | `POST /api/admin/users`; `GET /api/admin/users`, `/api/admin/approvals`, `/api/admin/classes`, `/api/admin/audit`; `PATCH /api/admin/users/:id/approve`, `/reject`, `/role`, `/status`, `/profile`; `POST /api/admin/parents/:id/link-student`, `/api/admin/teachers/:id/assign-class` |
| Shared school data | `/api/classes`, `/api/homework`, `/api/announcements`, `/api/messages`, `/api/notifications` |
| AI | `GET /api/ai/suggestions`; `POST /api/ai/chat`; `GET /api/ai/conversations`; `GET` and `DELETE /api/ai/conversations/:id`; legacy `POST /api/ai` |

The `/assistant` page is available to active, email-verified students, teachers, parents, and administrators. Chat requests use Gemini, are rate-limited to 12 requests per minute, and store conversations under the authenticated MongoDB user. Conversation reads/deletes are owner-scoped; school data is re-authorized against current class, child, homework, announcement, or message access. Student note uploads accept plain-text files up to 12,000 characters and are not persisted as conversation content. Attendance and grade records are not available in this project, so the assistant explicitly reports that limitation rather than inventing records. The legacy teacher message-rewrite endpoint continues to support Gemini and Nemotron and returns a draft only; teachers must review and send it themselves.

`POST /api/ai/chat` accepts `{ "message": "...", "action": "general", "conversationId": "optional-id", "reference": {} }`. Available actions and suggestions are role-scoped by `GET /api/ai/suggestions`; homework, class, child, and message references are rechecked on the backend. `notes` is accepted only with the student `notes-summary` action. Conversation listing supports `limit` (1-50) and an opaque `cursor`; detail and delete operations require the conversation ID to belong to the authenticated user.

Protected requests use `Authorization: Bearer <Firebase ID token>`. Admin role provisioning is restricted to the one-time server-side bootstrap script; public registration and role APIs cannot create or assign the `admin` role.

Teacher enrollment is exposed through `GET /api/teacher/students/eligible` and `POST /api/teacher/classes/:id/students`. The eligible-student list and write endpoint both enforce that students are active and either unassigned or already in one of the teacher's own sections. `GET /api/classes/:id/recipients` lists verified students in that section and their linked parents. `PATCH /api/messages/:id/read` is limited to message recipients; the message sender sees recipient names and read counts, while each recipient sees only their own read state.

## Manual approval smoke test

1. Register a teacher and a parent using their respective account types. Verify both Firebase emails. Confirm each appears under Pending Approvals and neither can use `/api/teacher/*` or `/api/parent/*` yet.
2. Register or create an active student. In User Management, link the student to the parent and assign the student to a class section.
3. Approve both requests. Confirm the parent receives only the linked student's data and the teacher receives only assigned-class data.
4. Try approving a parent with no verified student link; the API should reject the operation. Try a parent request for an unrelated student ID; it should not reveal that student's data.
5. Suspend an active account and confirm its protected API calls return 403. Reactivate it and confirm access is restored after a new profile sync.
6. Try to self-register with `requestedRole: "admin"`; sync should reject it. Try a second Firebase account with the same email; Firebase/admin duplicate checks should reject the duplicate.
7. Create a user from the admin UI and confirm the invitation contains password setup and email verification links. This step requires real Firebase and SMTP configuration.
8. Register a new account and confirm it returns to `/login` signed out. Sign in, then verify the appropriate pending-approval or email-verification flow.
9. As a teacher, create a class section and enroll an active unassigned student. Confirm a student already assigned to another teacher cannot be moved; an administrator can still make that change.
10. Assign homework and post an announcement to a section, then send a message to a student in that section and/or a linked parent. Confirm unrelated students and parents cannot be selected or supplied to the API.
11. As a recipient, open Messages and confirm the message becomes read. As its teacher sender, confirm the read count and reader names appear; confirm recipients cannot see other recipients' read records.
12. Edit the name, phone, and profile image as a student, teacher, and parent. Confirm the new name/image appears in the application and persists after signing out and back in.
13. With a student signed in, confirm the teacher's Students page shows that student's assigned work, completion statuses, last login, and online/offline state. Close or sign out of the student session and confirm it becomes offline after two minutes.

## AI assistant smoke test

1. Configure a backend-only `GEMINI_API_KEY`, start the API and web app, and open **AI assistant** from each role's dashboard. Confirm unauthenticated, unverified, pending, and suspended accounts cannot access the assistant APIs.
2. As a student, try homework help, progress summaries, and a plain-text notes upload. Confirm the notes are not persisted in saved message content, and ask about attendance to verify the assistant reports it as unavailable.
3. As a teacher, request class-performance or incomplete-work help and confirm results include only assigned sections. Use the existing **Improve with AI** action and confirm it only changes the draft; the teacher must still review and send it.
4. As a parent, request linked-child progress and confirm an unrelated or unlinked child ID is rejected. After access to a child or class is revoked, confirm old conversation details that referenced it are no longer available.
5. As an administrator, review aggregate school activity and confirm responses do not list individual account records. Confirm conversation history is private to the Firebase-linked MongoDB profile, can be deleted, and the API returns 429 after the configured request limit.
6. Exercise a malformed action, oversized prompt, and a role-inappropriate action; confirm the API rejects each without calling an AI provider.

The build and automated tests do not contact Firebase, MongoDB Atlas, or SMTP. Complete the credentialed manual checks above before treating external integrations as production-verified.

## Current integration limits

Firebase, MongoDB Atlas, SMTP, Gemini, and NVIDIA calls require project credentials and were not testable without those secrets/services. User Management supports account/profile administration, approvals, parent-child links, teacher-class assignments, and audit history; it is not a full SIS import or deployment/operations console.

Authentication, school-administrator, and role-specific routes now use controller/service/repository layers. Some shared legacy endpoints still contain route-level business logic and have not yet been fully migrated to that pattern.
