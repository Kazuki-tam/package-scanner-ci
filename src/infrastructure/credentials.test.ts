import { describe, expect, it } from "vitest";

import { removeCredentials } from "./credentials.js";

const FILES: [string, string, string][] = [
  [
    "package.json",
    '{"dependencies":{"app":"git+https://user:secret@git.example/acme/app.git#v1"}}',
    '{"dependencies":{"app":"git+https://git.example/acme/app.git#v1"}}',
  ],
  [
    "a script in package.json",
    String.raw`{"scripts":{"get":"curl \"https://u:secret@x.example/a?token=secret\" -o a"}}`,
    String.raw`{"scripts":{"get":"curl \"https://x.example/a\" -o a"}}`,
  ],
  [
    "escaped slashes",
    String.raw`{"url":"https:\/\/u:secret@x.example\/a.zip?a=1\u0026token=secret"}`,
    String.raw`{"url":"https:\/\/x.example\/a.zip"}`,
  ],
  [
    "package-lock.json",
    '{"resolved":"https://x.example/@acme/app/-/app-1.0.0.tgz?sig=secret","integrity":"sha512-a"}',
    '{"resolved":"https://x.example/@acme/app/-/app-1.0.0.tgz","integrity":"sha512-a"}',
  ],
  [
    "a map of pnpm-lock.yaml",
    "    resolution: {tarball: https://x.example/a.tgz?sig=secret, integrity: sha512-a}",
    "    resolution: {tarball: https://x.example/a.tgz, integrity: sha512-a}",
  ],
  [
    "the end of a map",
    "    resolution: {tarball: https://x.example/a.tgz?sig=secret}",
    "    resolution: {tarball: https://x.example/a.tgz}",
  ],
  [
    "a key of pnpm-lock.yaml with peers",
    "  app@https://x.example/a.tgz?sig=secret(react@19.0.0):",
    "  app@https://x.example/a.tgz(react@19.0.0):",
  ],
  [
    "yarn.lock",
    '  resolved "https://registry.yarnpkg.com/a/-/a-1.0.0.tgz?token=secret#abc"',
    '  resolved "https://registry.yarnpkg.com/a/-/a-1.0.0.tgz#abc"',
  ],
  [
    "an encoded address of Yarn 2+",
    '"a@npm:1.0.0::__archiveUrl=https%3A%2F%2Fu%3Asecret%40x.example%2F%40b%2Fa.tgz%3Ftoken%3Dsecret"',
    '"a@npm:1.0.0::__archiveUrl=https%3A%2F%2Fx.example%2F%40b%2Fa.tgz"',
  ],
  [
    "what is no address",
    '{"a":"npm:@acme/a@1.0.0","b":"git@github.com:acme/b.git","c":"https?://c","d":"a?b"}',
    '{"a":"npm:@acme/a@1.0.0","b":"git@github.com:acme/b.git","c":"https?://c","d":"a?b"}',
  ],
];

describe("removeCredentials", () => {
  it.each(FILES)("reads %s", (_name, content, expected) => {
    expect(removeCredentials(content)).toBe(expected);
  });

  it("reads a crafted file at once", () => {
    const start = performance.now();
    for (const part of ["://", "://?(", "%3A%2F%2F", "%3F", "(", "\\/"]) {
      removeCredentials(`://?${part.repeat(100_000)}`);
    }
    expect(performance.now() - start).toBeLessThan(2_000);
  });
});
