import { useEffect, useState } from "react";
import { yupResolver } from "@hookform/resolvers/yup";
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, Stack, TextField } from "@mui/material";
import { useForm } from "react-hook-form";
import * as yup from "yup";
import type { Profile } from "../types";

interface RejectionForm {
  reason: string;
}

const schema = yup.object({ reason: yup.string().trim().max(500).defined() });

export default function ApprovalDialog({
  user,
  onClose,
  onApprove,
  onReject
}: {
  user: Profile | null;
  onClose: () => void;
  onApprove: () => Promise<void>;
  onReject: (reason: string) => Promise<void>;
}) {
  const [requestError, setRequestError] = useState("");
  const [approving, setApproving] = useState(false);
  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<RejectionForm>({
    resolver: yupResolver(schema),
    defaultValues: { reason: "" }
  });

  useEffect(() => {
    if (user) {
      reset({ reason: "" });
      setRequestError("");
      setApproving(false);
    }
  }, [user, reset]);

  const approve = async () => {
    if (!user) return;
    setRequestError("");
    setApproving(true);
    try {
      await onApprove();
      onClose();
    } catch (reason) {
      setRequestError(reason instanceof Error ? reason.message : "Could not approve this registration.");
    } finally {
      setApproving(false);
    }
  };
  const reject = handleSubmit(async ({ reason }) => {
    if (!user) return;
    if (!reason.trim()) {
      setRequestError("Enter a reason before rejecting this registration.");
      return;
    }
    setRequestError("");
    try {
      await onReject(reason.trim());
      onClose();
    } catch (reason) {
      setRequestError(reason instanceof Error ? reason.message : "Could not reject this registration.");
    }
  });

  return (
    <Dialog open={!!user} onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>Review registration</DialogTitle>
      {user && <form onSubmit={reject}>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <Alert severity={user.emailVerified ? "info" : "warning"}>
              {user.fullName} requested {user.requestedRole ?? user.role}. {user.emailVerified ? "Email is verified." : "Email verification is required before approval."}
            </Alert>
            {requestError && <Alert severity="error">{requestError}</Alert>}
            <TextField
              label="Reason for rejection"
              multiline
              minRows={2}
              {...register("reason")}
              error={!!errors.reason}
              helperText={errors.reason?.message ?? "Required only when rejecting; maximum 500 characters."}
            />
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={onClose}>Cancel</Button>
          <Button color="error" type="submit" disabled={isSubmitting}>Reject</Button>
          <Button variant="contained" disabled={isSubmitting || approving || !user.emailVerified} onClick={() => void approve()}>
            {isSubmitting || approving ? "Saving…" : "Approve"}
          </Button>
        </DialogActions>
      </form>}
    </Dialog>
  );
}
