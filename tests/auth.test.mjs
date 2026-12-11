import { test } from "node:test";
import assert from "node:assert/strict";
import { SignJWT } from "jose";
import { normalizeLoginResponse } from "../lib/login-contract.ts";

const student = { id: "student-id", studentCode: "65000000001", fullName: "Test Student", email: "student@example.test" };

test("normalize EduTrack flat success without leaking other user fields", () => {
  const result = normalizeLoginResponse({
    success: true, token: "test-token", user: { email: student.email, student, requirePasswordChange: false, private: "omit" },
  });
  assert.deepEqual(result, { success: true, data: { token: "test-token", student } });
});

test("preserve previous nested success contract", () => {
  const value = { success: true, data: { token: "test-token", student } };
  assert.deepEqual(normalizeLoginResponse(value), value);
});

test("reject malformed, empty-token and missing-student responses", () => {
  for (const value of [null, {}, { success: false }, { success: true, token: "" },
    { success: true, token: "test", user: { email: student.email, student: null } }]) {
    assert.throws(() => normalizeLoginResponse(value), error => error.status === 502);
  }
});

test("do not establish login when a password change is required", () => {
  assert.throws(() => normalizeLoginResponse({
    success: true, token: "test", user: { email: student.email, student, requirePasswordChange: true },
  }), error => error.status === 403 && error.code === "PASSWORD_CHANGE_REQUIRED");
});

test("restore display identity for EduTrack claims, then clear it on logout", async () => {
  const values = new Map();
  globalThis.window = {};
  globalThis.localStorage = {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key),
  };
  globalThis.document = { cookie: "" };
  const auth = await import("../lib/auth.ts");
  const token = await new SignJWT({ userId: "user-id", email: student.email, name: student.fullName })
    .setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime("1h").sign(new Uint8Array(32));
  auth.setToken(token, true, student);
  assert.equal(auth.getAuthUser().studentCode, student.studentCode);
  assert.equal(auth.getAuthUser().sub, "user-id");
  assert.equal(auth.getAuthUser().fullName, student.fullName);
  // Stale metadata must not bleed into another account.
  const other = await new SignJWT({ email: "other@example.test" }).setProtectedHeader({ alg: "HS256" })
    .setExpirationTime("1h").sign(new Uint8Array(32));
  values.set("it_register_auth_token", other);
  assert.equal(auth.getAuthUser().studentCode, "");
  auth.removeToken();
  assert.equal(auth.getAuthUser(), null);
  assert.equal(values.size, 0);
  assert.match(document.cookie, /max-age=0/);
  delete globalThis.window;
  delete globalThis.localStorage;
  delete globalThis.document;
});
