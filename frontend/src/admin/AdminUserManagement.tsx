import { useCallback, useEffect, useMemo, useState } from "react";
import { signOut } from "firebase/auth";
import {
  Alert, Box, Button, Chip, Dialog, DialogContent, DialogTitle, Divider, FormControl, InputLabel,
  MenuItem, Paper, Select, Stack, Tab, Table, TableBody, TableCell, TableContainer, TableHead,
  TableRow, Tabs, TextField, Typography
} from "@mui/material";
import { AutoAwesome, Logout } from "@mui/icons-material";
import { useNavigate } from "react-router-dom";
import { apiRequest } from "../api";
import { auth } from "../firebase";
import { clearSchool, type AppDispatch } from "../store";
import { useDispatch } from "react-redux";
import type { Profile, RegistrationRole, Role } from "../types";
import ApprovalDialog from "./ApprovalDialog";
import CreateUserDialog, { type NewSchoolUser } from "./CreateUserDialog";
import ParentStudentLinkDialog from "./ParentStudentLinkDialog";
import ProfileEditDialog from "./ProfileEditDialog";
import StudentClassAssignmentDialog from "./StudentClassAssignmentDialog";
import TeacherClassAssignmentDialog, { type AdminClass } from "./TeacherClassAssignmentDialog";

type View = "overview" | "all" | "student" | "teacher" | "parent" | "pending" | "suspended" | "audit";

interface AuditEntry {
  _id: string;
  action: string;
  details: Record<string, unknown>;
  createdAt: string;
  actorId?: { fullName?: string; email?: string } | string;
  targetId?: { fullName?: string; email?: string } | string;
}

const views: Array<{ value: View; label: string }> = [
  { value: "overview", label: "Overview" },
  { value: "all", label: "All users" },
  { value: "student", label: "Students" },
  { value: "teacher", label: "Teachers" },
  { value: "parent", label: "Parents" },
  { value: "pending", label: "Pending approvals" },
  { value: "suspended", label: "Suspended accounts" },
  { value: "audit", label: "Audit history" }
];

const registrationRoles: RegistrationRole[] = ["student", "teacher", "parent"];

function roleOf(user: Profile): Role {
  return user.status === "pending" ? user.requestedRole ?? user.role : user.role;
}

function displayName(value: AuditEntry["actorId"]): string {
  return typeof value === "object" && value ? value.fullName ?? value.email ?? "School administrator" : "School administrator";
}

export default function AdminUserManagement() {
  const dispatch = useDispatch<AppDispatch>();
  const navigate = useNavigate();
  const [users, setUsers] = useState<Profile[]>([]);
  const [classes, setClasses] = useState<AdminClass[]>([]);
  const [audit, setAudit] = useState<AuditEntry[]>([]);
  const [view, setView] = useState<View>("overview");
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [reviewUser, setReviewUser] = useState<Profile | null>(null);
  const [linkParent, setLinkParent] = useState<Profile | null>(null);
  const [assignTeacher, setAssignTeacher] = useState<Profile | null>(null);
  const [assignStudent, setAssignStudent] = useState<Profile | null>(null);
  const [editUser, setEditUser] = useState<Profile | null>(null);
  const [viewUser, setViewUser] = useState<Profile | null>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [userResult, classResult, auditResult] = await Promise.all([
        apiRequest<{ users: Profile[] }>("/admin/users"),
        apiRequest<{ classes: AdminClass[] }>("/admin/classes"),
        apiRequest<{ audit: AuditEntry[] }>("/admin/audit")
      ]);
      setUsers(userResult.users);
      setClasses(classResult.classes);
      setAudit(auditResult.audit);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not load user management data.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void reload(); }, [reload]);

  const logout = async () => {
    setError("");
    try {
      await signOut(auth);
      dispatch(clearSchool());
      navigate("/login", { replace: true });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not sign out.");
    }
  };

  const pendingUsers = users.filter((user) => user.status === "pending");
  const filteredUsers = useMemo(() => {
    const text = search.trim().toLowerCase();
    return users.filter((user) => {
      if (view === "student" && roleOf(user) !== "student") return false;
      if (view === "teacher" && roleOf(user) !== "teacher") return false;
      if (view === "parent" && roleOf(user) !== "parent") return false;
      if (view === "pending" && user.status !== "pending") return false;
      if (view === "suspended" && user.status !== "suspended") return false;
      if (roleFilter !== "all" && roleOf(user) !== roleFilter) return false;
      if (statusFilter !== "all" && user.status !== statusFilter) return false;
      return !text || `${user.fullName} ${user.email}`.toLowerCase().includes(text);
    });
  }, [users, view, search, roleFilter, statusFilter]);

  const perform = async (operation: () => Promise<unknown>, successMessage: string) => {
    setError("");
    setNotice("");
    try {
      await operation();
      setNotice(successMessage);
      await reload();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The requested operation failed.");
      throw reason;
    }
  };

  const createUser = async (input: NewSchoolUser) => {
    await perform(
      () => apiRequest("/admin/users", { method: "POST", body: JSON.stringify(input) }),
      `Invitation sent to ${input.email}.`
    );
  };

  const approve = async (user: Profile) => {
    await perform(
      () => apiRequest(`/admin/users/${user._id}/approve`, { method: "PATCH" }),
      `${user.fullName} approved.`
    );
  };

  const reject = async (user: Profile, reason: string) => {
    await perform(
      () => apiRequest(`/admin/users/${user._id}/reject`, { method: "PATCH", body: JSON.stringify({ reason }) }),
      `${user.fullName} registration rejected.`
    );
  };

  const changeStatus = async (user: Profile, status: "active" | "suspended") => {
    await perform(
      () => apiRequest(`/admin/users/${user._id}/status`, { method: "PATCH", body: JSON.stringify({ status }) }),
      status === "active" ? `${user.fullName} reactivated.` : `${user.fullName} suspended.`
    );
  };

  const changeRole = async (user: Profile, role: RegistrationRole) => {
    await perform(
      () => apiRequest(`/admin/users/${user._id}/role`, { method: "PATCH", body: JSON.stringify({ role }) }),
      `${user.fullName}'s role updated.`
    );
  };

  const saveParentLinks = async (parent: Profile, studentIds: string[], relationship: string) => {
    await perform(
      () => apiRequest(`/admin/parents/${parent._id}/link-student`, {
        method: "POST",
        body: JSON.stringify({ studentIds, relationship })
      }),
      `Student relationship(s) linked to ${parent.fullName}.`
    );
  };

  const assignClasses = async (teacher: Profile, classIds: string[]) => {
    await perform(
      () => apiRequest(`/admin/teachers/${teacher._id}/assign-class`, {
        method: "POST",
        body: JSON.stringify({ classIds })
      }),
      `Classes assigned to ${teacher.fullName}.`
    );
  };

  const assignStudentClass = async (student: Profile, classId: string) => {
    await perform(
      () => apiRequest(`/users/${student._id}/relationships`, {
        method: "PATCH",
        body: JSON.stringify({ classId })
      }),
      `${student.fullName} assigned to a class.`
    );
  };

  const saveProfile = async (user: Profile, profile: { fullName: string; phone: string; profileImage: string }) => {
    await perform(
      () => apiRequest(`/admin/users/${user._id}/profile`, { method: "PATCH", body: JSON.stringify(profile) }),
      `${user.fullName}'s profile updated.`
    );
  };

  const visibleUsers = view !== "overview" && view !== "audit";
  const students = users.filter((user) => roleOf(user) === "student" && user.status === "active");
  const tabsValue = views.findIndex((item) => item.value === view);

  return (
    <Box sx={{ maxWidth: 1440, mx: "auto", px: { xs: 2, md: 4 }, py: { xs: 3, md: 5 } }}>
      <Stack direction={{ xs: "column", sm: "row" }} justifyContent="space-between" alignItems={{ sm: "center" }} spacing={2} sx={{ mb: 3 }}>
        <Box>
          <Typography variant="h4" fontWeight={800}>User management</Typography>
          <Typography color="text.secondary">Review registrations, manage school accounts and maintain verified relationships.</Typography>
        </Box>
        <Stack direction={{ xs: "column", sm: "row" }} spacing={1}>
          <Button variant="outlined" startIcon={<AutoAwesome />} onClick={() => navigate("/assistant")}>AI assistant</Button>
          <Button variant="outlined" color="inherit" startIcon={<Logout />} onClick={() => void logout()}>Sign out</Button>
          <Button variant="contained" onClick={() => setCreateOpen(true)}>Create user</Button>
        </Stack>
      </Stack>
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {notice && <Alert severity="success" sx={{ mb: 2 }}>{notice}</Alert>}

      <Paper sx={{ mb: 3 }}>
        <Tabs value={tabsValue} onChange={(_event, index: number) => setView(views[index].value)} variant="scrollable" scrollButtons="auto">
          {views.map((item) => <Tab key={item.value} label={item.value === "pending" && pendingUsers.length ? `${item.label} (${pendingUsers.length})` : item.label} />)}
        </Tabs>
      </Paper>

      {view === "overview" && <Stack spacing={3}>
        <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr 1fr", md: "repeat(4, 1fr)" }, gap: 2 }}>
          {[
            ["Total accounts", users.length],
            ["Students", users.filter((user) => roleOf(user) === "student").length],
            ["Teachers", users.filter((user) => roleOf(user) === "teacher").length],
            ["Parents", users.filter((user) => roleOf(user) === "parent").length],
            ["Pending approvals", pendingUsers.length],
            ["Suspended", users.filter((user) => user.status === "suspended").length],
            ["Unverified email", users.filter((user) => !user.emailVerified).length],
            ["Classes", classes.length]
          ].map(([label, count]) => <Paper key={label} sx={{ p: 2.5 }} variant="outlined">
            <Typography color="text.secondary" variant="body2">{label}</Typography>
            <Typography variant="h4" fontWeight={800}>{count}</Typography>
          </Paper>)}
        </Box>
        <Paper variant="outlined" sx={{ p: 3 }}>
          <Typography variant="h6" fontWeight={700} sx={{ mb: 1 }}>Pending registrations</Typography>
          {pendingUsers.length ? pendingUsers.slice(0, 5).map((user) => <Stack key={user._id} direction="row" justifyContent="space-between" alignItems="center" sx={{ py: 1 }}>
            <Box><Typography fontWeight={600}>{user.fullName}</Typography><Typography variant="body2" color="text.secondary">{user.requestedRole ?? user.role} · {user.email}</Typography></Box>
            <Button onClick={() => setReviewUser(user)}>Review</Button>
          </Stack>) : <Typography color="text.secondary">No registrations are waiting for approval.</Typography>}
        </Paper>
      </Stack>}

      {visibleUsers && <Stack spacing={2}>
        <Stack direction={{ xs: "column", md: "row" }} spacing={2}>
          <TextField label="Search name or email" value={search} onChange={(event) => setSearch(event.target.value)} fullWidth />
          <FormControl sx={{ minWidth: 160 }}>
            <InputLabel id="admin-role-filter">Role</InputLabel>
            <Select labelId="admin-role-filter" label="Role" value={roleFilter} onChange={(event) => setRoleFilter(event.target.value)}>
              <MenuItem value="all">All roles</MenuItem>
              {registrationRoles.map((role) => <MenuItem key={role} value={role}>{role}</MenuItem>)}
              <MenuItem value="admin">admin</MenuItem>
            </Select>
          </FormControl>
          <FormControl sx={{ minWidth: 180 }}>
            <InputLabel id="admin-status-filter">Status</InputLabel>
            <Select labelId="admin-status-filter" label="Status" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
              <MenuItem value="all">All statuses</MenuItem>
              {["pending", "active", "rejected", "suspended"].map((status) => <MenuItem key={status} value={status}>{status}</MenuItem>)}
            </Select>
          </FormControl>
        </Stack>
        <TableContainer component={Paper} variant="outlined">
          <Table size="small">
            <TableHead><TableRow>
              <TableCell>User</TableCell><TableCell>Requested/assigned role</TableCell><TableCell>Status</TableCell>
              <TableCell>Email verification</TableCell><TableCell>Created</TableCell><TableCell align="right">Actions</TableCell>
            </TableRow></TableHead>
            <TableBody>
              {loading && <TableRow><TableCell colSpan={6}>Loading accounts…</TableCell></TableRow>}
              {!loading && !filteredUsers.length && <TableRow><TableCell colSpan={6}>No matching accounts.</TableCell></TableRow>}
              {!loading && filteredUsers.map((user) => <TableRow key={user._id} hover>
                <TableCell><Typography fontWeight={600}>{user.fullName}</Typography><Typography variant="body2" color="text.secondary">{user.email}</Typography></TableCell>
                <TableCell>{user.status === "pending" ? user.requestedRole ?? user.role : user.role}</TableCell>
                <TableCell><Chip size="small" label={user.status} color={user.status === "active" ? "success" : user.status === "pending" ? "warning" : user.status === "suspended" || user.status === "rejected" ? "error" : "default"} /></TableCell>
                <TableCell>{user.emailVerified ? "Verified" : "Not verified"}</TableCell>
                <TableCell>{user.createdAt ? new Date(user.createdAt).toLocaleDateString() : "—"}</TableCell>
                <TableCell align="right">
                  <Stack direction="row" justifyContent="flex-end" flexWrap="wrap">
                    <Button size="small" onClick={() => setViewUser(user)}>View</Button>
                    <Button size="small" onClick={() => setEditUser(user)}>Edit</Button>
                    {user.role === "student" && user.status === "active" &&
                      <Button size="small" onClick={() => setAssignStudent(user)}>Assign class</Button>}
                    {user.status === "pending" && <Button size="small" onClick={() => setReviewUser(user)}>Review</Button>}
                    {(user.role === "parent" || user.requestedRole === "parent") && user.status !== "rejected" &&
                      <Button size="small" onClick={() => setLinkParent(user)}>Link children</Button>}
                    {(user.role === "teacher" || user.requestedRole === "teacher") && user.status !== "rejected" &&
                      <Button size="small" onClick={() => setAssignTeacher(user)}>Assign classes</Button>}
                    {user.role !== "admin" && user.status === "active" &&
                      <Button size="small" color="error" onClick={() => void changeStatus(user, "suspended").catch(() => undefined)}>Suspend</Button>}
                    {user.role !== "admin" && user.status === "suspended" &&
                      <Button size="small" color="success" onClick={() => void changeStatus(user, "active").catch(() => undefined)}>Reactivate</Button>}
                    {user.role !== "admin" && user.status === "active" && <FormControl size="small" sx={{ minWidth: 115, ml: 1 }}>
                      <Select value={user.role} aria-label={`Change role for ${user.fullName}`} onChange={(event) => {
                        const nextRole = event.target.value as RegistrationRole;
                        if (nextRole !== user.role) void changeRole(user, nextRole).catch(() => undefined);
                      }}>
                        {registrationRoles.map((role) => <MenuItem key={role} value={role}>{role}</MenuItem>)}
                      </Select>
                    </FormControl>}
                  </Stack>
                </TableCell>
              </TableRow>)}
            </TableBody>
          </Table>
        </TableContainer>
      </Stack>}

      {view === "audit" && <TableContainer component={Paper} variant="outlined">
        <Table size="small">
          <TableHead><TableRow><TableCell>Time</TableCell><TableCell>Administrator</TableCell><TableCell>Action</TableCell><TableCell>Target</TableCell><TableCell>Details</TableCell></TableRow></TableHead>
          <TableBody>
            {audit.map((entry) => <TableRow key={entry._id}>
              <TableCell>{new Date(entry.createdAt).toLocaleString()}</TableCell>
              <TableCell>{displayName(entry.actorId)}</TableCell>
              <TableCell>{entry.action}</TableCell>
              <TableCell>{displayName(entry.targetId)}</TableCell>
              <TableCell>{Object.entries(entry.details ?? {}).map(([key, value]) => `${key}: ${Array.isArray(value) ? value.join(", ") : String(value)}`).join(" · ")}</TableCell>
            </TableRow>)}
            {!audit.length && <TableRow><TableCell colSpan={5}>No audit events have been recorded.</TableCell></TableRow>}
          </TableBody>
        </Table>
      </TableContainer>}

      <CreateUserDialog open={createOpen} onClose={() => setCreateOpen(false)} onCreate={createUser} />
      <ApprovalDialog
        user={reviewUser}
        onClose={() => setReviewUser(null)}
        onApprove={() => reviewUser ? approve(reviewUser) : Promise.resolve()}
        onReject={(reason) => reviewUser ? reject(reviewUser, reason) : Promise.resolve()}
      />
      <ParentStudentLinkDialog
        parent={linkParent}
        students={students}
        onClose={() => setLinkParent(null)}
        onSave={(studentIds, relationship) => linkParent ? saveParentLinks(linkParent, studentIds, relationship) : Promise.resolve()}
      />
      <TeacherClassAssignmentDialog
        teacher={assignTeacher}
        classes={classes}
        onClose={() => setAssignTeacher(null)}
        onSave={(classIds) => assignTeacher ? assignClasses(assignTeacher, classIds) : Promise.resolve()}
      />
      <StudentClassAssignmentDialog
        student={assignStudent}
        classes={classes}
        onClose={() => setAssignStudent(null)}
        onSave={(classId) => assignStudent ? assignStudentClass(assignStudent, classId) : Promise.resolve()}
      />
      <ProfileEditDialog
        user={editUser}
        onClose={() => setEditUser(null)}
        onSave={(values) => editUser ? saveProfile(editUser, values) : Promise.resolve()}
      />
      <Dialog open={!!viewUser} onClose={() => setViewUser(null)} fullWidth maxWidth="sm">
        <DialogTitle>User profile</DialogTitle>
        {viewUser && <DialogContent>
          <Stack spacing={1} sx={{ py: 1 }}>
            <Typography variant="h6">{viewUser.fullName}</Typography>
            <Typography>{viewUser.email}</Typography>
            <Divider sx={{ my: 1 }} />
            <Typography>Role: {viewUser.role}</Typography>
            <Typography>Requested role: {viewUser.requestedRole ?? "—"}</Typography>
            <Typography>Status: {viewUser.status}</Typography>
            <Typography>Email verified: {viewUser.emailVerified ? "Yes" : "No"}</Typography>
            <Typography>Phone: {viewUser.phone || "—"}</Typography>
            <Typography>Linked children: {viewUser.linkedChildren?.length ?? 0}</Typography>
            {viewUser.rejectionReason && <Alert severity="warning">{viewUser.rejectionReason}</Alert>}
          </Stack>
        </DialogContent>}
      </Dialog>
    </Box>
  );
}
