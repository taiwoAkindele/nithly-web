/**
 * The auth service, loaded on first use. The sign-in and unlock screens are in
 * the entry bundle; the service they call is not, until it is needed.
 */
export const loadAuthService = async () => (await import('./auth-service')).authService;
