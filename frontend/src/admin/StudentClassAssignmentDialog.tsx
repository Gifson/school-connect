import { useEffect, useState } from "react";
import {
  Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, FormControl, InputLabel,
  MenuItem, Select, Stack
} from "@mui/material";
import type { Profile } from "../types";
import type { AdminClass } from "./TeacherClassAssignmentDialog";

export default function StudentClassAssignmentDialog({
  student,
  classes,
  onClose,
  onSave
}: {
  student: Profile | null;
  classes: AdminClass[];
  onClose: () => void;
  onSave: (classId: string) => Promise<void>;
}) {
  const [classId, setClassId] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setClassId(student?.classId ?? "");
    setError("");
  }, [student]);

  const save = async () => {
    if (!classId) {
      setError("Choose a class section.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      await onSave(classId);
      onClose();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not assign the class.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={!!student} onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>Assign student to a class</DialogTitle>
      {student && <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          {error && <Alert severity="error">{error}</Alert>}
          <FormControl fullWidth>
            <InputLabel id="student-class-label">Class section</InputLabel>
            <Select
              labelId="student-class-label"
              label="Class section"
              value={classId}
              onChange={(event) => setClassId(event.target.value)}
            >
              {classes.map((schoolClass) => <MenuItem key={schoolClass._id} value={schoolClass._id}>
                {schoolClass.className} · Section {schoolClass.section} · {schoolClass.academicYear}
              </MenuItem>)}
            </Select>
          </FormControl>
          {!classes.length && <Alert severity="info">Create a class section or assign a teacher to an existing class first.</Alert>}
        </Stack>
      </DialogContent>}
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" disabled={saving || !classes.length || !classId || classId === student?.classId} onClick={() => void save()}>
          {saving ? "Assigning…" : "Assign class"}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
