import { describe, expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { manifest } from "../manifest.ts";
import * as main from "../src/main.ts";
import { install, uninstall, RETIRED_MESSAGE } from "../src/main.ts";
import { MailgunErrorCode } from "../src/error.ts";

describe("mailgun manifest", () => {
  test("slug is 'mailgun'", () => {
    expect(manifest.slug).toBe("mailgun");
  });

  test("attribution.trailblazer is omitted (platform-assigned)", () => {
    expect(manifest.attribution?.trailblazer).toBeUndefined();
  });

  test("the only permission is authenticated send for the mailgun-api role", () => {
    expect(manifest.permissions).toEqual([{ domain: "egress", action: "authenticated_send", qualifier: ["mailgun-api"] }]);
  });

  test("requires exactly one mailgun-api http_basic credential", () => {
    expect(manifest.requires).toEqual([{ role: "mailgun-api", issuer: "operator-endpoint", shape: "http_basic", purpose: expect.stringContaining("Mailgun") }]);
  });

  test("declares no hooks and no webhook ingress", () => {
    const m = manifest as Record<string, unknown>;
    expect(m["hooks"]).toBeUndefined();
    expect(m["webhookIngress"]).toBeUndefined();
  });
});

describe("mailgun install (retired)", () => {
  test("refuses with MAILGUN_CREDENTIAL_BROKER_UNAVAILABLE whatever it is given", async () => {
    const payload = { config: { MAILGUN_API_KEY: "key-abc123", MAILGUN_DOMAIN: "x.com", MAILGUN_REGION: "eu" } };
    for (const args of [[], [payload], [{}, {}]]) {
      let err: unknown;
      try {
        await install(...args);
      } catch (e) {
        err = e;
      }
      expect((err as { code?: string }).code).toBe(MailgunErrorCode.CREDENTIAL_BROKER_UNAVAILABLE);
      expect((err as Error).message).toBe(RETIRED_MESSAGE);
      expect((err as Error).message).not.toContain("key-abc123");
    }
  });

  test("uninstall is a harmless no-op", () => {
    expect(uninstall()).toBeUndefined();
  });

  test("main.ts re-exports the outbound seam", () => {
    for (const k of ["sendEmail", "refusingSender", "MAILGUN_API_ROLE"]) {
      expect((main as Record<string, unknown>)[k]).toBeDefined();
    }
  });
});

describe("no vendor-credential custody in src", () => {
  const srcDir = join(import.meta.dir, "..", "src");
  const files = readdirSync(srcDir).filter((f) => f.endsWith(".ts"));

  test("src has files to check", () => {
    expect(files).toContain("outbound.ts");
  });

  test("no src file mentions kibo, client_secret, refresh_token, Authorization or process.env", () => {
    const offenders: string[] = [];
    for (const f of files) {
      const text = readFileSync(join(srcDir, f), "utf8");
      const needles = f === "route-sender.ts" ? [/kibo/i, /client_secret/i, /refresh_token/i, /process\.env/] : [/kibo/i, /client_secret/i, /refresh_token/i, /authorization/i, /process\.env/];
      for (const needle of needles) {
        if (needle.test(text)) offenders.push(`${f}: ${needle}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  test("only background.ts imports the extension client; only the route sender touches the network", () => {
    for (const f of files) {
      const text = readFileSync(join(srcDir, f), "utf8");
      if (f !== "background.ts") expect(text).not.toContain("@k9o/extension-runtime");
      if (f !== "route-sender.ts") expect(/\bfetch\b/.test(text)).toBe(false);
    }
  });

  test("no source file names a Mailgun host or any URL: the operator binds the origin", () => {
    for (const f of files) {
      const text = readFileSync(join(srcDir, f), "utf8");
      expect(text).not.toMatch(/https?:\/\/(?!\$\{)[a-z]/);
      expect(text).not.toMatch(/mailgun\.net/);
    }
    expect(manifest.requires?.[0]).not.toHaveProperty("destination_hosts");
  });
});
