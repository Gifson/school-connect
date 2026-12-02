import { Navigate, Outlet } from "react-router-dom";
import type { Role } from "../types";
import { useAuth } from "../auth";
import UnauthorizedPage from "./UnauthorizedPage";

export default function RoleGuard({ roles }: { roles: Role[] }) {
  const { profile } = useAuth();
  if (!profile) return <Navigate to="/login" replace />;
  if (!roles.includes(profile.role)) return <UnauthorizedPage />;
  return <Outlet />;
}
