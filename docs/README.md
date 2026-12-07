# Mailgun

Sends transactional email through the Mailgun API, to the US or EU region you choose.

## Contents

1. [Quick start](#1-quick-start)
2. [What it does and does not do](#2-what-it-does-and-does-not-do)
3. [Requirements](#3-requirements)
4. [Install and configure](#4-install-and-configure)
5. [Troubleshooting](#5-troubleshooting)
6. [What it stores and where it sends data](#6-what-it-stores-and-where-it-sends-data)
7. [Limits](#7-limits)
8. [Placeholders](#8-placeholders)
9. [Where to go next](#9-where-to-go-next)

## 1. Quick start

Install the extension and bind its credential ([Install and configure](#4-install-and-configure)), then call it from server code.

Illustrative: shows the shape of the call. Replace the placeholders for your project.

```ts
import { createClient } from "@k9o/core";

const k9o = createClient({
  baseUrl: "<gateway-url>",
  apiKey: process.env.K9O_API_KEY,
  orgSlug: "<org-slug>",
  projectSlug: "<project-slug>",
});

const result = await k9o.extensions.get("mailgun").functions.sendEmail({
  domain: "<sending-domain>",
  from: "<sender-address>",
  to: "<recipient-address>",
  subject: "Hello",
  text: "Sent through Mailgun.",
});
console.log(result);
```

Backend functions are called with the server SDK only. Values in angle brackets are listed in [Placeholders](#8-placeholders).

Each function has a Platform SDK sample (`.ts`) and a curl sample (`.sh`) in [snippets/illustrative/](snippets/illustrative/).

## 2. What it does and does not do

The extension builds a form-encoded `POST /v3/{domain}/messages` request and sends it through the platform's authenticated-send route. The platform builds the HTTP Basic header (user `api`, password your API key) and attaches it. The extension never holds the key.

| Function | What it does |
|---|---|
| `send_email` | Sends one email through Mailgun with the credential bound to `mailgun-api`. |

Input fields are `domain`, `to`, `subject`, `from`, `cc`, `bcc`, `text` and/or `html` (at least one is required), `tracking`, and `tags` for campaign attribution. Without `from`, the sender is `Kilimanjaro <noreply@{domain}>`. The result carries Mailgun's `id` and `message`.

It does not:

- Choose the region per call: the origin you bind decides where mail is sent.
- Receive bounce, complaint or delivery events.

## 3. Requirements

- A credential role named `mailgun-api` (shape `http_basic`). You bind the API key and the region origin: `api.mailgun.net` for the US or `api.eu.mailgun.net` for the EU.
- A Mailgun sending domain. The domain is a per-call, non-secret parameter.

## 4. Install and configure

1. Install the extension in your project.
2. Bind the `mailgun-api` role to the region origin and the API key (user `api`).

Settings: none.

Permissions: `egress authenticated_send` on the `mailgun-api` role only.

## 5. Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| `MAILGUN_VALIDATION_ERROR` | `domain` is empty or not a valid hostname. | Pass your sending domain as a bare hostname. |
| `MAILGUN_INTERNAL_ERROR` before any send | Neither `text` nor `html` is present. | Supply at least one. |
| `MAILGUN_INTERNAL_ERROR` with a `status` | Mailgun answered with an error status or a body that is not JSON. | Read the status; check the API key, the domain and that the bound region is the domain's region. |
| `MAILGUN_CREDENTIAL_BROKER_UNAVAILABLE` | The platform's authenticated send did not complete, and no Mailgun response was received. The error details carry `platformStatus` and `platformCode`. | Check that the role is bound and that the request's host and path are inside the binding. |

## 6. What it stores and where it sends data

The extension declares no tables.

It sends the message fields you pass to the origin you bind: `api.mailgun.net` or `api.eu.mailgun.net`.

## 7. Limits

- One message request per call.
- `domain` must be a valid hostname.
- Rate, recipient and size limits are those of your Mailgun account.

## 8. Placeholders

| Placeholder | Stands for | Where to find it |
|---|---|---|
| <gateway-url> | Base URL of your platform API, scheme and host only | From the operator of your deployment |
| <org-slug> | Your organization's slug | Your organization settings |
| <project-slug> | The project the extension is installed in | Your project settings |
| <sending-domain> | Your Mailgun sending domain | Mailgun control panel |
| <sender-address> | A sender on that domain | Your mail setup |
| <recipient-address> | The address to send to | Your application |
| `$K9O_BASE_URL` | Base URL of your platform API (curl samples) | From the operator of your deployment |
| `$K9O_PROJECT` | The slug of your project (curl samples) | Your project settings |
| `$K9O_API_KEY` | Your project API key, read from the environment | Your project settings |

## 9. Where to go next

- [Extension manifest](../manifest.ts): the functions, permissions and credential roles.
- [License](../LICENSE)
