// While true, local changes are NOT sent to the server. Set during sign-out and while the server's data is being loaded, so a cleared or half-loaded
// browser can never overwrite someone's account.
let suspended = true;

export const syncSuspended = () => suspended;
export const suspendSync = () => void (suspended = true);
export const resumeSync = () => void (suspended = false);
