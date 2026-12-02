import { useEffect, useState } from "react";
import { yupResolver } from "@hookform/resolvers/yup";
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, Stack, TextField } from "@mui/material";
import { useForm } from "react-hook-form";
import * as yup from "yup";
import type { Profile } from "../types";

interface ProfileForm {
  fullName: string;
  phone: string;
  profileImage: string;
}

const schema = yup.object({
  fullName: yup.string().trim().min(1).max(120).defined(),
  phone: yup.string().trim().max(32).defined(),
  profileImage: yup.string().max(2048).defined().test(
    "url-or-empty",
    "Enter a valid profile image URL.",
    (value) => value === "" || yup.string().url().isValidSync(value)
  )
});

export default function ProfileEditDialog({
  user,
  onClose,
  onSave
}: {
  user: Profile | null;
  onClose: () => void;
  onSave: (values: ProfileForm) => Promise<void>;
}) {
  const [requestError, setRequestError] = useState("");
  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<ProfileForm>({
    resolver: yupResolver(schema)
  });

  useEffect(() => {
    if (user) {
      reset({
        fullName: user.fullName,
        phone: user.phone ?? "",
        profileImage: user.profileImage ?? ""
      });
      setRequestError("");
    }
  }, [user, reset]);

  const submit = handleSubmit(async (values) => {
    try {
      await onSave(values);
      onClose();
    } catch (reason) {
      setRequestError(reason instanceof Error ? reason.message : "Could not update the profile.");
    }
  });

  return (
    <Dialog open={!!user} onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>Edit permitted profile fields</DialogTitle>
      {user && <form onSubmit={submit}>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <Alert severity="info">Email, Firebase identity, role, and account status are managed separately.</Alert>
            {requestError && <Alert severity="error">{requestError}</Alert>}
            <TextField label="Full name" {...register("fullName")} error={!!errors.fullName} helperText={errors.fullName?.message} />
            <TextField label="Phone" {...register("phone")} error={!!errors.phone} helperText={errors.phone?.message} />
            <TextField label="Profile image URL" {...register("profileImage")} error={!!errors.profileImage} helperText={errors.profileImage?.message} />
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="contained" disabled={isSubmitting}>{isSubmitting ? "Saving…" : "Save profile"}</Button>
        </DialogActions>
      </form>}
    </Dialog>
  );
}
