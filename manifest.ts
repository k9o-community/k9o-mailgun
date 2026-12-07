/**
 * k9o-mailgun — Mailgun email delivery connector.
 *
 * Pattern A: Simple API connector (outbound-only).
 *
 * This package holds NO vendor credential. It
 * declares the `mailgun-api` http_basic credential it needs under `requires`
 * (username `api`, password = API key); the platform binds it, builds the
 * Authorization header and attaches it. The US/EU region host is a destination
 * the platform binds at install; the sending domain stays a per-call,
 * non-secret parameter. sendEmail (src/outbound.ts) builds a path-relative
 * form-urlencoded POST /v3/{domain}/messages and hands it to an injected
 * AuthenticatedSender, and refuses with MAILGUN_CREDENTIAL_BROKER_UNAVAILABLE
 * until the platform's authenticated-send verb is extension-callable. Install
 * handling is retired.
 *
 * No `hooks` declared: the validator refuses hooks without
 * surfaces.runtime_api.function, which this package does not have. The
 * enable/purge handlers it used to name had no implementation in src/.
 */

import type { Manifest } from "@k9o/extension-manifest";
import { MANIFEST_VERSION_V2_LAUNCH } from "@k9o/extension-manifest";

type ListingExtension = {
  listing: {
    tagline: string;
    summary: string;
    description: string;
    appIconUrl?: string;
    bannerUrl?: string;
    previewUrls?: readonly string[];
    categories_secondary: readonly string[];
    keywords: readonly string[];
    // appIconUrl, bannerUrl and previewUrls are not declared: the validator requires an https:// URL and the
    // `/brand/extensions/mailgun/...` paths are not one. Declare them with the real asset host once it exists.
  };
};

export const manifest: Manifest & ListingExtension = {
  manifest_version: MANIFEST_VERSION_V2_LAUNCH,
  slug: "mailgun",
  name: "Mailgun",
  version: "1.0.2",
  publisher: {
    name: "Kilimanjaro",
    url: "https://kilimanjaro.dev"
  },
  description:
    "Send transactional emails via Mailgun. US or EU region routing for GDPR-aligned data residency.",
  permissions: [{ domain: "egress", action: "authenticated_send", qualifier: ["mailgun-api"] }],
  requires: [{ role: "mailgun-api", issuer: "operator-endpoint", shape: "http_basic", purpose: "Sends transactional email through the Mailgun API. The operator binds the US (api.mailgun.net) or EU (api.eu.mailgun.net) origin and the API key." }],
  surfaces: {
    console: null,
    runtime_api: null,
    background_logic: {
      runtime_tier: "wasm",
      functions: [
        {
          name: "send_email",
          runtime: "bun",
          tier: "sandbox",
          entry_point: "src/background.ts",
          description: "Sends one email through Mailgun (US or EU host) with the credential the platform binds to the mailgun-api role.",
        },
      ],
    },
  },
  attribution: {
    built_by: "Kilimanjaro",
    function_category: "notification-messaging",
  },
  listing: {
    tagline: "Mailgun email — US/EU region, GDPR-aligned, workflow-triggered.",
    documentation_url: "https://github.com/k9o-community/k9o-mailgun/docs/",
    summary: "Mailgun email — US or EU region, GDPR-aligned, workflow-triggered.",
    description: [
      "**Send email through Mailgun** to the US or EU region you bind at install time, for GDPR-aligned deployments.",
      "",
      "- **Region-bound sends** (api.mailgun.net or api.eu.mailgun.net) — the origin your operator binds decides which, so choose by your project's data-custody zone",
      "- **Tag-based campaign attribution**",
      "",
      "Requires a Mailgun Sending domain + private API key.",
    ].join("\n"),

    categories_secondary: ["email", "notifications", "developer-tools"],
    keywords: ["mailgun", "email", "transactional", "gdpr", "eu-region", "smtp"],
  },
};
