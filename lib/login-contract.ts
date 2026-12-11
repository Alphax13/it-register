import { z } from "zod";
import type { LoginResponse } from "@/types";

const identity = z.object({
  studentCode: z.string().min(1),
  fullName: z.string().min(1),
  email: z.email(),
  id: z.string().optional(),
});

const legacy = z.object({
  success: z.literal(true),
  message: z.string().optional(),
  data: z.object({ token: z.string().min(1), student: identity }),
});

const edutrack = z.object({
  success: z.literal(true),
  token: z.string().min(1),
  user: z.object({
    email: z.email(),
    requirePasswordChange: z.boolean().optional(),
    student: z.object({ id: z.string(), studentCode: z.string().min(1), fullName: z.string().min(1) }),
  }),
});

// Normalize the existing EduTrack response once for the browser and integration API.
export function normalizeLoginResponse(value: unknown): LoginResponse {
  const current = edutrack.safeParse(value);
  if (current.success) {
    if (current.data.user.requirePasswordChange) {
      throw { status: 403, code: "PASSWORD_CHANGE_REQUIRED", message: "Please change your password in EduTrack first" };
    }
    return {
      success: true,
      data: { token: current.data.token, student: { ...current.data.user.student, email: current.data.user.email } },
    };
  }
  const previous = legacy.safeParse(value);
  if (previous.success) return previous.data;
  throw { status: 502, message: "Invalid response from the login service" };
}
