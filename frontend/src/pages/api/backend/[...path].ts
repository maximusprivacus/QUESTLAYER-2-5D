import type { NextApiRequest, NextApiResponse } from "next";

const SERVER_API_BASE_URL =
  process.env.QUESTLAYER_SERVER_API_BASE_URL?.replace(/\/$/, "") ??
  process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/$/, "") ??
  "http://127.0.0.1:3013";

function buildUpstreamUrl(req: NextApiRequest) {
  const pathSegments = Array.isArray(req.query.path)
    ? req.query.path
    : typeof req.query.path === "string"
      ? [req.query.path]
      : [];
  const url = new URL(`${SERVER_API_BASE_URL}/${pathSegments.join("/")}`);

  Object.entries(req.query).forEach(([key, value]) => {
    if (key === "path") {
      return;
    }

    if (Array.isArray(value)) {
      value.forEach((entry) => url.searchParams.append(key, entry));
      return;
    }

    if (typeof value === "string") {
      url.searchParams.set(key, value);
    }
  });

  return url;
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const upstreamUrl = buildUpstreamUrl(req);
  const method = req.method ?? "GET";

  try {
    const headers: Record<string, string> = {
      Accept: req.headers.accept ?? "application/json"
    };

    if (method !== "GET" && method !== "HEAD") {
      headers["Content-Type"] = req.headers["content-type"] ?? "application/json";
    }

    const upstreamResponse = await fetch(upstreamUrl, {
      method,
      headers,
      body:
        method === "GET" || method === "HEAD"
          ? undefined
          : typeof req.body === "string"
            ? req.body
            : JSON.stringify(req.body ?? {})
    });
    const contentType = upstreamResponse.headers.get("content-type");
    const payload = await upstreamResponse.text();

    if (contentType) {
      res.setHeader("content-type", contentType);
    }

    res.status(upstreamResponse.status).send(payload);
  } catch {
    res.status(503).json({
      error: `QuestLayer backend is unavailable at ${SERVER_API_BASE_URL}. Start the backend and refresh the page.`
    });
  }
}
