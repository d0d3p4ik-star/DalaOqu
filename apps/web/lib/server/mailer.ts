import "server-only";

/**
 * Outgoing e-mail. Delivery requires SMTP_URL (e.g. smtps://user:pass@smtp.example.com:465)
 * and MAIL_FROM. Without them, development builds print the message to the server
 * log so password recovery can be exercised locally; production logs only a warning.
 */
export async function sendMail(to: string, subject: string, text: string): Promise<boolean> {
  const smtp = process.env.SMTP_URL;
  const from = process.env.MAIL_FROM;
  if (!smtp || !from) {
    if (process.env.NODE_ENV !== "production") {
      console.info(`[mail:dev] to=${to}\nsubject=${subject}\n${text}`);
    } else {
      console.warn("[mail] SMTP_URL/MAIL_FROM not configured — e-mail not sent");
    }
    return false;
  }
  const nodemailer = await import("nodemailer");
  const transport = nodemailer.createTransport(smtp);
  await transport.sendMail({ from, to, subject, text });
  return true;
}
