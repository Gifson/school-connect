import { useEffect, useState } from "react";
import { yupResolver } from "@hookform/resolvers/yup";
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, Stack, TextField } from "@mui/material";
import { useForm } from "react-hook-form";
import * as yup from "yup";
import type { RegistrationRole } from "../types";

export interface NewSchoolUser {
  fullName: string;
  email: string;
  role: RegistrationRole;
  phone?: string;
}

const schema = yup.object({
  fullName: yup.string().trim().min(1).max(120).required("Enter the user's name."),
  email: yup.string().trim().email("Enter a valid email address.").required("Enter an email address."),
  role: yup.mixed<RegistrationRole>().oneOf(["student", "teacher", "parent"]).required("Choose an account type."),
  phone: yup.string().trim().max(32, "Phone number must be 32 characters or fewer.")
});

export default function CreateUserDialog({
  open,
  onClose,
  onCreate
}: {
  open: boolean;
  onClose: () => void;
  onCreate: (user: NewSchoolUser) => Promise<void>;
}) {
  const [requestError, setRequestError] = useState("");
  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<NewSchoolUser>({
    resolver: yupResolver(schema),
    defaultValues: { role: "student" }
  });

  useEffect(() => {
    if (open) {
      reset({ fullName: "", email: "", role: "student", phone: "" });
      setRequestError("");
    }
  }, [open, reset]);

  const submit = handleSubmit(async (values) => {
    try {
      await onCreate(values);
      onClose();
    } catch (reason) {
      setRequestError(reason instanceof Error ? reason.message : "Could not create the account.");
    }
  });

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>Create school account</DialogTitle>
      <form onSubmit={submit}>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <Alert severity="info">The user will receive secure password setup and email verification links. No password is created or stored here.</Alert>
            {requestError && <Alert severity="error">{requestError}</Alert>}
            <TextField label="Full name" autoComplete="name" {...register("fullName")} error={!!errors.fullName} helperText={errors.fullName?.message} />
            <TextField label="Email" type="email" autoComplete="email" {...register("email")} error={!!errors.email} helperText={errors.email?.message} />
            <TextField select label="Account type" defaultValue="student" {...register("role")} error={!!errors.role} helperText={errors.role?.message}>
              <MenuItem value="student">Student</MenuItem>
              <MenuItem value="teacher">Teacher</MenuItem>
              <MenuItem value="parent">Parent</MenuItem>
            </TextField>
            <TextField label="Phone number (optional)" type="tel" autoComplete="tel" {...register("phone")} error={!!errors.phone} helperText={errors.phone?.message} />
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="contained" disabled={isSubmitting}>{isSubmitting ? "Sending invitation…" : "Create and invite"}</Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}
