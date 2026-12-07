/**
 * k9o-mailgun — outbound Mailgun REST operations behind the credential seam.
 *
 * No code in this file reads, stores, decrypts or forwards a vendor
 * credential, and none builds a credential header. Every request is handed to
 * an injected `AuthenticatedSender` which mirrors the platform oracle verb
 * `authenticated_send(role, request)`: the extension builds the canonical
 * request (method, path-relative url, non-secret headers, body); the platform
 * attaches the `http_basic` credential (username `api`, password = API key)
 * inside its own boundary, sends the request to the destination the install
 * binds (the US or EU region host; never one the extension names) and returns
 * only the downstream response.
 *
 * That verb is not extension-callable yet, so the production default
 * (`refusingSender`) refuses every call with
 * MAILGUN_CREDENTIAL_BROKER_UNAVAILABLE. It performs no network I/O.
 *
 * Operations: sendEmail (POST /v3/{domain}/messages, form-urlencoded).
 * The sending domain is a non-secret per-call parameter.
 */

import { ExtensionError, MailgunErrorCode } from "./error.ts";

// ---------------------------------------------------------------------------
// Seam
// ---------------------------------------------------------------------------

/** Credential role name the install descriptor binds for Mailgun API calls. */
export const MAILGUN_API_ROLE = "mailgun-api";

export type SenderRequest = {
  method: string;
  /**
   * Path-relative request target (e.g. `/v3/mail.example.com/messages`). The
   * destination origin (US or EU region) is bound by the operator; the route
   * sender sends it as the request `path` and refuses a target that names a host.
   */
  url: string;
  headers?: Record<string, string>;
  body?: string;
};

export type SenderResponse = {
  status: number;
  headers: Record<string, string>;
  body: string;
};

/** Mirrors the oracle verb `authenticated_send(role, request)`. */
export interface AuthenticatedSender {
  send(role: string, request: SenderRequest): Promise<SenderResponse>;
}

/** Production default: refuses until the platform verb exists. */
export const refusingSender: AuthenticatedSender = {
  async send(): Promise<SenderResponse> {
    throw new ExtensionError(
      MailgunErrorCode.CREDENTIAL_BROKER_UNAVAILABLE,
      "Mailgun calls require the platform's authenticated-send verb, which is not available yet. " +
        "No request was made.",
    );
  },
};

// ---------------------------------------------------------------------------
// sendEmail
// ---------------------------------------------------------------------------

export type SendEmailOptions = {
  /** Mailgun sending domain (non-secret), e.g. `mail.example.com`. */
  domain: string;
  to: string | string[];
  subject: string;
  /** Either text or html (or both) must be provided. */
  text?: string;
  html?: string;
  from?: string;
  cc?: string | string[];
  bcc?: string | string[];
  /** Mailgun tracking flag. */
  tracking?: boolean;
  tags?: string[];
};

export type EmailResult = {
  id: string;
  message: string;
};

const DOMAIN_RE = /^[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?(\.[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?)+$/;

function appendList(
  params: URLSearchParams,
  key: string,
  value: string | string[] | undefined,
): void {
  if (value === undefined) return;
  if (Array.isArray(value)) {
    for (const v of value) params.append(key, v);
  } else {
    params.append(key, value);
  }
}

/**
 * sendEmail — send via the Mailgun v3 messages endpoint.
 *
 * Either `text` or `html` must be present (Mailgun requirement). Builds the
 * form-urlencoded body and hands it to the sender; the default sender refuses.
 */
export async function sendEmail(
  opts: SendEmailOptions,
  sender: AuthenticatedSender = refusingSender,
): Promise<EmailResult> {
  const domain = typeof opts.domain === "string" ? opts.domain.trim() : "";
  if (domain === "") {
    throw new ExtensionError(MailgunErrorCode.VALIDATION_ERROR, "domain is required and must be non-empty.");
  }
  if (!DOMAIN_RE.test(domain)) {
    throw new ExtensionError(MailgunErrorCode.VALIDATION_ERROR, "domain must be a valid hostname.");
  }
  if (!opts.text && !opts.html) {
    throw new ExtensionError(MailgunErrorCode.INTERNAL_ERROR, "sendEmail requires either `text` or `html`.");
  }

  const params = new URLSearchParams();
  params.append("from", opts.from ?? `Kilimanjaro <noreply@${domain}>`);
  appendList(params, "to", opts.to);
  appendList(params, "cc", opts.cc);
  appendList(params, "bcc", opts.bcc);
  params.append("subject", opts.subject);
  if (opts.text) params.append("text", opts.text);
  if (opts.html) params.append("html", opts.html);
  if (opts.tracking !== undefined) params.append("o:tracking", String(opts.tracking));
  if (opts.tags) {
    for (const tag of opts.tags) params.append("o:tag", tag);
  }

  const res = await sender.send(MAILGUN_API_ROLE, {
    method: "POST",
    url: `/v3/${encodeURIComponent(domain)}/messages`,
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: params.toString(),
  });

  if (res.status < 200 || res.status >= 300) {
    throw new ExtensionError(
      MailgunErrorCode.INTERNAL_ERROR,
      `Mailgun API error ${res.status}: ${res.body || "(unreadable)"}`,
      { status: res.status },
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(res.body);
  } catch {
    parsed = undefined;
  }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new ExtensionError(MailgunErrorCode.INTERNAL_ERROR, "Mailgun returned a non-JSON response.", {
      status: res.status,
    });
  }
  return parsed as EmailResult;
}
