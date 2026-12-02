import { useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { yupResolver } from "@hookform/resolvers/yup";
import { Alert, Box, Button, Divider, MenuItem, Stack, TextField, Typography } from "@mui/material";
import { createUserWithEmailAndPassword, getAdditionalUserInfo, GoogleAuthProvider, sendEmailVerification, sendPasswordResetEmail, signInWithEmailAndPassword, signInWithPopup, signOut, updateProfile } from "firebase/auth";
import { useForm } from "react-hook-form";
import * as yup from "yup";
import { auth } from "./firebase";
import { firebaseConfigured } from "./firebase";
import { apiRequest } from "./api";
import { useAuth } from "./auth";
import { getAccountPath } from "./accountRouting";
import { clearRegistrationIntent, setRegistrationIntent } from "./features/auth/registrationIntent";
import type { RegistrationRole } from "./types";

type Values = { fullName?: string; email: string; password?: string; requestedRole?: RegistrationRole; phone?: string };

export default function AuthPage() {
  const location = useLocation();
  const { pathname } = location;
  const navigate = useNavigate();
  const { user, profile, loading } = useAuth();
  const mode = pathname === "/register" ? "register" : pathname === "/forgot-password" ? "forgot" : "login";
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [creatingPublicAccount, setCreatingPublicAccount] = useState(false);
  const accountCreatedState = location.state as {
    accountCreated?: boolean;
    accountMessage?: string;
    emailVerificationRequired?: boolean;
  } | null;
  const accountCreated = accountCreatedState?.accountCreated === true;
  const schema = yup.object({
    fullName: mode === "register" ? yup.string().trim().required("Enter your name.") : yup.string().optional(),
    email: yup.string().trim().email("Enter a valid email address.").required("Enter your email."),
    password: mode === "forgot" ? yup.string().optional() : yup.string().min(8, "Use at least 8 characters.").required("Enter your password."),
    requestedRole: mode === "register"
      ? yup.mixed<RegistrationRole>().oneOf(["student", "teacher", "parent"]).required("Choose an account type.")
      : yup.mixed<RegistrationRole>().optional(),
    phone: yup.string().trim().max(32, "Phone number must be 32 characters or fewer.").optional()
  });
  const { register, handleSubmit, getValues, formState: { errors, isSubmitting } } = useForm<Values>({
    resolver: yupResolver(schema),
    defaultValues: { requestedRole: "student" }
  });

  if (!loading && user && auth.currentUser && profile && !accountCreated && !creatingPublicAccount) {
    return <Navigate to={getAccountPath(profile, user.emailVerified)} replace />;
  }
  const clearAlerts = () => { setError(""); setNotice(""); };

  const submit = async (values: Values) => {
    clearAlerts();
    try {
      if (mode === "register") {
        const registration = {
          fullName: values.fullName!.trim(),
          requestedRole: values.requestedRole ?? "student",
          ...(values.phone?.trim() ? { phone: values.phone.trim() } : {})
        };
        setCreatingPublicAccount(true);
        setRegistrationIntent(registration);
        const credential = await createUserWithEmailAndPassword(auth, values.email, values.password!);
        await updateProfile(credential.user, { displayName: registration.fullName });
        const accountMessages: string[] = [];
        try {
          await sendEmailVerification(credential.user);
        } catch (reason) {
          accountMessages.push(`Verification email could not be sent: ${reason instanceof Error ? reason.message : "unknown error"}`);
        }
        try {
          await apiRequest("/auth/sync", { method: "POST", body: JSON.stringify(registration) });
        } catch (reason) {
          accountMessages.push(`School profile sync will retry after sign-in: ${reason instanceof Error ? reason.message : "unknown error"}`);
        }
        await signOut(auth);
        setCreatingPublicAccount(false);
        navigate("/login", {
          replace: true,
          state: {
            accountCreated: true,
            emailVerificationRequired: true,
            ...(accountMessages.length ? { accountMessage: accountMessages.join(" ") } : {})
          }
        });
      } else if (mode === "forgot") {
        await sendPasswordResetEmail(auth, values.email);
        setNotice("If an account exists for that email, a password reset link has been sent.");
      } else {
        if (accountCreated) navigate("/login", { replace: true, state: null });
        await signInWithEmailAndPassword(auth, values.email, values.password!);
      }
    } catch (reason) {
      setCreatingPublicAccount(false);
      if (mode === "register" && !auth.currentUser) clearRegistrationIntent();
      setError(reason instanceof Error ? reason.message.replace(/^Firebase:\s*/, "").replace(/\s*\(auth\/[^)]+\)\.?$/, "") : "Something went wrong. Please try again.");
    }
  };

  const googleSignIn = async () => {
    clearAlerts();
    const isRegistration = mode === "register";
    if (isRegistration) setCreatingPublicAccount(true);
    try {
      if (mode === "register") {
        setRegistrationIntent({
          requestedRole: getValues("requestedRole") ?? "student",
          ...(getValues("fullName")?.trim() ? { fullName: getValues("fullName")!.trim() } : {}),
          ...(getValues("phone")?.trim() ? { phone: getValues("phone")!.trim() } : {})
        });
      } else {
        clearRegistrationIntent();
      }
      const credential = await signInWithPopup(auth, new GoogleAuthProvider());
      if (isRegistration && getAdditionalUserInfo(credential)?.isNewUser) {
        const registration = {
          fullName: getValues("fullName")?.trim() || credential.user.displayName || "School user",
          requestedRole: getValues("requestedRole") ?? "student",
          ...(getValues("phone")?.trim() ? { phone: getValues("phone")!.trim() } : {})
        };
        const accountMessages: string[] = [];
        try {
          await apiRequest("/auth/sync", { method: "POST", body: JSON.stringify(registration) });
        } catch (reason) {
          accountMessages.push(`School profile sync will retry after sign-in: ${reason instanceof Error ? reason.message : "unknown error"}`);
        }
        await signOut(auth);
        setCreatingPublicAccount(false);
        navigate("/login", {
          replace: true,
          state: {
            accountCreated: true,
            emailVerificationRequired: !credential.user.emailVerified,
            ...(accountMessages.length ? { accountMessage: accountMessages.join(" ") } : {})
          }
        });
      } else {
        setCreatingPublicAccount(false);
      }
    } catch (reason) {
      setCreatingPublicAccount(false);
      if (!auth.currentUser) clearRegistrationIntent();
      setError(reason instanceof Error ? reason.message.replace(/^Firebase:\s*/, "").replace(/\s*\(auth\/[^)]+\)\.?$/, "") : "Google sign-in failed.");
    }
  };

  const title = mode === "register" ? "Create your account" : mode === "forgot" ? "Reset your password" : "Welcome back";
  return (
    <main className="auth-shell">
      <aside className="auth-aside">
        <div>
          <div className="brand-mark">S</div>
          <h1>Better school days start together.</h1>
          <p>One connected space for students, teachers, and families to stay in sync.</p>
        </div>
        <div className="aside-foot">A brighter way to learn, teach, and grow.</div>
      </aside>
      <section className="auth-card-wrap">
        <Box component="form" className="auth-card" onSubmit={handleSubmit(submit)} noValidate>
          <Typography className="eyebrow">SMART SCHOOL CONNECT</Typography>
          <Typography variant="h4" sx={{ fontWeight: 800, fontFamily: "Manrope", mt: 1, mb: 1 }}>{title}</Typography>
          <Typography color="text.secondary" sx={{ mb: 3 }}>
            {mode === "register" ? "Get started with your school community." : mode === "forgot" ? "We’ll email you a secure reset link." : "Sign in to pick up where you left off."}
          </Typography>
          {!firebaseConfigured && <Alert severity="warning" sx={{ mb: 2 }}>Set the Firebase client values in frontend/.env to enable authentication.</Alert>}
          {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
          {accountCreated && <Alert severity="success" sx={{ mb: 2 }}>
            {accountCreatedState?.emailVerificationRequired === false
              ? "Account created and signed out. Sign in with your new account to continue."
              : "Account created and signed out. Sign in with your new account, then verify your email to continue."}
          </Alert>}
          {accountCreatedState?.accountMessage && <Alert severity="warning" sx={{ mb: 2 }}>{accountCreatedState.accountMessage}</Alert>}
          {notice && <Alert severity="success" sx={{ mb: 2 }}>{notice}</Alert>}
          <Stack spacing={2}>
            {mode === "register" && <TextField label="Full name" autoComplete="name" {...register("fullName")} error={!!errors.fullName} helperText={errors.fullName?.message} />}
            <TextField label="Email address" type="email" autoComplete="email" {...register("email")} error={!!errors.email} helperText={errors.email?.message} />
            {mode === "register" && <>
              <TextField select label="Account type" defaultValue="student" {...register("requestedRole")} error={!!errors.requestedRole} helperText={errors.requestedRole?.message}>
                <MenuItem value="student">Student</MenuItem>
                <MenuItem value="teacher">Teacher</MenuItem>
                <MenuItem value="parent">Parent</MenuItem>
              </TextField>
              <TextField label="Phone number (optional)" type="tel" autoComplete="tel" {...register("phone")} error={!!errors.phone} helperText={errors.phone?.message} />
            </>}
            {mode !== "forgot" && <TextField label="Password" type="password" autoComplete={mode === "register" ? "new-password" : "current-password"} {...register("password")} error={!!errors.password} helperText={errors.password?.message} />}
            <Button type="submit" variant="contained" size="large" disabled={!firebaseConfigured || isSubmitting} sx={{ py: 1.4 }}>
              {mode === "register" ? "Create account" : mode === "forgot" ? "Send reset link" : "Sign in"}
            </Button>
          </Stack>
          {(mode === "login" || mode === "register") && <>
            {mode === "login" && <Box sx={{ textAlign: "right", mt: 1 }}><Link to="/forgot-password">Forgot password?</Link></Box>}
            <Divider sx={{ my: 2 }}>or</Divider>
            <Button fullWidth size="large" variant="outlined" disabled={!firebaseConfigured} onClick={googleSignIn}>
              {mode === "register" ? "Create account with Google" : "Continue with Google"}
            </Button>
          </>}
          <Typography variant="body2" color="text.secondary" sx={{ textAlign: "center", mt: 3 }}>
            {mode === "register" ? <>Already have an account? <Link to="/login">Sign in</Link></> : mode === "forgot" ? <Link to="/login">Back to sign in</Link> : <>New to Smart School? <Link to="/register">Create an account</Link></>}
          </Typography>
        </Box>
      </section>
    </main>
  );
}
