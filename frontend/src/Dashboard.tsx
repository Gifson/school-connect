import { useEffect, useMemo, useState } from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import { Alert, Avatar, Box, Button, Chip, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, Paper, Snackbar, Stack, TextField, Typography } from "@mui/material";
import { Add, AutoAwesome, Campaign, Class as ClassIcon, Dashboard as DashboardIcon, Edit, Groups, Logout, MenuBook, Message as MessageIcon } from "@mui/icons-material";
import { signOut, updateProfile as updateFirebaseProfile } from "firebase/auth";
import { apiRequest } from "./api";
import { auth } from "./firebase";
import { useAuth } from "./auth";
import { clearSchool, setAnnouncements, setHomework, type AppDispatch, type RootState } from "./store";
import { profileUpdated } from "./features/auth/authSlice";
import ProfileEditDialog from "./admin/ProfileEditDialog";
import AiAssistantWidget from "./components/AiAssistantWidget";
import type { AnnouncementItem, HomeworkItem, Profile, Submission } from "./types";

interface ClassItem { _id: string; className: string; section: string; academicYear: string; studentIds: string[] }
interface RecipientItem { _id: string; fullName: string; email: string; role: "student" | "parent" }
interface MessageReceipt { userId: string; fullName: string; readAt: string }
interface MessageItem {
  _id: string;
  subject: string;
  message: string;
  createdAt: string;
  senderId: string;
  recipientIds: string[];
  readReceipts: MessageReceipt[];
}
interface EligibleStudent { _id: string; fullName: string; email: string; classId?: string | null }
interface TeacherStudent {
  _id: string;
  fullName: string;
  email: string;
  className: string;
  section: string;
  lastLoginAt?: string | null;
  lastSeenAt?: string | null;
  completedAssignments: number;
  totalAssignments: number;
  assignments: Array<{
    _id: string;
    title: string;
    subject: string;
    dueDate: string;
    submissionStatus: "pending" | "submitted" | "complete";
  }>;
}

const paths = [
  { to: "", label: "Overview", icon: <DashboardIcon fontSize="small" /> },
  { to: "assignments", label: "Assignments", icon: <MenuBook fontSize="small" /> },
  { to: "announcements", label: "Announcements", icon: <Campaign fontSize="small" /> },
  { to: "messages", label: "Messages", icon: <MessageIcon fontSize="small" /> }
];

const ONLINE_WINDOW_MS = 2 * 60 * 1000;

function formatRelativeTime(value: string | null | undefined, now: number): string {
  if (!value) return "Not recorded";
  const timestamp = new Date(value).getTime();
  if (!Number.isFinite(timestamp)) return "Unknown";
  const elapsed = Math.max(0, now - timestamp);
  if (elapsed < 60_000) return "Just now";
  if (elapsed < 60 * 60_000) return `${Math.floor(elapsed / 60_000)} min ago`;
  if (elapsed < 24 * 60 * 60_000) return `${Math.floor(elapsed / (60 * 60_000))} hr ago`;
  return new Date(timestamp).toLocaleString();
}

export default function Dashboard({ section }: { section: string }) {
  const { user, profile, error: profileError, presenceError } = useAuth();
  const dispatch = useDispatch<AppDispatch>();
  const { homework, submissions, announcements } = useSelector((state: RootState) => state.school);
  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [teacherStudents, setTeacherStudents] = useState<TeacherStudent[]>([]);
  const [recipients, setRecipients] = useState<RecipientItem[]>([]);
  const [eligibleStudents, setEligibleStudents] = useState<EligibleStudent[]>([]);
  const [enrollmentIds, setEnrollmentIds] = useState<string[]>([]);
  const [enrollmentClassId, setEnrollmentClassId] = useState("");
  const [messages, setMessages] = useState<MessageItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [dialog, setDialog] = useState<"homework" | "announcement" | "message" | "class" | "enrollment" | null>(null);
  const [profileEditorOpen, setProfileEditorOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [aiProvider, setAiProvider] = useState("gemini");
  const [currentTime, setCurrentTime] = useState(Date.now());
  const [homeworkForm, setHomeworkForm] = useState({ title: "", description: "", subject: "", classId: "", dueDate: "" });
  const [announcementForm, setAnnouncementForm] = useState({ title: "", description: "", classId: "" });
  const [messageForm, setMessageForm] = useState<{ subject: string; message: string; recipientIds: string[]; classId: string }>({ subject: "", message: "", recipientIds: [], classId: "" });
  const [classForm, setClassForm] = useState({ className: "", section: "", academicYear: `${new Date().getFullYear()}-${new Date().getFullYear() + 1}` });
  const [aiDraft, setAiDraft] = useState("");
  const navigate = useNavigate();
  const isTeacher = profile?.role === "teacher";

  useEffect(() => {
    let active = true;
    setLoading(true);
    const teacherStudentRequest = isTeacher
      ? apiRequest<{ students: TeacherStudent[] }>("/teacher/students")
      : Promise.resolve({ students: [] });
    Promise.all([
      apiRequest<{ homework: HomeworkItem[]; submissions: Submission[] }>("/homework"),
      apiRequest<{ announcements: AnnouncementItem[] }>("/announcements"),
      apiRequest<{ classes: ClassItem[] }>("/classes"),
      apiRequest<{ messages: MessageItem[] }>("/messages"),
      teacherStudentRequest
    ]).then(([homeworkData, announcementData, classData, messageData, teacherStudentData]) => {
      if (!active) return;
      dispatch(setHomework(homeworkData));
      dispatch(setAnnouncements(announcementData.announcements));
      setClasses(classData.classes);
      setMessages(messageData.messages);
      setTeacherStudents(teacherStudentData.students);
      setError("");
    }).catch((reason: unknown) => {
      if (active) setError(reason instanceof Error ? reason.message : "Could not load school information.");
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [dispatch, profile?._id, isTeacher, section]);

  useEffect(() => {
    if (!isTeacher) return;
    let active = true;
    const interval = window.setInterval(() => {
      setCurrentTime(Date.now());
      if (section === "students") {
        void apiRequest<{ students: TeacherStudent[] }>("/teacher/students")
          .then((result) => { if (active) setTeacherStudents(result.students); })
          .catch((reason: unknown) => {
            if (active) setError(reason instanceof Error ? reason.message : "Could not refresh student activity.");
          });
      }
    }, 30_000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [isTeacher, section]);

  const pageTitle = section === "assignments" ? "Assignments" : section === "announcements" ? "Announcements" :
    section === "messages" ? "Messages" : section === "students" ? "Students & progress" :
      section === "classes" ? "Class sections" : `${profile?.role ?? "School"} dashboard`;
  const assignmentCount = homework.length;
  const completedCount = useMemo(() => submissions.filter((submission) => ["submitted", "complete"].includes(submission.submissionStatus)).length, [submissions]);
  const unreadMessageIds = useMemo(() => {
    if (!profile) return [];
    return messages
      .filter((item) => item.senderId !== profile._id && item.recipientIds.includes(profile._id) &&
        !item.readReceipts.some((receipt) => receipt.userId === profile._id))
      .map((item) => item._id);
  }, [messages, profile]);

  useEffect(() => {
    if (section !== "messages" || !unreadMessageIds.length) return;
    let active = true;
    const markIncomingMessagesRead = async () => {
      try {
        await Promise.all(unreadMessageIds.map((messageId) =>
          apiRequest(`/messages/${messageId}/read`, { method: "PATCH" })
        ));
        const result = await apiRequest<{ messages: MessageItem[] }>("/messages");
        if (active) setMessages(result.messages);
      } catch (reason) {
        if (active) setError(reason instanceof Error ? reason.message : "Could not update message read status.");
      }
    };
    void markIncomingMessagesRead();
    return () => { active = false; };
  }, [section, unreadMessageIds]);

  const closeDialog = () => {
    setDialog(null);
    setAiDraft("");
    if (dialog === "class") {
      setClassForm((current) => ({ ...current, className: "", section: "" }));
    }
  };
  const refresh = async () => {
    const teacherStudentRequest = isTeacher
      ? apiRequest<{ students: TeacherStudent[] }>("/teacher/students")
      : Promise.resolve({ students: [] });
    const [homeworkData, announcementData, classData, messageData, teacherStudentData] = await Promise.all([
      apiRequest<{ homework: HomeworkItem[]; submissions: Submission[] }>("/homework"),
      apiRequest<{ announcements: AnnouncementItem[] }>("/announcements"),
      apiRequest<{ classes: ClassItem[] }>("/classes"),
      apiRequest<{ messages: MessageItem[] }>("/messages"),
      teacherStudentRequest
    ]);
    dispatch(setHomework(homeworkData));
    dispatch(setAnnouncements(announcementData.announcements));
    setClasses(classData.classes);
    setMessages(messageData.messages);
    setTeacherStudents(teacherStudentData.students);
  };

  const createClassSection = async () => {
    setBusy(true);
    try {
      await apiRequest("/teacher/classes", {
        method: "POST",
        body: JSON.stringify(classForm)
      });
      await refresh();
      setClassForm((current) => ({ ...current, className: "", section: "" }));
      closeDialog();
      setToast("Class section created. You can add eligible students now.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not create the class section.");
    } finally {
      setBusy(false);
    }
  };

  const saveHomework = async () => {
    setBusy(true);
    try {
      await apiRequest("/homework", { method: "POST", body: JSON.stringify({ ...homeworkForm, assignedStudentIds: [] }) });
      await refresh();
      closeDialog();
      setToast("Homework assigned.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not save homework."); }
    finally { setBusy(false); }
  };

  const saveAnnouncement = async () => {
    setBusy(true);
    try {
      await apiRequest("/announcements", { method: "POST", body: JSON.stringify({ title: announcementForm.title, description: announcementForm.description, targetClassIds: [announcementForm.classId] }) });
      await refresh();
      closeDialog();
      setToast("Announcement published.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not publish announcement."); }
    finally { setBusy(false); }
  };

  const saveMessage = async () => {
    setBusy(true);
    try {
      await apiRequest("/messages", { method: "POST", body: JSON.stringify(messageForm) });
      await refresh();
      closeDialog();
      setToast("Message sent.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not send message."); }
    finally { setBusy(false); }
  };

  const openEnrollment = async (schoolClass: ClassItem) => {
    setEnrollmentClassId(schoolClass._id);
    setEnrollmentIds([]);
    setEligibleStudents([]);
    setBusy(true);
    try {
      const result = await apiRequest<{ students: EligibleStudent[] }>("/teacher/students/eligible");
      setEligibleStudents(result.students);
      setDialog("enrollment");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not load eligible students.");
    } finally {
      setBusy(false);
    }
  };

  const saveEnrollment = async () => {
    setBusy(true);
    try {
      await apiRequest(`/teacher/classes/${enrollmentClassId}/students`, {
        method: "POST",
        body: JSON.stringify({ studentIds: enrollmentIds })
      });
      await refresh();
      setDialog(null);
      setToast("Students added to the class section.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not add students to this class.");
    } finally {
      setBusy(false);
    }
  };

  const saveOwnProfile = async (values: { fullName: string; phone: string; profileImage: string }) => {
    const firebaseUser = auth.currentUser;
    if (!firebaseUser || !profile) throw new Error("Your signed-in profile is unavailable.");
    const fullName = values.fullName.trim();
    const profileImage = values.profileImage.trim();
    const firebaseChanges = {
      displayName: fullName,
      ...(profileImage ? { photoURL: profileImage } : {})
    };
    await updateFirebaseProfile(firebaseUser, firebaseChanges);
    try {
      const updated = await apiRequest<{ user: Profile }>("/users/me", {
        method: "PATCH",
        body: JSON.stringify({
          fullName,
          phone: values.phone.trim(),
          ...(profileImage ? { profileImage } : {})
        })
      });
      dispatch(profileUpdated(updated.user));
      setToast("Profile updated.");
    } catch (reason) {
      const details = reason instanceof Error ? reason.message : "Unknown server error.";
      throw new Error(`Firebase profile was updated, but the school profile could not be saved: ${details}`);
    }
  };

  const improveDraft = async () => {
    setBusy(true);
    try {
      const result = await apiRequest<{ response: string }>("/ai", {
        method: "POST",
        body: JSON.stringify({ provider: aiProvider, task: "message-rewrite", prompt: "Improve this teacher message while preserving its meaning and tone.", context: messageForm.message })
      });
      setMessageForm((current) => ({ ...current, message: result.response }));
      setAiDraft(result.response);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "AI request failed."); }
    finally { setBusy(false); }
  };

  const markComplete = async (item: HomeworkItem) => {
    try {
      await apiRequest(`/homework/${item._id}`, { method: "PATCH", body: JSON.stringify({ submissionStatus: "complete" }) });
      await refresh();
      setToast("Assignment marked complete.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not update assignment."); }
  };

  const improveHomework = async (item: HomeworkItem) => {
    navigate(`/assistant?action=homework-explanation&homeworkId=${encodeURIComponent(item._id)}`);
  };

  const logout = async () => {
    await signOut(auth);
    dispatch(clearSchool());
    navigate("/login");
  };

  const displayedHomework = section === "assignments" || section === "" ? homework : [];
  const displayedAnnouncements = section === "announcements" || section === "" ? announcements : [];
  const navigationPaths = isTeacher ? [
    ...paths,
    { to: "classes", label: "Class sections", icon: <ClassIcon fontSize="small" /> },
    { to: "students", label: "Students", icon: <Groups fontSize="small" /> }
  ] : paths;

  return (
    <div className="dashboard-shell">
      <aside className="sidebar">
        <Link className="brand" to={`/${profile?.role}`}><span className="brand-mark">S</span><span>School Connect</span></Link>
        <nav className="sidebar-nav">
          {navigationPaths.map(({ to, label, icon }) => {
            const path = to ? `/${profile?.role}/${to}` : `/${profile?.role}`;
            return <NavLink key={to} to={path} end={!to}>{icon}<span className="nav-label" style={{ marginLeft: 12 }}>{label}</span></NavLink>;
          })}
        </nav>
        <Button onClick={logout} color="inherit" startIcon={<Logout />} sx={{ mt: "auto", justifyContent: "flex-start" }}>Sign out</Button>
      </aside>
      <main className="dashboard-main">
        <header className="topbar">
          <div>
            <div className="eyebrow">{profile?.role} workspace</div>
            <h1 className="page-title">{pageTitle}</h1>
            <Typography color="text.secondary">Good to see you, {profile?.fullName?.split(" ")[0] ?? "there"}.</Typography>
          </div>
          <Stack direction="row" spacing={1} alignItems="center">
            <Button component={Link} to="/assistant" startIcon={<AutoAwesome />}>AI assistant</Button>
            {isTeacher && section === "classes" && <Button variant="outlined" startIcon={<Add />} onClick={() => setDialog("class")}>New class section</Button>}
            {isTeacher && section !== "classes" && section !== "students" &&
              <Button variant="contained" startIcon={<Add />} onClick={() => setDialog("homework")}>New homework</Button>}
            <Button color="inherit" startIcon={<Edit />} onClick={() => setProfileEditorOpen(true)}>Edit profile</Button>
            <Avatar src={profile?.profileImage ?? undefined} sx={{ bgcolor: "primary.main" }}>{profile?.fullName?.[0] ?? user?.email?.[0]?.toUpperCase()}</Avatar>
          </Stack>
        </header>
        {(error || profileError) && <Alert severity="error" sx={{ mb: 2 }}>{error || profileError}</Alert>}
        {presenceError && <Alert severity="warning" sx={{ mb: 2 }}>Online status updates are unavailable: {presenceError}</Alert>}
        {loading ? <Box sx={{ display: "grid", placeItems: "center", py: 12 }}><CircularProgress /></Box> : <>
          {section === "" && <div className="stats-grid">
            <div className="stat-card"><span className="muted">Assignments</span><span className="stat-value">{assignmentCount}</span></div>
            <div className="stat-card"><span className="muted">Completed</span><span className="stat-value">{completedCount}</span></div>
            <div className="stat-card"><span className="muted">Announcements</span><span className="stat-value">{announcements.length}</span></div>
          </div>}
          {section === "" && <AiAssistantWidget />}
          <div className="content-grid">
            {(displayedHomework.length > 0 || section === "assignments" || section === "") && <section className="content-card">
              <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1 }}>
                <h2>{profile?.role === "parent" ? "Children's homework" : "Homework"}</h2>
                {isTeacher && <Button size="small" onClick={() => setDialog("homework")}>Assign</Button>}
              </Stack>
              {displayedHomework.length === 0 ? <Typography className="muted">No assignments to show yet.</Typography> : displayedHomework.map((item) => {
                const done = submissions.some((submission) => submission.homeworkId === item._id && ["complete", "submitted"].includes(submission.submissionStatus));
                return <div className="item-row" key={item._id}>
                  <Stack direction="row" justifyContent="space-between" gap={1} alignItems="flex-start">
                    <div><Typography fontWeight={700}>{item.title}</Typography><Typography className="muted">{item.subject} · Due {new Date(item.dueDate).toLocaleDateString()}</Typography><Typography variant="body2" sx={{ mt: 1 }}>{item.description}</Typography></div>
                    <Chip size="small" color={done ? "success" : "default"} label={done ? "Complete" : isTeacher ? `${submissions.filter((submission) => submission.homeworkId === item._id && ["submitted", "complete"].includes(submission.submissionStatus)).length} submitted` : "Assigned"} />
                  </Stack>
                  {profile?.role === "student" && <Stack direction="row" spacing={1} sx={{ mt: 1 }}>
                    {!done && <Button size="small" onClick={() => void markComplete(item)}>Mark complete</Button>}
                    <Button size="small" startIcon={<AutoAwesome />} onClick={() => void improveHomework(item)}>Explain with AI</Button>
                  </Stack>}
                </div>;
              })}
            </section>}
            {(displayedAnnouncements.length > 0 || section === "announcements" || section === "") && <section className="content-card">
              <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1 }}>
                <h2>School updates</h2>
                {isTeacher && <Button size="small" onClick={() => setDialog("announcement")}><Add fontSize="small" /> Post</Button>}
              </Stack>
              {displayedAnnouncements.length === 0 ? <Typography className="muted">No announcements yet.</Typography> : displayedAnnouncements.map((item) =>
                <div className="item-row" key={item._id}><Typography fontWeight={700}>{item.title}</Typography><Typography className="muted">{new Date(item.createdAt).toLocaleDateString()}</Typography><Typography variant="body2" sx={{ mt: 1 }}>{item.description}</Typography></div>
              )}
            </section>}
          </div>
          {(section === "messages" || section === "") && <section className="content-card" style={{ marginTop: 18 }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1 }}><h2>Messages</h2>{isTeacher && <Button size="small" onClick={() => setDialog("message")}><Add fontSize="small" /> New message</Button>}</Stack>
            {messages.length === 0 ? <Typography className="muted">Your messages will appear here.</Typography> : messages.map((item) => {
              const isSender = item.senderId === profile?._id;
              const readNames = item.readReceipts.map((receipt) => receipt.fullName);
              return <div className="item-row" key={item._id}>
                <Stack direction="row" justifyContent="space-between" alignItems="center" gap={1}>
                  <Typography fontWeight={700}>{item.subject}</Typography>
                  {isSender
                    ? <Chip size="small" color={item.readReceipts.length ? "success" : "default"} label={`Read ${item.readReceipts.length}/${item.recipientIds.length}`} />
                    : <Chip size="small" color={item.readReceipts.some((receipt) => receipt.userId === profile?._id) ? "success" : "default"} label={item.readReceipts.some((receipt) => receipt.userId === profile?._id) ? "Read" : "Unread"} />}
                </Stack>
                <Typography className="muted">{new Date(item.createdAt).toLocaleDateString()}</Typography>
                <Typography variant="body2" sx={{ mt: 1 }}>{item.message}</Typography>
                {isSender && !!readNames.length && <Typography variant="caption" color="text.secondary">Read by {readNames.join(", ")}</Typography>}
                <Button
                  size="small"
                  startIcon={<AutoAwesome />}
                  sx={{ mt: 0.5 }}
                  onClick={() => navigate(`/assistant?action=message-summary&messageId=${encodeURIComponent(item._id)}`)}
                >
                  Summarize with AI
                </Button>
              </div>;
            }
            )}
          </section>}
          {section === "classes" && isTeacher && <section className="content-card">
            <div><h2>My class sections</h2><Typography variant="body2" color="text.secondary">Create sections and add eligible students, then select a section for homework, school updates, or messages.</Typography></div>
            {!classes.length ? <Typography color="text.secondary" sx={{ mt: 2 }}>No assigned class sections yet.</Typography> :
              <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "repeat(2, 1fr)" }, gap: 2, mt: 2 }}>
                {classes.map((schoolClass) => <Paper key={schoolClass._id} variant="outlined" sx={{ p: 2 }}>
                  <Typography fontWeight={700}>{schoolClass.className} · Section {schoolClass.section}</Typography>
                  <Typography variant="body2" color="text.secondary">{schoolClass.academicYear || "Academic year not set"}</Typography>
                  <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mt: 1 }}>
                    <Typography variant="body2">{schoolClass.studentIds?.length ?? 0} students</Typography>
                    <Button size="small" onClick={() => void openEnrollment(schoolClass)}>Add students</Button>
                  </Stack>
                </Paper>)}
              </Box>}
            {!!classes.length && <Alert severity="info" sx={{ mt: 2 }}>You can add active unassigned students or move students between your own sections. Moving students from another teacher&apos;s class requires an administrator.</Alert>}
          </section>}
          {section === "students" && isTeacher && <section className="content-card">
            <h2>Student assignments and activity</h2>
            {!teacherStudents.length ? <Typography color="text.secondary">No students are assigned to your classes yet. Add eligible students from the Class sections page.</Typography> :
              <Stack spacing={2}>
                {teacherStudents.map((student) => {
                  const isOnline = !!student.lastSeenAt && currentTime - new Date(student.lastSeenAt).getTime() <= ONLINE_WINDOW_MS;
                  return <Paper key={student._id} variant="outlined" sx={{ p: 2 }}>
                    <Stack direction={{ xs: "column", sm: "row" }} justifyContent="space-between" alignItems={{ sm: "flex-start" }} spacing={1}>
                      <Box>
                        <Typography fontWeight={700}>{student.fullName}</Typography>
                        <Typography variant="body2" color="text.secondary">{student.email} · {student.className} {student.section}</Typography>
                      </Box>
                      <Chip size="small" color={isOnline ? "success" : "default"} label={isOnline ? "Online" : "Offline"} />
                    </Stack>
                    <Stack direction={{ xs: "column", sm: "row" }} spacing={{ xs: 0.25, sm: 3 }} sx={{ mt: 1 }}>
                      <Typography variant="body2">Last login: {formatRelativeTime(student.lastLoginAt, currentTime)}</Typography>
                      <Typography variant="body2">Last seen: {formatRelativeTime(student.lastSeenAt, currentTime)}</Typography>
                      <Typography variant="body2">Completed: {student.completedAssignments} / {student.totalAssignments}</Typography>
                    </Stack>
                    <Stack spacing={1} sx={{ mt: 1.5 }}>
                      {student.assignments.map((assignment) => {
                        const completed = assignment.submissionStatus === "submitted" || assignment.submissionStatus === "complete";
                        return <Stack key={assignment._id} direction="row" justifyContent="space-between" alignItems="center" gap={1} sx={{ borderTop: "1px solid", borderColor: "divider", pt: 1 }}>
                          <Box>
                            <Typography variant="body2" fontWeight={600}>{assignment.title}</Typography>
                            <Typography variant="caption" color="text.secondary">{assignment.subject} · Due {new Date(assignment.dueDate).toLocaleDateString()}</Typography>
                          </Box>
                          <Chip size="small" color={completed ? "success" : "warning"} label={completed ? "Completed" : "Pending"} />
                        </Stack>;
                      })}
                      {!student.assignments.length && <Typography variant="body2" color="text.secondary">No assignments for this student yet.</Typography>}
                    </Stack>
                  </Paper>;
                })}
              </Stack>}
          </section>}
        </>}
      </main>

      <Dialog open={dialog === "homework"} onClose={closeDialog} fullWidth maxWidth="sm">
        <DialogTitle>Assign homework</DialogTitle><DialogContent><Stack spacing={2} sx={{ pt: 1 }}>
          <TextField label="Title" value={homeworkForm.title} onChange={(event) => setHomeworkForm({ ...homeworkForm, title: event.target.value })} />
          <TextField label="Subject" value={homeworkForm.subject} onChange={(event) => setHomeworkForm({ ...homeworkForm, subject: event.target.value })} />
          <TextField label="Instructions" multiline minRows={3} value={homeworkForm.description} onChange={(event) => setHomeworkForm({ ...homeworkForm, description: event.target.value })} />
          <TextField select label="Class" value={homeworkForm.classId} onChange={(event) => setHomeworkForm({ ...homeworkForm, classId: event.target.value })}>{classes.map((item) => <MenuItem key={item._id} value={item._id}>{item.className} - {item.section}</MenuItem>)}</TextField>
          <TextField label="Due date" type="date" InputLabelProps={{ shrink: true }} value={homeworkForm.dueDate} onChange={(event) => setHomeworkForm({ ...homeworkForm, dueDate: event.target.value })} />
        </Stack></DialogContent>
        <DialogActions><Button onClick={closeDialog}>Cancel</Button><Button disabled={busy || !homeworkForm.title || !homeworkForm.description || !homeworkForm.subject || !homeworkForm.classId || !homeworkForm.dueDate} variant="contained" onClick={() => void saveHomework()}>{busy ? "Saving..." : "Assign"}</Button></DialogActions>
      </Dialog>
      <Dialog open={dialog === "announcement"} onClose={closeDialog} fullWidth maxWidth="sm">
        <DialogTitle>Post an announcement</DialogTitle><DialogContent><Stack spacing={2} sx={{ pt: 1 }}>
          <TextField label="Title" value={announcementForm.title} onChange={(event) => setAnnouncementForm({ ...announcementForm, title: event.target.value })} />
          <TextField label="Announcement" multiline minRows={4} value={announcementForm.description} onChange={(event) => setAnnouncementForm({ ...announcementForm, description: event.target.value })} />
          <TextField select label="Target class" value={announcementForm.classId} onChange={(event) => setAnnouncementForm({ ...announcementForm, classId: event.target.value })}>{classes.map((item) => <MenuItem key={item._id} value={item._id}>{item.className} - {item.section}</MenuItem>)}</TextField>
        </Stack></DialogContent><DialogActions><Button onClick={closeDialog}>Cancel</Button><Button disabled={busy || !announcementForm.title || !announcementForm.description || !announcementForm.classId} variant="contained" onClick={() => void saveAnnouncement()}>{busy ? "Publishing..." : "Publish"}</Button></DialogActions>
      </Dialog>
      <Dialog open={dialog === "message"} onClose={closeDialog} fullWidth maxWidth="sm">
        <DialogTitle>Message a class</DialogTitle><DialogContent><Stack spacing={2} sx={{ pt: 1 }}>
          <TextField label="Subject" value={messageForm.subject} onChange={(event) => setMessageForm({ ...messageForm, subject: event.target.value })} />
          <TextField label="Message" multiline minRows={4} value={messageForm.message} onChange={(event) => setMessageForm({ ...messageForm, message: event.target.value })} />
          <TextField select label="Class" value={messageForm.classId} onChange={(event) => {
            const classId = event.target.value;
            setRecipients([]);
            setMessageForm((current) => ({ ...current, classId, recipientIds: [] }));
            if (classId) void apiRequest<{ recipients: RecipientItem[] }>(`/classes/${classId}/recipients`).then((result) => setRecipients(result.recipients)).catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Could not load class recipients."));
          }}>{classes.map((item) => <MenuItem key={item._id} value={item._id}>{item.className} - {item.section}</MenuItem>)}</TextField>
          <TextField select SelectProps={{ multiple: true }} label="Recipients" value={messageForm.recipientIds} disabled={!messageForm.classId} onChange={(event) => {
            const value = event.target.value;
            setMessageForm({ ...messageForm, recipientIds: Array.isArray(value) ? value : value.split(",") });
          }} helperText="Choose verified students in this section and/or their linked parents.">
            {recipients.map((recipient) => <MenuItem key={recipient._id} value={recipient._id}>{recipient.role}: {recipient.fullName} · {recipient.email}</MenuItem>)}
          </TextField>
          <Stack direction="row" spacing={1}><TextField select label="AI provider" size="small" value={aiProvider} onChange={(event) => setAiProvider(event.target.value)}><MenuItem value="gemini">Gemini</MenuItem><MenuItem value="nemotron">Nemotron</MenuItem></TextField><Button startIcon={<AutoAwesome />} disabled={busy || !messageForm.message} onClick={() => void improveDraft()}>Improve with AI</Button></Stack>
          {aiDraft && <Alert severity="info">AI draft inserted. Review and edit it before sending.</Alert>}
        </Stack></DialogContent><DialogActions><Button onClick={closeDialog}>Cancel</Button><Button disabled={busy || !messageForm.subject || !messageForm.message || !messageForm.recipientIds.length} variant="contained" onClick={() => void saveMessage()}>{busy ? "Sending..." : "Send message"}</Button></DialogActions>
      </Dialog>
      <Dialog open={dialog === "class"} onClose={closeDialog} fullWidth maxWidth="sm">
        <DialogTitle>Create a class section</DialogTitle>
        <DialogContent><Stack spacing={2} sx={{ pt: 1 }}>
          <TextField label="Class name" value={classForm.className} onChange={(event) => setClassForm((current) => ({ ...current, className: event.target.value }))} inputProps={{ maxLength: 100 }} />
          <TextField label="Section" value={classForm.section} onChange={(event) => setClassForm((current) => ({ ...current, section: event.target.value }))} inputProps={{ maxLength: 32 }} />
          <TextField label="Academic year" value={classForm.academicYear} onChange={(event) => setClassForm((current) => ({ ...current, academicYear: event.target.value }))} inputProps={{ maxLength: 20 }} />
          <Alert severity="info">You will be assigned as the teacher. A school administrator must assign students to this section.</Alert>
        </Stack></DialogContent>
        <DialogActions><Button onClick={closeDialog}>Cancel</Button><Button variant="contained" disabled={busy || !classForm.className.trim() || !classForm.section.trim() || !classForm.academicYear.trim()} onClick={() => void createClassSection()}>{busy ? "Creating…" : "Create section"}</Button></DialogActions>
      </Dialog>
      <Dialog open={dialog === "enrollment"} onClose={closeDialog} fullWidth maxWidth="sm">
        <DialogTitle>Add students to this section</DialogTitle>
        <DialogContent><Stack spacing={2} sx={{ pt: 1 }}>
          <Typography variant="body2" color="text.secondary">Active students who are unassigned or already in one of your sections are eligible.</Typography>
          <TextField select SelectProps={{ multiple: true }} label="Students" value={enrollmentIds} onChange={(event) => {
            const value = event.target.value;
            setEnrollmentIds(Array.isArray(value) ? value : value.split(","));
          }}>
            {eligibleStudents
              .filter((student) => !classes.find((schoolClass) => schoolClass._id === enrollmentClassId)?.studentIds.includes(student._id))
              .map((student) => <MenuItem key={student._id} value={student._id}>{student.fullName} · {student.email}</MenuItem>)}
          </TextField>
          {!eligibleStudents.some((student) => !classes.find((schoolClass) => schoolClass._id === enrollmentClassId)?.studentIds.includes(student._id)) &&
            <Typography variant="body2" color="text.secondary">No eligible students available to add.</Typography>}
        </Stack></DialogContent>
        <DialogActions><Button onClick={closeDialog}>Cancel</Button><Button disabled={busy || !enrollmentIds.length} variant="contained" onClick={() => void saveEnrollment()}>{busy ? "Adding..." : "Add students"}</Button></DialogActions>
      </Dialog>
      <ProfileEditDialog
        user={profileEditorOpen ? profile : null}
        onClose={() => setProfileEditorOpen(false)}
        onSave={saveOwnProfile}
      />
      <Snackbar open={!!toast} autoHideDuration={6000} onClose={() => setToast("")} message={toast} />
    </div>
  );
}
