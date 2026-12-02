import "dotenv/config";
import { connectDatabase, disconnectDatabase } from "../src/config/database.js";
import { getFirebaseAdminAuth } from "../src/config/firebaseAdmin.js";
import { AdminAuditLog, ParentStudent, SchoolClass, TeacherClass, User } from "../src/models.js";

async function bootstrapAdmin(): Promise<void> {
  const firebaseUid = process.env.SCHOOL_ADMIN_BOOTSTRAP_UID;
  const allowedUids = (process.env.SCHOOL_ADMIN_UIDS ?? "").split(",").map((uid) => uid.trim()).filter(Boolean);
  if (!firebaseUid || !allowedUids.includes(firebaseUid)) {
    throw new Error("Set SCHOOL_ADMIN_BOOTSTRAP_UID to an existing UID included in SCHOOL_ADMIN_UIDS.");
  }
  const firebaseUser = await getFirebaseAdminAuth().getUser(firebaseUid);
  if (!firebaseUser.email || !firebaseUser.emailVerified) {
    throw new Error("The bootstrap administrator must have a verified Firebase email address.");
  }
  await connectDatabase();
  try {
    const existing = await User.findOne({ firebaseUid });
    const now = new Date();
    const session = await User.db.startSession();
    try {
      await session.withTransaction(async () => {
        if (existing) {
          await User.updateMany(
            { linkedChildren: existing._id },
            { $pull: { linkedChildren: existing._id } },
            { session }
          );
          await ParentStudent.deleteMany({
            $or: [{ parentId: existing._id }, { studentId: existing._id }]
          }, { session });
          await TeacherClass.deleteMany({ teacherId: existing._id }, { session });
          await SchoolClass.updateMany(
            { $or: [{ teacherIds: existing._id }, { studentIds: existing._id }] },
            { $pull: { teacherIds: existing._id, studentIds: existing._id } },
            { session }
          );
          await User.updateOne(
            { _id: existing._id },
            {
              $set: {
                email: firebaseUser.email,
                fullName: firebaseUser.displayName?.trim() || firebaseUser.email,
                role: "admin",
                status: "active",
                isActive: true,
                emailVerified: true,
                linkedChildren: [],
                approvedAt: now
              },
              $unset: { classId: 1, rejectionReason: 1, requestedRole: 1 }
            },
            { session, runValidators: true }
          );
        } else {
          const [admin] = await User.create([{
            firebaseUid,
            email: firebaseUser.email,
            fullName: firebaseUser.displayName?.trim() || firebaseUser.email,
            role: "admin",
            status: "active",
            isActive: true,
            emailVerified: true,
            approvedAt: now
          }], { session });
          await AdminAuditLog.create([{
            actorId: admin._id,
            targetId: admin._id,
            action: "admin.bootstrapped",
            details: {}
          }], { session });
        }
        if (existing) {
          await AdminAuditLog.create([{
            actorId: existing._id,
            targetId: existing._id,
            action: "admin.bootstrapped",
            details: {}
          }], { session });
        }
      });
    } finally {
      await session.endSession();
    }
    console.info("The configured Firebase user is now a school administrator.");
  } finally {
    await disconnectDatabase();
  }
}

void bootstrapAdmin().catch((error: unknown) => {
  console.error("Administrator bootstrap failed.", error);
  process.exitCode = 1;
});
