import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("./submit.mjs", import.meta.url));

for (const owner of ["RSPSApp", "contributor"]) {
    test("submit via " + owner + " and update the same PR", { skip: process.platform === "win32" }, t => {
        const root = mkdtempSync(join(tmpdir(), "hub-submit-"));
        t.after(() => rmSync(root, { recursive: true, force: true }));
        const cwd = join(root, "checkout");
        mkdirSync(cwd);
        const env = { ...process.env, PATH: root + delimiter + process.env.PATH, GIT_ALLOW_PROTOCOL: "file" };
        const run = (cmd, ...args) => execFileSync(cmd, args, { cwd, env, encoding: "utf8", stdio: "pipe" }).trim();
        const git = (...args) => run("git", ...args);
        const submit = () => run(process.execPath, script, "demo");
        const write = (file, content) => writeFileSync(join(cwd, file), content);
        git("init", "-b", "main");
        git("config", "user.name", "Test Author");
        git("config", "user.email", "test@example.invalid");
        git("config", "url." + root + "/.insteadOf", "https://github.com/");
        mkdirSync(join(cwd, "scripts"));
        write("scripts/plugin.mjs", 'if (process.argv[2] !== "check" || process.env.FAIL_CHECK) process.exit(1);');
        git("add", ".");
        git("commit", "-m", "Initial");
        const upstream = join(root, "RSPSApp/tsps-plugins.git");
        git("clone", "--bare", ".", upstream);
        if (owner !== "RSPSApp") git("clone", "--bare", ".", join(root, owner, "tsps-plugins.git"));
        writeFileSync(join(root, "gh"), `#!/bin/sh
case "$*" in
  "api user "*) echo contributor ;;
  *permissions.push) echo ${owner === "RSPSApp"} ;;
  "repo fork "*) touch ../forked ;;
  *parent.full_name) test -f ../forked && echo RSPSApp/tsps-plugins ;;
  *pulls?*head=${owner}:submit/demo-1.0.0*) if test -f ../opened; then echo existing; fi ;;
  "pr create "*) test ! -f ../opened && touch ../opened && echo opened ;;
  *) exit 1 ;;
esac
`, { mode: 0o755 });
        mkdirSync(join(cwd, "plugins"));
        run(process.execPath, fileURLToPath(new URL("./new.mjs", import.meta.url)), "demo", "server", "Demo", "Author");
        write("other", "unrelated");
        git("add", "other");
        assert.throws(submit, /Separate unrelated changes/);
        git("rm", "-f", "other");
        env.FAIL_CHECK = "1";
        assert.throws(submit, /plugin.mjs check/);
        assert.equal(git("branch", "--show-current"), "main");
        delete env.FAIL_CHECK;
        rmSync(join(cwd, "hub.json"));
        rmSync(join(cwd, "catalogue.json"));
        assert.equal(submit(), "opened");
        write("plugins/demo/README.md", "updated");
        assert.equal(submit(), "existing");
        assert.equal(submit(), "existing");
        const pushed = (...args) => git("--git-dir", join(root, owner, "tsps-plugins.git"), ...args);
        const branch = "submit/demo-1.0.0";
        assert.equal(pushed("show", branch + ":plugins/demo/README.md"), "updated");
        assert.equal(pushed("rev-list", "--count", "main.." + branch), "2");
        for (const file of ["catalogue.json", "hub.json"]) {
            assert.equal(pushed("show", branch + ":" + file), readFileSync(join(cwd, file), "utf8").trim());
        }
        git("push", upstream, "HEAD:main");
        write("plugins/demo/README.md", "next release");
        assert.throws(submit, /Update the version/);
    });
}
