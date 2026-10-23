import { AuthForm } from "@/components/auth-form";
import { StatusPage } from "@/components/status-page";
import { authConfigured } from "@/lib/supabase-auth";

export const metadata = { title: "Create account · Rolling Now" };

export default function Page() {
  if (!process.env.API_URL || !authConfigured()) return <StatusPage title="Accounts are not set up here." body="This copy of Rolling Now is not connected to the api, so everything stays in this browser." />;
  return <AuthForm mode="sign-up" />;
}
