import { z } from "zod";
import { api } from "@/lib/api";
import type { ApiError, Student } from "@/types";

const validatedUser = z.object({
  valid: z.literal(true),
  user: z.object({ id: z.string().min(1), requirePasswordChange: z.boolean().optional() }),
});

const ownProfile = z.object({
  user: z.object({
    email: z.email(),
    student: z.object({
      id: z.string(), studentCode: z.string(), fullName: z.string(),
      email: z.string().nullable().optional(), phoneNumber: z.string().nullable().optional(),
      yearLevel: z.number().nullable().optional(), academicYear: z.string().nullable().optional(),
    }).nullable(),
  }),
});

function reply(body: object, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export async function GET(request: Request) {
  const authorization = request.headers.get("Authorization");
  const token = authorization?.match(/^Bearer ([^\s]+)$/i)?.[1];
  if (!token) return reply({ success: false, message: "Authentication required" }, 401);
  if (!process.env.EDUTRACK_API_KEY) return reply({ success: false, message: "Profile service is unavailable" }, 503);

  try {
    // Never select a user from client input or from an unverified JWT payload.
    const validation = await api.post<unknown>("/api/external/auth/validate-token", { token });
    const identity = validatedUser.safeParse(validation.data);
    if (!identity.success) return reply({ success: false, message: "Invalid session" }, 401);
    if (identity.data.user.requirePasswordChange) {
      return reply({ success: false, message: "Please change your password in EduTrack first" }, 403);
    }
    const response = await api.get<unknown>(`/api/external/users/${encodeURIComponent(identity.data.user.id)}`);
    const parsed = ownProfile.safeParse(response.data);
    if (!parsed.success) return reply({ success: false, message: "Invalid profile response" }, 502);
    const student = parsed.data.user.student;
    if (!student) return reply({ success: false, message: "Student access required" }, 403);
    // The existing EduTrack user endpoint returns only these profile fields.
    // Unknown fields stay empty rather than inventing academic or personal data.
    const profile: Student = {
      id: student.id, studentCode: student.studentCode, fullName: student.fullName,
      email: student.email || parsed.data.user.email, phoneNumber: student.phoneNumber ?? "",
      yearLevel: student.yearLevel ?? 0, academicYear: student.academicYear ?? "",
      nickname: "", birthDate: "", nationalId: "", address: "", guardianName: "",
      guardianPhone: "", section: "", classGroupLabel: "", cohortYear: "", type: "",
    };
    return reply({ success: true, data: profile });
  } catch (error) {
    const status = (error as ApiError | null)?.status;
    if (status === 401 || status === 403 || status === 429) {
      return reply({ success: false, message: status === 429 ? "Too many requests" : "Session is not authorized" }, status);
    }
    return reply({ success: false, message: "Profile service is unavailable" }, 502);
  }
}
