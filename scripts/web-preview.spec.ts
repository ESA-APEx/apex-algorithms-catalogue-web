import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { parse } from "yaml";

const sha = "a".repeat(40);
const otherSha = "b".repeat(40);
const repo = "ESA-APEx/apex-algorithms-catalogue-web";
const root = process.cwd();
let directory = "";

afterEach(() => {
  if (directory) rmSync(directory, { recursive: true, force: true });
});

function plan({
  eventName = "pull_request_target",
  action = "opened",
  eventSha = sha,
  state = "open",
  headRepo = repo,
  body = "",
  permission = "read",
}: {
  eventName?: string;
  action?: string;
  eventSha?: string;
  state?: string;
  headRepo?: string;
  body?: string;
  permission?: string;
} = {}) {
  directory = mkdtempSync(join(tmpdir(), "web-preview-test-"));
  const event = join(directory, "event.json");
  const pr = join(directory, "pr-fixture.json");
  const output = join(directory, "output");
  writeFileSync(
    event,
    JSON.stringify({
      action,
      pull_request: eventName === "pull_request_target"
        ? { number: 123, head: { sha: eventSha } }
        : undefined,
      issue: { number: 123 },
      comment: { body, user: { login: "reviewer" } },
    }),
  );
  writeFileSync(pr, JSON.stringify({ state, head: { sha, repo: { full_name: headRepo } } }));
  writeFileSync(output, "");
  writeFileSync(
    join(directory, "gh"),
    `#!/bin/bash
set -e
case "$*" in
  *"/pulls/123"*) cat "$TEST_PR" ;;
  *"/permission"*) echo "$TEST_PERMISSION" ;;
  *"/comments?per_page=100"*) echo 17 ;;
  *"/issues/comments/17"*) printf '%s\\n' "$*" >> "$TEST_COMMENTS" ;;
  *) exit 1 ;;
esac
`,
    { mode: 0o755 },
  );
  execFileSync("bash", ["scripts/web-preview-plan.sh"], {
    cwd: root,
    env: {
      ...process.env,
      PATH: `${directory}:${process.env.PATH}`,
      GITHUB_REPOSITORY: repo,
      GITHUB_EVENT_NAME: eventName,
      GITHUB_EVENT_PATH: event,
      GITHUB_OUTPUT: output,
      RUNNER_TEMP: directory,
      TEST_PR: pr,
      TEST_PERMISSION: permission,
      TEST_COMMENTS: join(directory, "comments"),
    },
  });
  return readFileSync(output, "utf8");
}

describe("web preview approval", () => {
  it("builds a current same-repository PR", () => {
    expect(plan()).toContain("operation=deploy");
  });

  describe("shared Pages state", () => {
    it("finds the newest deployed artifact even when its workflow is still running", () => {
      directory = mkdtempSync(join(tmpdir(), "web-preview-test-"));
      const output = join(directory, "output");
      writeFileSync(output, "");
      writeFileSync(
        join(directory, "gh"),
        `#!/bin/bash
  set -e
  case "$*" in
    *"actions/runs?per_page=100"*)
      printf '2026-01-03T00:00:00Z\\t3\\n2026-01-02T00:00:00Z\\t2\\n2026-01-01T00:00:00Z\\t1\\n' ;;
    *"/runs/3/jobs"*) echo 2026-01-01T12:00:00Z ;;
    *"/runs/2/jobs"*) echo 2026-01-01T18:00:00Z ;;
    *"/runs/1/jobs"*) exit 1 ;;
    *) exit 1 ;;
  esac
  `,
        { mode: 0o755 },
      );
      execFileSync("bash", ["scripts/latest-preview-deployment.sh"], {
        cwd: root,
        env: {
          ...process.env,
          PATH: `${directory}:${process.env.PATH}`,
          GITHUB_REPOSITORY: repo,
          GITHUB_RUN_ID: "4",
          GITHUB_OUTPUT: output,
        },
      });

      expect(readFileSync(output, "utf8")).toContain("run_id=2");
    });

    it("fails closed when no deployed artifact can be found", () => {
      directory = mkdtempSync(join(tmpdir(), "web-preview-test-"));
      writeFileSync(join(directory, "gh"), "#!/bin/bash\nexit 0\n", { mode: 0o755 });
      const result = spawnSync("bash", ["scripts/latest-preview-deployment.sh"], {
        cwd: root,
        env: {
          ...process.env,
          PATH: `${directory}:${process.env.PATH}`,
          GITHUB_REPOSITORY: repo,
          GITHUB_RUN_ID: "4",
          GITHUB_OUTPUT: join(directory, "output"),
        },
        encoding: "utf8",
      });
      expect(result.status).toBe(1);
      expect(result.stdout).toContain("No previously deployed Pages artifact");
    });
  });

  it("waits for approval of a fork", () => {
    expect(plan({ headRepo: "fork/repository" })).toContain("operation=wait");
  });

  it.each(["write", "maintain", "admin"])("accepts %s approval for the exact SHA", (permission) => {
    expect(plan({ eventName: "issue_comment", body: `/approve-preview ${sha}`, permission }))
      .toContain("operation=deploy");
  });

  it("does not accept an unprivileged approval", () => {
    expect(plan({ eventName: "issue_comment", body: `/approve-preview ${sha}` }))
      .toContain("operation=none");
  });

  it("does not accept approval of an old SHA", () => {
    expect(plan({ eventName: "issue_comment", body: `/approve-preview ${otherSha}`, permission: "admin" }))
      .toContain("operation=none");
  });

  it("ignores an outdated update event", () => {
    expect(plan({ eventSha: otherSha })).toContain("operation=none");
  });

  it("cleans up a closed PR, but not one already reopened", () => {
    expect(plan({ action: "closed", state: "closed" })).toContain("operation=cleanup");
    rmSync(directory, { recursive: true, force: true });
    expect(plan({ action: "closed", state: "open" })).toContain("operation=none");
  });
});

describe("untrusted preview artifact", () => {
  it("extracts ordinary static files", () => {
    directory = mkdtempSync(join(tmpdir(), "web-preview-test-"));
    const archive = join(directory, "preview.zip");
    execFileSync("python3", [
      "-c",
      'import sys, zipfile; z = zipfile.ZipFile(sys.argv[1], "w"); z.writestr("assets/index.html", "preview"); z.close()',
      archive,
    ]);
    execFileSync("python3", ["scripts/extract-web-preview.py", archive, join(directory, "incoming")], { cwd: root });
    expect(readFileSync(join(directory, "incoming/assets/index.html"), "utf8")).toBe("preview");
  });

  describe("final deployment check", () => {
    it.each([
      ["deploy", "open", sha, true],
      ["deploy", "open", otherSha, false],
      ["deploy", "closed", sha, false],
      ["cleanup", "closed", sha, true],
      ["cleanup", "open", sha, false],
    ])("%s with PR %s and head %s", (operation, state, head, current) => {
      directory = mkdtempSync(join(tmpdir(), "web-preview-test-"));
      const output = join(directory, "output");
      const workflow = parse(readFileSync(".github/workflows/web-preview.yml", "utf8"));
      const steps = workflow.jobs.publish.steps;
      const recheck = steps.find((step: { id?: string }) => step.id === "recheck");
      const deploy = steps.find((step: { id?: string }) => step.id === "deployment");
      expect(deploy.if).toContain("steps.recheck.outputs.current == 'true'");
      writeFileSync(output, "");
      writeFileSync(join(directory, "gh"), `#!/bin/bash\nprintf '%s' '${JSON.stringify({ state, head: { sha: head } })}'\n`, { mode: 0o755 });
      execFileSync("bash", ["-e", "-c", recheck.run], {
        env: {
          ...process.env,
          PATH: `${directory}:${process.env.PATH}`,
          GITHUB_REPOSITORY: repo,
          PR_NUMBER: "123",
          EXPECTED_SHA: sha,
          OPERATION: operation,
          RUNNER_TEMP: directory,
          GITHUB_OUTPUT: output,
        },
      });
      expect(readFileSync(output, "utf8").includes("current=true")).toBe(current);
    });
  });

  it.each(["../escape", "/absolute", "link"])("rejects unsafe entry %s", (entry) => {
    directory = mkdtempSync(join(tmpdir(), "web-preview-test-"));
    const archive = join(directory, "preview.zip");
    execFileSync("python3", [
      "-c",
      `import stat, sys, zipfile
with zipfile.ZipFile(sys.argv[1], "w") as archive:
    entry = zipfile.ZipInfo(sys.argv[2])
    if sys.argv[2] == "link":
        entry.external_attr = (stat.S_IFLNK | 0o777) << 16
    archive.writestr(entry, "content")`,
      archive,
      entry,
    ]);
    const result = spawnSync("python3", [
      "scripts/extract-web-preview.py",
      archive,
      join(directory, "incoming"),
    ], { cwd: root, encoding: "utf8" });
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("Unsafe preview artifact entry");
  });
});
