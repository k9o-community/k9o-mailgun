/**
 * ExtensionError — typed error envelope per broadcast-011 Rule 2 cement.
 *
 * Extension-emitted errors carry a typed `<SLUG_SCREAMING>_*` code via the
 * envelope shape declared in openapi.yaml K9oErrorEnvelope component.
 * Tests using `.rejects.toThrow("<message>")` continue to pass because
 * ExtensionError extends Error and preserves the original message.
 *
 *
 *  - Extension errors use `<SLUG_SCREAMING_CASE>_*` prefix in code field
 *  - Gateway-substrate errors use `K9O_*` prefix (extension correctly doesn't emit those)
 */

export class ExtensionError extends Error {
  constructor(
    public readonly code: string,
    message?: string,
    public readonly details?: Record<string, unknown>,
  ) {
    super(message ?? code);
    this.name = "ExtensionError";
  }
}

/**
 * MAILGUN_* codes emitted by this package. VALIDATION_ERROR and
 * INTERNAL_ERROR keep the values used before the credential seam.
 */
export const MailgunErrorCode = {
  VALIDATION_ERROR: "MAILGUN_VALIDATION_ERROR",
  INTERNAL_ERROR: "MAILGUN_INTERNAL_ERROR",
  CREDENTIAL_BROKER_UNAVAILABLE: "MAILGUN_CREDENTIAL_BROKER_UNAVAILABLE",
} as const;
