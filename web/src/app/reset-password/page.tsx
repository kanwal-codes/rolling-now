import { ResetPasswordForm } from "@/components/password-forms";
import { StatusPage } from "@/components/status-page";
import { authConfigured } from "@/lib/supabase-auth";

export const metadata = { title: "Choose a new password · Rolling Now" };

export default function Page() {
  if (!process.env.API_URL || !authConfigured()) return <StatusPage title="Accounts are not set up here." body="This copy of Rolling Now is not connected to sign-in, so everything stays in this browser." />;
  return <ResetPasswordForm />;
}
