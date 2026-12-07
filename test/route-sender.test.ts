import { describe, expect, test } from "bun:test";
import { createRouteSender } from "../src/route-sender.ts";
import { sendEmail } from "../src/outbound.ts";

const CTX = { baseUrl: "https://gw.example.test", projectSlug: "proj", extensionSlug: "mailgun", pluginToken: "tok-plugin-abc" };
const MAIL = { domain: "mg.example.test", to: "a@example.test", subject: "s", text: "hello" };

function fakeFetch(reply: { ok?: boolean; status?: number; body: unknown }) {
  const calls: { url: string; init: { method: string; headers: Record<string, string>; body: string } }[] = [];
  const f = async (url: string, init: { method: string; headers: Record<string, string>; body: string }) => {
    calls.push({ url, init });
    return { ok: reply.ok ?? true, status: reply.status ?? 200, text: async () => (typeof reply.body === "string" ? reply.body : JSON.stringify(reply.body)) };
  };
  return { f, calls };
}
const b64 = (s: string) => Buffer.from(s, "utf8").toString("base64");

describe("createRouteSender", () => {
  test("posts an absolute url on the pinned host to the credential route with the plugin token, and decodes the reply", async () => {
    const { f, calls } = fakeFetch({ body: { data: { status: 200, headers: {}, body: b64('{"id":"<m1@mg>","message":"Queued."}'), bodyEncoding: "base64" } } });
    const out = await sendEmail(MAIL, createRouteSender(CTX, f));
    expect(out).toMatchObject({ message: "Queued." });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe("https://gw.example.test/@proj/extensions/mailgun/credentials/mailgun-api/send");
    expect(calls[0]!.init.headers.authorization).toBe("Bearer tok-plugin-abc");
    const sent = JSON.parse(calls[0]!.init.body);
    expect(sent).toMatchObject({ method: "POST", path: "/v3/mg.example.test/messages" });
    expect(sent).not.toHaveProperty("url");
    expect(JSON.stringify(sent.headers ?? {}).toLowerCase()).not.toContain("authorization");
  });


  test.each(["https://evil.test/v3/x/messages", "//evil.test/x", "v3/x", "/a/../b", "/a/./b", "/a\\b", "/a\nb", ""])("refuses target %j before any call", async (target) => {
    const { f, calls } = fakeFetch({ body: {} });
    await expect(createRouteSender(CTX, f).send("mailgun-api", { method: "GET", url: target })).rejects.toMatchObject({ code: "MAILGUN_CREDENTIAL_BROKER_UNAVAILABLE" });
    expect(calls).toHaveLength(0);
  });

  test("a platform refusal carries its status and code only, not its message", async () => {
    const { f } = fakeFetch({ ok: false, status: 403, body: { error: { code: "K9O_DESTINATION_REFUSED", message: "leaks tok-plugin-abc" } } });
    const err = await createRouteSender(CTX, f).send("mailgun-api", { method: "GET", url: "/v3/x" }).catch((e) => e);
    expect(err.details).toEqual({ platformStatus: 403, platformCode: "K9O_DESTINATION_REFUSED" });
    expect(JSON.stringify(err.details) + err.message).not.toContain("tok-plugin-abc");
  });

  test("an unreadable reply is refused", async () => {
    const { f } = fakeFetch({ body: "<html>" });
    await expect(createRouteSender(CTX, f).send("mailgun-api", { method: "GET", url: "/v3/x" })).rejects.toMatchObject({ code: "MAILGUN_CREDENTIAL_BROKER_UNAVAILABLE" });
  });

  test("an upstream 401 reaches sendEmail's own error mapping", async () => {
    const { f } = fakeFetch({ body: { data: { status: 401, headers: {}, body: b64("Forbidden"), bodyEncoding: "base64" } } });
    await expect(sendEmail(MAIL, createRouteSender(CTX, f))).rejects.toMatchObject({ details: { status: 401 } });
  });

});
