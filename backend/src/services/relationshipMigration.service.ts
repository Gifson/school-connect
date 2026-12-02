import { ParentStudent, SchoolClass, TeacherClass, User } from "../models.js";

export async function backfillRelationshipRecords(): Promise<void> {
  await Promise.all([User.init(), ParentStudent.init(), TeacherClass.init()]);
  for await (const parent of User.find({ role: "parent", "linkedChildren.0": { $exists: true } })
    .select("_id linkedChildren")
    .cursor()) {
    await ParentStudent.bulkWrite(parent.linkedChildren.map((studentId) => ({
      updateOne: {
        filter: { parentId: parent._id, studentId },
        update: { $setOnInsert: { parentId: parent._id, studentId, relationship: "parent", status: "active" } },
        upsert: true
      }
    })));
  }

  for await (const schoolClass of SchoolClass.find({ "teacherIds.0": { $exists: true } })
    .select("_id teacherIds")
    .cursor()) {
    await TeacherClass.bulkWrite(schoolClass.teacherIds.map((teacherId) => ({
      updateOne: {
        filter: { teacherId, classId: schoolClass._id },
        update: { $setOnInsert: { teacherId, classId: schoolClass._id } },
        upsert: true
      }
    })));
  }
}
