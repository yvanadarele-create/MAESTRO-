import "server-only";
import { env } from "./env";

const escape = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

export type Email = { to: string; subject: string; lines: string[]; code?: string; link?: { label: string; url: string }; replyTo?: string };

/** Sends through Brevo's web API, because Render's free plan blocks the usual mail ports. Throws if Brevo refuses. */
export async function sendEmail({ to, subject, lines, code, link, replyTo }: Email) {
  const { key, from, baseUrl } = env.email;
  const text = [...lines, code, link && `${link.label}: ${link.url}`].filter(Boolean).join("\n\n");
  const html = `<div style="font:16px/1.5 Arial,sans-serif;color:#14213d;max-width:520px;margin:0 auto;padding:24px">
<p style="font-size:20px;letter-spacing:3px;color:#5b6a22;margin:0 0 24px">MAESTRO</p>
${lines.map((l) => `<p>${escape(l)}</p>`).join("\n")}
${code ? `<p style="font-size:32px;letter-spacing:8px;font-weight:bold;margin:24px 0">${code}</p>` : ""}
${link ? `<p style="margin:24px 0"><a href="${escape(link.url)}" style="background:#5b6a22;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none">${escape(link.label)}</a></p>` : ""}
</div>`;
  const res = await fetch(`${baseUrl}/v3/smtp/email`, {
    method: "POST",
    headers: { "api-key": key, "content-type": "application/json" },
    body: JSON.stringify({ sender: { name: "MAESTRO", email: from }, to: [{ email: to }], subject, htmlContent: html, textContent: text, ...(replyTo && { replyTo: { email: replyTo } }) }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`Brevo refused an email: ${res.status} ${(await res.text()).slice(0, 300)}`);
}

/** Same, but reports failure instead of throwing, for places that can carry on without the email. */
export async function trySendEmail(email: Email): Promise<boolean> {
  try {
    await sendEmail(email);
    return true;
  } catch (err) {
    console.error("Email not sent:", err instanceof Error ? err.message : err);
    return false;
  }
}
