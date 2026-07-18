/**
 * What this file does: Authenticates users and starts application sessions.
 * What calls it: `src/app/api/auth/login/route.ts`.
 * What it calls: `src/repositories/userRepository.ts`, `src/lib/auth/password.ts`, and `src/lib/auth/session.ts`.
 * One thing a junior engineer would likely get wrong when writing something similar: Mixing password verification into the route handler and making auth impossible to test without HTTP.
 */
import { AuthenticationError } from "@/lib/errors";
import { createAppSession } from "@/lib/auth/session";
import { verifyPassword } from "@/lib/auth/password";
import { userRepository } from "@/repositories/userRepository";

export const authService = {
  async login(input: { email: string; password: string }) {
    const user = await userRepository.findByEmail(input.email.toLowerCase());

    if (!user) {
      // ⚠️ SENIOR NOTE: Keep the failure message generic so the login endpoint does not become an email-enumeration oracle.
      throw new AuthenticationError("Invalid email or password");
    }

    const isValid = await verifyPassword(input.password, user.passwordHash);

    if (!isValid) {
      throw new AuthenticationError("Invalid email or password");
    }

    await createAppSession(user.id);

    return {
      id: user.id,
      email: user.email,
      displayName: user.displayName
    };
  }
};
