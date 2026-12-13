import assert from "node:assert/strict";
import test from "node:test";
import register from "./extensions/pre-push-guard.ts";

test("format diffs and lint errors block actual git commands without rewriting files", async () => {
  let call, diff = "diff", code = 0;
  const calls = [];
  register({
    on: (_, fn) => { call = fn; },
    exec: async (name, args) => {
      calls.push([name, ...args]);
      return name === "gofmt" ? { code: 0, stdout: diff } : { code, stderr: "lint", stdout: "" };
    },
  });
  const run = command => call({ toolName: "bash", input: { command } },
    { cwd: process.cwd(), hasUI: false, ui: { setWidget() {} } });
  for (const cmd of ["echo 'git push'", "git commit-tree", "git status"]) await run(cmd);
  assert.deepEqual(calls, []);
  assert.equal((await run("git add . && git commit -m test"))?.block, true);
  assert.deepEqual(calls, [["gofmt", "-d", "."], ["golangci-lint", "run", "./..."]]);
  diff = "";
  code = 1;
  assert.equal((await run("git push origin main"))?.block, true);
  code = 0;
  assert.equal(await run("git push"), undefined);
});
