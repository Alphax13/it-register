import { type NextRequest, NextResponse } from "next/server";

const EXTERNAL_API_URL =
  process.env.EDUTRACK_API_URL ?? "https://itpsru-edutrack.vercel.app";
const EXTERNAL_API_KEY = process.env.EDUTRACK_API_KEY;

async function proxyRequest(
  request: NextRequest,
  params: Promise<{ path: string[] }>
): Promise<NextResponse> {
  if (!EXTERNAL_API_KEY) {
    return NextResponse.json({ success: false, message: "Login service is unavailable" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
  const { path } = await params;
  const pathname = `/api/external/${path.join("/")}`;

  const url = new URL(pathname, EXTERNAL_API_URL);
  request.nextUrl.searchParams.forEach((value, key) => {
    url.searchParams.set(key, value);
  });

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "X-API-Key": EXTERNAL_API_KEY,
  };

  const authHeader = request.headers.get("Authorization");
  if (authHeader) headers["Authorization"] = authHeader;

  let body: string | undefined;
  if (request.method !== "GET" && request.method !== "HEAD") {
    try {
      body = JSON.stringify(await request.json());
    } catch {
      body = undefined;
    }
  }

  let upstream: Response;
  try {
    upstream = await fetch(url.toString(), {
      method: request.method,
      headers,
      body,
      cache: "no-store",
      signal: AbortSignal.timeout(25000),
    });
  } catch {
    return NextResponse.json({ success: false, message: "Login service is unavailable" }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }

  const data = await upstream.json().catch(() => ({}));
  const response = NextResponse.json(data, { status: upstream.status });
  response.headers.set("Cache-Control", "no-store");
  const retryAfter = upstream.headers.get("Retry-After");
  if (retryAfter) response.headers.set("Retry-After", retryAfter);
  return response;
}

export const GET = (req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) =>
  proxyRequest(req, ctx.params);

export const POST = (req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) =>
  proxyRequest(req, ctx.params);

export const PATCH = (req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) =>
  proxyRequest(req, ctx.params);

export const PUT = (req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) =>
  proxyRequest(req, ctx.params);

export const DELETE = (req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) =>
  proxyRequest(req, ctx.params);
