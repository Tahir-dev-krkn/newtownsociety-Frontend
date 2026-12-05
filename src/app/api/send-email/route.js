import dns from "node:dns/promises";
import nodemailer from "nodemailer";

export const runtime = "nodejs";

async function createTransporter() {
  const [smtpHost] = await dns.resolve4("smtp.gmail.com");

  return nodemailer.createTransport({
    host: smtpHost || "smtp.gmail.com",
    port: 587,
    secure: false,
    requireTLS: true,
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 10000,
    tls: {
      servername: "smtp.gmail.com",
    },
    auth: {
      user: process.env.EMAIL_USER,
      pass: process.env.EMAIL_PASS,
    },
  });
}

function isAuthorized(request) {
  const expectedSecret = process.env.MAIL_RELAY_SECRET;
  const actualSecret = request.headers.get("x-mail-relay-secret");

  return Boolean(expectedSecret && actualSecret && actualSecret === expectedSecret);
}

export async function GET(request) {
  if (!isAuthorized(request)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const transporter = await createTransporter();
    await transporter.verify();

    return Response.json({
      ok: true,
      emailConfigured: Boolean(process.env.EMAIL_USER && process.env.EMAIL_PASS),
    });
  } catch (error) {
    return Response.json(
      {
        ok: false,
        code: error.code,
        responseCode: error.responseCode,
        message: error.message,
      },
      { status: 500 },
    );
  }
}

export async function POST(request) {
  // The shared secret is the only thing allowed through. This used to also
  // accept any unauthenticated caller whose subject and body looked like ours,
  // which let anyone on the internet send mail from the society address.
  if (!isAuthorized(request)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { to, subject, text, attachments } = await request.json();

    if (!to || !subject || !text) {
      return Response.json({ error: "Missing email fields" }, { status: 400 });
    }

    // Receipts arrive as base64 from the API. Without this branch the
    // attachment was dropped here in silence and the resident got a bare
    // note where a PDF should have been.
    const files = Array.isArray(attachments)
      ? attachments
          .filter((file) => file && file.filename && file.content)
          .slice(0, 5)
          .map((file) => ({
            filename: String(file.filename).slice(0, 120),
            content: Buffer.from(file.content, "base64"),
          }))
      : [];

    const transporter = await createTransporter();

    await transporter.sendMail({
      from: process.env.EMAIL_USER,
      to,
      subject,
      text,
      ...(files.length ? { attachments: files } : {}),
    });

    return Response.json({ ok: true });
  } catch (error) {
    return Response.json(
      {
        ok: false,
        code: error.code,
        responseCode: error.responseCode,
        message: error.message,
      },
      { status: 500 },
    );
  }
}
