import { useEffect, useMemo, useState } from "react";
import { yupResolver } from "@hookform/resolvers/yup";
import { Alert, Button, Checkbox, Dialog, DialogActions, DialogContent, DialogTitle, FormControl, InputLabel, ListItemText, MenuItem, Select, Stack } from "@mui/material";
import { Controller, useForm } from "react-hook-form";
import * as yup from "yup";
import type { Profile } from "../types";

export interface AdminClass {
  _id: string;
  className: string;
  section: string;
  academicYear: string;
  teacherIds: string[];
}

interface AssignmentForm {
  classIds: string[];
}

const schema = yup.object({
  classIds: yup.array().of(yup.string().required()).min(1, "Choose at least one class.").required()
});

export default function TeacherClassAssignmentDialog({
  teacher,
  classes,
  onClose,
  onSave
}: {
  teacher: Profile | null;
  classes: AdminClass[];
  onClose: () => void;
  onSave: (classIds: string[]) => Promise<void>;
}) {
  const [requestError, setRequestError] = useState("");
  const currentIds = useMemo(() => new Set(
    classes.filter((schoolClass) => schoolClass.teacherIds.includes(teacher?._id ?? "")).map((schoolClass) => schoolClass._id)
  ), [classes, teacher]);
  const availableClasses = classes.filter((schoolClass) => !currentIds.has(schoolClass._id));
  const { control, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<AssignmentForm>({
    resolver: yupResolver(schema),
    defaultValues: { classIds: [] }
  });

  useEffect(() => {
    if (teacher) {
      reset({ classIds: [] });
      setRequestError("");
    }
  }, [teacher, reset]);

  const submit = handleSubmit(async (values) => {
    setRequestError("");
    try {
      await onSave(values.classIds);
      onClose();
    } catch (reason) {
      setRequestError(reason instanceof Error ? reason.message : "Could not assign the classes.");
    }
  });

  return (
    <Dialog open={!!teacher} onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>Assign teacher classes</DialogTitle>
      {teacher && <form onSubmit={submit}>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <Alert severity="info">
              Currently assigned: {classes.filter((schoolClass) => currentIds.has(schoolClass._id))
                .map((schoolClass) => `${schoolClass.className} ${schoolClass.section}`).join(", ") || "none"}
            </Alert>
            {requestError && <Alert severity="error">{requestError}</Alert>}
            <FormControl fullWidth error={!!errors.classIds}>
              <InputLabel id="teacher-classes-label">Classes to add</InputLabel>
              <Controller
                name="classIds"
                control={control}
                render={({ field }) => <Select
                  {...field}
                  labelId="teacher-classes-label"
                  label="Classes to add"
                  multiple
                  renderValue={(selected) => selected
                    .map((id) => classes.find((schoolClass) => schoolClass._id === id))
                    .filter((schoolClass): schoolClass is AdminClass => !!schoolClass)
                    .map((schoolClass) => `${schoolClass.className} ${schoolClass.section}`)
                    .join(", ")}
                >
                  {availableClasses.map((schoolClass) => <MenuItem key={schoolClass._id} value={schoolClass._id}>
                    <Checkbox checked={field.value.includes(schoolClass._id)} />
                    <ListItemText primary={`${schoolClass.className} ${schoolClass.section}`} secondary={schoolClass.academicYear} />
                  </MenuItem>)}
                </Select>}
              />
              {errors.classIds?.message && <Alert severity="error">{errors.classIds.message}</Alert>}
            </FormControl>
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="contained" disabled={isSubmitting || !availableClasses.length}>
            {isSubmitting ? "Assigning…" : "Assign classes"}
          </Button>
        </DialogActions>
      </form>}
    </Dialog>
  );
}
