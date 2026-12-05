// The errors deleteMyAccount (./actions.ts) gives, as code -> English. They live here because a "use server" file
// may only export async functions. DeleteAccountForm shows each in the host's language.
export const DELETE_ACCOUNT_MESSAGES = {
  demo: "The demo data can't be deleted.",
  email: "Type your email exactly as shown to confirm.",
  phone: "Type your phone number as shown to confirm.",
  plan: "We couldn't cancel your plan's renewal, so your account is still open. Try again, or cancel the plan from the Plan page first.",
  memberships: "We couldn't stop your clients' memberships from renewing, so your account is still open. Try again in a few minutes.",
  membershipsNoRazorpay: "Your clients still have memberships that renew through Razorpay. Reconnect Razorpay in Integrations, or cancel them immediately (not at the end of the billing cycle) in your Razorpay Dashboard, then delete your account.",
} as const;
