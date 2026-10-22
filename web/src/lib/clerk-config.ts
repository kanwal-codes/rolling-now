/** True when both Clerk keys are present. Everything that touches Clerk checks this, so the app still runs without sign-in. */
export const clerkConfigured = !!process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY && !!process.env.CLERK_SECRET_KEY;
