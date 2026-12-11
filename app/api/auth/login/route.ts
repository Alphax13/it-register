import { createHash, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { loginStudent } from "@/lib/api";
import { loginSchema } from "@/lib/validation";
import type { ApiError } from "@/types";

const credentialsSchema = loginSchema.pick({ email: true, password: true });
const identitySchema = z.object({
  studentCode: z.string().min(1),
  fullName: z.string().min(1),
  email: z.email(),
});

function respond(body: object, status: number) {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

function fail(status: number, message: string) {
  return respond({ success: false, message }, status);
}

function hash(value: string) {
  return createHash("sha256").update(value).digest();
}

export async function POST(request: Request) {
  const integrationKey = process.env.IT_REGISTER_LOGIN_API_KEY;
  if (!integrationKey || !process.env.EDUTRACK_API_KEY) {
    return fail(503, "Login integration is unavailable");
  }

  const suppliedKey = request.headers.get("Authorization") ?? "";
  if (!timingSafeEqual(hash(suppliedKey), hash(`Bearer ${integrationKey}`))) {
    return fail(401, "Invalid integration credentials");
  }

  const contentType = request.headers.get("Content-Type")?.split(";")[0].trim();
  if (contentType?.toLowerCase() !== "application/json") {
    return fail(415, "Expected application/json");
  }

  const credentials = credentialsSchema.safeParse(
    await request.json().catch(() => null)
  );
  if (!credentials.success) {
    return fail(400, "A valid email and password are required");
  }

  try {
    const result = await loginStudent(credentials.data);
    if (result?.success === false) {
      return fail(401, "Invalid email or password");
    }

    const identity = identitySchema.safeParse(result?.data?.student);
    if (!result?.success || !result.data?.token || !identity.success) {
      return fail(502, "Invalid response from the login service");
    }

    return respond({ success: true, data: { student: identity.data } }, 200);
  } catch (error) {
    const status = (error as ApiError | null)?.status;
    if (status === 429) {
      return fail(429, "Too many login attempts");
    }
    if (status === 403) {
      return fail(403, "Please change your password in EduTrack first");
    }
    if (status === 400 || status === 401 || status === 404) {
      return fail(401, "Invalid email or password");
    }
    return fail(502, "Login service is unavailable");
  }
}
