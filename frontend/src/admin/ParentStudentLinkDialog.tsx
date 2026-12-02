import { useEffect, useMemo, useState } from "react";
import { yupResolver } from "@hookform/resolvers/yup";
import { Alert, Button, Checkbox, Dialog, DialogActions, DialogContent, DialogTitle, FormControl, InputLabel, ListItemText, MenuItem, Select, Stack } from "@mui/material";
import { Controller, useForm } from "react-hook-form";
import * as yup from "yup";
import type { Profile } from "../types";

interface LinkForm {
  studentIds: string[];
  relationship: string;
}

const schema = yup.object({
  studentIds: yup.array().of(yup.string().required()).min(1, "Choose at least one student.").required(),
  relationship: yup.string().trim().min(1).max(40).required("Choose the relationship.")
});

export default function ParentStudentLinkDialog({
  parent,
  students,
  onClose,
  onSave
}: {
  parent: Profile | null;
  students: Profile[];
  onClose: () => void;
  onSave: (studentIds: string[], relationship: string) => Promise<void>;
}) {
  const [requestError, setRequestError] = useState("");
  const linkedIds = useMemo(() => new Set(parent?.linkedChildren ?? []), [parent]);
  const availableStudents = students.filter((student) => !linkedIds.has(student._id));
  const { control, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<LinkForm>({
    resolver: yupResolver(schema),
    defaultValues: { studentIds: [], relationship: "parent" }
  });

  useEffect(() => {
    if (parent) {
      reset({ studentIds: [], relationship: "parent" });
      setRequestError("");
    }
  }, [parent, reset]);

  const submit = handleSubmit(async (values) => {
    setRequestError("");
    try {
      await onSave(values.studentIds, values.relationship);
      onClose();
    } catch (reason) {
      setRequestError(reason instanceof Error ? reason.message : "Could not link the students.");
    }
  });

  return (
    <Dialog open={!!parent} onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>Link students to parent</DialogTitle>
      {parent && <form onSubmit={submit}>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <Alert severity="info">
              Already linked: {(parent.linkedChildren ?? []).length}. Only active student profiles can be linked.
            </Alert>
            {requestError && <Alert severity="error">{requestError}</Alert>}
            <FormControl fullWidth error={!!errors.studentIds}>
              <InputLabel id="parent-students-label">Students</InputLabel>
              <Controller
                name="studentIds"
                control={control}
                render={({ field }) => <Select
                  {...field}
                  labelId="parent-students-label"
                  label="Students"
                  multiple
                  renderValue={(selected) => selected
                    .map((id) => students.find((student) => student._id === id)?.fullName ?? id)
                    .join(", ")}
                >
                  {availableStudents.map((student) => <MenuItem key={student._id} value={student._id}>
                    <Checkbox checked={field.value.includes(student._id)} />
                    <ListItemText primary={student.fullName} secondary={student.email} />
                  </MenuItem>)}
                </Select>}
              />
              {errors.studentIds?.message && <Alert severity="error">{errors.studentIds.message}</Alert>}
            </FormControl>
            <FormControl fullWidth>
              <InputLabel id="relationship-label">Relationship</InputLabel>
              <Controller
                name="relationship"
                control={control}
                render={({ field }) => <Select labelId="relationship-label" label="Relationship" {...field}>
                  <MenuItem value="parent">Parent</MenuItem>
                  <MenuItem value="mother">Mother</MenuItem>
                  <MenuItem value="father">Father</MenuItem>
                  <MenuItem value="guardian">Guardian</MenuItem>
                  <MenuItem value="other">Other</MenuItem>
                </Select>}
              />
            </FormControl>
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="contained" disabled={isSubmitting || !availableStudents.length}>
            {isSubmitting ? "Linking…" : "Link students"}
          </Button>
        </DialogActions>
      </form>}
    </Dialog>
  );
}
