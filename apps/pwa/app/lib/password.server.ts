// Passwords are hashed with Better Auth's own function, so that an account created by an
// invitation signs in exactly like any other. `packages/core` never imports Better Auth: the
// web app passes this function to it.
export { hashPassword } from 'better-auth/crypto';
