import { describe, expect, test } from "bun:test";
import {
  sendEmail,
  refusingSender,
  MAILGUN_API_ROLE,
  type AuthenticatedSender,
  type SenderRequest,
  type SenderResponse,
} from "../src/outbound.ts";
import { ExtensionError } from "../src/error.ts";

type Call = { role: string; request: SenderRequest };

function fakeSender(res: Partial<SenderResponse>): { sender: AuthenticatedSender; calls: Call[] } {
  const calls: Call[] = [];
  return {
    calls,
    sender: {
      async send(role, request) {
        calls.push({ role, request });
        return { status: 200, headers: {}, body: "", ...res };
      },
    },
  };
}

async function fail(p: Promise<unknown>): Promise<ExtensionError> {
  try {
    await p;
  } catch (e) {
    expect(e).toBeInstanceOf(ExtensionError);
    return e as ExtensionError;
  }
  throw new Error("expected rejection");
}

const OK = { status: 200, body: JSON.stringify({ id: "<m@x>", message: "Queued. Thank you." }) };
const BASE = { domain: "mail.example.com", to: "user@example.com", subject: "Hi", text: "Hello" };

describe("sendEmail request shape", () => {
  test("POST /v3/{domain}/messages, form body, no credential header, no host", async () => {
    const { sender, calls } = fakeSender(OK);
    const out = await sendEmail(BASE, sender);
    expect(out).toEqual({ id: "<m@x>", message: "Queued. Thank you." });
    expect(calls).toHaveLength(1);
    expect(MAILGUN_API_ROLE).toBe("mailgun-api");
    expect(calls[0]!.role).toBe("mailgun-api");
    const r = calls[0]!.request;
    expect(r.method).toBe("POST");
    expect(r.url).toBe("/v3/mail.example.com/messages");
    expect(r.url.includes("://")).toBe(false);
    expect(r.headers).toEqual({ "Content-Type": "application/x-www-form-urlencoded" });
    const names = Object.keys(r.headers!).map((h) => h.toLowerCase());
    expect(names).not.toContain("authorization");
    const p = new URLSearchParams(r.body!);
    expect(p.get("from")).toBe("Kilimanjaro <noreply@mail.example.com>");
    expect(p.getAll("to")).toEqual(["user@example.com"]);
    expect(p.get("subject")).toBe("Hi");
    expect(p.get("text")).toBe("Hello");
    expect(p.has("html")).toBe(false);
    expect(p.has("o:tracking")).toBe(false);
  });

  test("lists, html, tracking, tags and explicit from", async () => {
    const { sender, calls } = fakeSender(OK);
    await sendEmail(
      {
        domain: BASE.domain,
        subject: BASE.subject,
        html: "<p>x</p>",
        to: ["a@x.io", "b@x.io"],
        cc: "c@x.io",
        bcc: ["d@x.io"],
        from: "Me <me@x.io>",
        tracking: false,
        tags: ["t1", "t2"],
      },
      sender,
    );
    const p = new URLSearchParams(calls[0]!.request.body!);
    expect(p.get("from")).toBe("Me <me@x.io>");
    expect(p.getAll("to")).toEqual(["a@x.io", "b@x.io"]);
    expect(p.getAll("cc")).toEqual(["c@x.io"]);
    expect(p.getAll("bcc")).toEqual(["d@x.io"]);
    expect(p.get("html")).toBe("<p>x</p>");
    expect(p.has("text")).toBe(false);
    expect(p.get("o:tracking")).toBe("false");
    expect(p.getAll("o:tag")).toEqual(["t1", "t2"]);
  });

  test("domain is trimmed", async () => {
    const { sender, calls } = fakeSender(OK);
    await sendEmail({ ...BASE, domain: "  mail.example.eu " }, sender);
    expect(calls[0]!.request.url).toBe("/v3/mail.example.eu/messages");
  });
});

describe("validation (no call made)", () => {
  test("domain required and must be a hostname; text or html required", async () => {
    const { sender, calls } = fakeSender(OK);
    for (const domain of ["", "   ", "a/b.com", "x.com/../v3", "evil.com?x=1", "nodots", "a b.com", "x.com\r\nBcc: z"]) {
      expect((await fail(sendEmail({ ...BASE, domain }, sender))).code).toBe("MAILGUN_VALIDATION_ERROR");
    }
    expect((await fail(sendEmail({ ...BASE, domain: "" }, sender))).message).toContain("required");
    const e = await fail(sendEmail({ domain: "x.com", to: "u@e.com", subject: "x" }, sender));
    expect(e.code).toBe("MAILGUN_INTERNAL_ERROR");
    expect(e.message).toContain("requires either `text` or `html`");
    expect(calls).toHaveLength(0);
  });
});

describe("response and error mapping", () => {
  test("non-2xx -> MAILGUN_INTERNAL_ERROR keeping the legacy message shape", async () => {
    for (const status of [400, 401, 404, 429, 500]) {
      const e = await fail(sendEmail(BASE, fakeSender({ status, body: "nope" }).sender));
      expect(e.code).toBe("MAILGUN_INTERNAL_ERROR");
      expect(e.message).toBe(`Mailgun API error ${status}: nope`);
    }
  });

  test("1xx and 3xx statuses are not success", async () => {
    for (const status of [100, 199, 300, 302]) {
      expect((await fail(sendEmail(BASE, fakeSender({ status, body: "{}" }).sender))).code).toBe(
        "MAILGUN_INTERNAL_ERROR",
      );
    }
  });

  test("non-JSON and non-object 2xx -> MAILGUN_INTERNAL_ERROR", async () => {
    for (const body of ["", "<html>", "[1]", "null"]) {
      expect((await fail(sendEmail(BASE, fakeSender({ status: 200, body }).sender))).code).toBe(
        "MAILGUN_INTERNAL_ERROR",
      );
    }
  });
});

describe("refusingSender (production default)", () => {
  test("rejects with MAILGUN_CREDENTIAL_BROKER_UNAVAILABLE and makes no fetch", async () => {
    const realFetch = globalThis.fetch;
    let fetchCalls = 0;
    globalThis.fetch = (async () => {
      fetchCalls++;
      return new Response("{}");
    }) as unknown as typeof fetch;
    try {
      const direct = await fail(refusingSender.send(MAILGUN_API_ROLE, { method: "POST", url: "/v3/x.com/messages" }));
      expect(direct.code).toBe("MAILGUN_CREDENTIAL_BROKER_UNAVAILABLE");
      expect(direct.message).toContain("authenticated-send");
      expect((await fail(sendEmail(BASE, refusingSender))).code).toBe("MAILGUN_CREDENTIAL_BROKER_UNAVAILABLE");
      expect((await fail(sendEmail(BASE))).code).toBe("MAILGUN_CREDENTIAL_BROKER_UNAVAILABLE");
      expect(fetchCalls).toBe(0);
    } finally {
      globalThis.fetch = realFetch;
    }
  });
});
