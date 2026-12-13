import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

// Match simple command positions, not mentions in commit messages.
function isPushOrCommit(command: string): boolean {
  return /(?:^|&&|\|\||[;\n])\s*(?:rtk\s+)?git\s+(?:push|commit)(?=\s|$|[;&|])/.test(command);
}

const checks = [
  { label: "gofmt", command: "gofmt", args: ["-d", "."] },
  { label: "golangci-lint", command: "golangci-lint", args: ["run", "./..."] },
];

export default function (pi: ExtensionAPI) {
  pi.on("tool_call", async (event, ctx) => {
    if (event.toolName !== "bash") return;
    const cmd = (event.input as { command?: string }).command ?? "";
    if (!isPushOrCommit(cmd)) return;

    // Show running widget
    const widgetId = "pre-push-guard";
    const statusLines = ["🔍 Pre-push checks"];
    for (const c of checks) statusLines.push(`  ⏳ ${c.label}...`);
    ctx.ui.setWidget(widgetId, statusLines);

    const failures: string[] = [];
    for (let i = 0; i < checks.length; i++) {
      const check = checks[i];
      let result;
      try {
        result = await pi.exec(check.command, check.args, { cwd: ctx.cwd });
      } catch (error) {
        result = { code: 1, stderr: String(error), stdout: "" };
      }
      const { code, stderr, stdout } = result;
      if (code !== 0 || (check.command === "gofmt" && stdout.trim())) {
        const output = (stderr || stdout).slice(0, 500);
        failures.push(`${check.label} failed (exit ${code})\n${output}`);
        statusLines[i + 1] = `  ✗ ${check.label} (exit ${code})`;
      } else {
        statusLines[i + 1] = `  ✓ ${check.label}`;
      }
      ctx.ui.setWidget(widgetId, statusLines);
    }

    // Show final result briefly, then clear
    const allPassed = failures.length === 0;
    statusLines.push(allPassed ? "  ✅ All checks passed" : "  ❌ Checks failed");
    ctx.ui.setWidget(widgetId, statusLines);

    if (ctx.hasUI) setTimeout(() => ctx.ui.setWidget(widgetId, []), 3000);

    if (allPassed) return;

    const reason = "Pre-push checks failed:\n\n" + failures.join("\n\n");
    if (!ctx.hasUI) return { block: true, reason };

    ctx.ui.notify("Format/lint checks failed", "error");
    const choice = await ctx.ui.select(
      `${failures.length} check(s) failed. Continue anyway?`,
      ["No — fix first (block)", "Yes — I know what I'm doing"],
    );

    if (choice !== "Yes — I know what I'm doing") {
      return { block: true, reason };
    }
  });
}
