import {
  clearSessionCookie,
  createSessionCookie,
  isAuthenticated,
  verifyPassword,
} from "../_lib/auth.js";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method === "GET") {
    return res.status(200).json({ ok: true, authenticated: isAuthenticated(req) });
  }

  if (req.method === "DELETE") {
    res.setHeader("Set-Cookie", clearSessionCookie());
    return res.status(200).json({ ok: true, authenticated: false });
  }

  if (req.method === "POST") {
    let body = req.body || {};
    if (typeof body === "string") {
      try {
        body = JSON.parse(body);
      } catch {
        body = {};
      }
    }
    if (!verifyPassword(body.password || "")) {
      return res.status(401).json({ ok: false, error: "Parol noto‘g‘ri" });
    }
    res.setHeader("Set-Cookie", createSessionCookie());
    return res.status(200).json({ ok: true, authenticated: true });
  }

  return res.status(405).json({ ok: false, error: "Method not allowed" });
}
