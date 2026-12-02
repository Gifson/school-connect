import type { Request, Response } from "express";
import * as schoolService from "../services/schoolData.service.js";
import { ApiError } from "../utils/ApiError.js";

function currentUser(request: Request) {
  if (!request.user) throw new ApiError(401, "Authenticated profile is required.");
  return request.user;
}

export async function studentDashboard(request: Request, response: Response): Promise<void> {
  const user = currentUser(request);
  const data = await schoolService.getStudentSnapshot(user);
  response.json({ profile: { _id: user._id, fullName: user.fullName, role: user.role }, ...data });
}

export async function studentHomework(request: Request, response: Response): Promise<void> {
  const { homework, submissions } = await schoolService.getStudentSnapshot(currentUser(request));
  response.json({ homework, submissions });
}

export async function studentAnnouncements(request: Request, response: Response): Promise<void> {
  response.json({ announcements: await schoolService.getStudentAnnouncements(currentUser(request)) });
}

export async function studentProgress(request: Request, response: Response): Promise<void> {
  response.json({ progress: (await schoolService.getStudentSnapshot(currentUser(request))).progress });
}

export async function teacherDashboard(request: Request, response: Response): Promise<void> {
  const user = currentUser(request);
  const data = await schoolService.getTeacherSnapshot(user);
  response.json({ profile: { _id: user._id, fullName: user.fullName, role: user.role }, ...data });
}

export async function teacherClasses(request: Request, response: Response): Promise<void> {
  response.json({ classes: await schoolService.getTeacherClasses(currentUser(request)) });
}

export async function createTeacherClass(request: Request, response: Response): Promise<void> {
  if (!request.body || typeof request.body !== "object" || Array.isArray(request.body)) {
    throw new ApiError(400, "A class section object is required.");
  }
  const schoolClass = await schoolService.createTeacherClass(currentUser(request), request.body);
  response.status(201).json({ class: schoolClass });
}

export async function teacherStudents(request: Request, response: Response): Promise<void> {
  response.json({ students: await schoolService.getTeacherStudents(currentUser(request)) });
}

export async function eligibleTeacherStudents(request: Request, response: Response): Promise<void> {
  response.json({ students: await schoolService.getTeacherEligibleStudents(currentUser(request)) });
}

export async function enrollTeacherStudents(request: Request, response: Response): Promise<void> {
  const classId = Array.isArray(request.params.id) ? request.params.id[0] ?? "" : request.params.id ?? "";
  const schoolClass = await schoolService.enrollTeacherStudents(currentUser(request), classId, request.body?.studentIds);
  response.json({ class: schoolClass });
}

export async function teacherHomework(request: Request, response: Response): Promise<void> {
  response.json({ homework: await schoolService.getTeacherHomework(currentUser(request)) });
}

export async function createTeacherHomework(request: Request, response: Response): Promise<void> {
  const homework = await schoolService.createTeacherHomework(currentUser(request), request.body);
  response.status(201).json({ homework });
}

export async function updateTeacherHomework(request: Request, response: Response): Promise<void> {
  const homeworkId = Array.isArray(request.params.id) ? request.params.id[0] ?? "" : request.params.id ?? "";
  const homework = await schoolService.updateTeacherHomework(currentUser(request), homeworkId, request.body);
  response.json({ homework });
}

export async function deleteTeacherHomework(request: Request, response: Response): Promise<void> {
  const homeworkId = Array.isArray(request.params.id) ? request.params.id[0] ?? "" : request.params.id ?? "";
  await schoolService.deleteTeacherHomework(currentUser(request), homeworkId);
  response.status(204).end();
}

export async function teacherSubmissions(request: Request, response: Response): Promise<void> {
  response.json({ submissions: await schoolService.getTeacherSubmissions(currentUser(request)) });
}

export async function teacherAnnouncements(request: Request, response: Response): Promise<void> {
  response.json({ announcements: await schoolService.getTeacherAnnouncements(currentUser(request)) });
}

export async function createTeacherAnnouncement(request: Request, response: Response): Promise<void> {
  const announcement = await schoolService.createTeacherAnnouncement(currentUser(request), request.body);
  response.status(201).json({ announcement });
}

export async function parentDashboard(request: Request, response: Response): Promise<void> {
  const user = currentUser(request);
  response.json({
    profile: { _id: user._id, fullName: user.fullName, role: user.role },
    ...(await schoolService.getParentSnapshot(user))
  });
}

export async function parentChildren(request: Request, response: Response): Promise<void> {
  response.json({ children: await schoolService.getParentChildren(currentUser(request)) });
}

export async function parentChildHomework(request: Request, response: Response): Promise<void> {
  const studentId = Array.isArray(request.params.studentId) ? request.params.studentId[0] ?? "" : request.params.studentId ?? "";
  const snapshot = await schoolService.getChildSnapshot(currentUser(request), studentId);
  response.json({ child: snapshot.child, homework: snapshot.homework, submissions: snapshot.submissions });
}

export async function parentChildProgress(request: Request, response: Response): Promise<void> {
  const studentId = Array.isArray(request.params.studentId) ? request.params.studentId[0] ?? "" : request.params.studentId ?? "";
  const snapshot = await schoolService.getChildSnapshot(currentUser(request), studentId);
  response.json({ child: { _id: snapshot.child._id, fullName: snapshot.child.fullName }, progress: snapshot.progress });
}

export async function parentAnnouncements(request: Request, response: Response): Promise<void> {
  response.json({ announcements: await schoolService.getParentAnnouncements(currentUser(request)) });
}
