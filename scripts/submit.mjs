import { execFileSync } from "node:child_process";
import { idPattern, readPlugins, writeIndexes } from "./catalogues.mjs";

const repo = "RSPSApp/tsps-plugins";
const output = (cmd, ...args) => execFileSync(cmd, args, { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] }).trimEnd();
const git = (...args) => output("git", ...args);
const gh = (...args) => output("gh", ...args);
const remote = name => `https://github.com/${name}.git`;
const transfer = (...args) => git("-c", "credential.helper=", "-c", "credential.helper=!gh auth git-credential", ...args);

function submit(id) {
    if (!id || !idPattern.test(id) || process.argv.length !== 3) throw Error("Usage: yarn plugin:submit <id>");
    const folder = "plugins/" + id + "/";
    const manifest = folder + "plugin.json";
    const indexes = ["hub.json", "catalogue.json"];
    const data = readPlugins();
    const plugin = data.website.plugins.find(row => row.id === id);
    if (!plugin) throw Error("Unknown plugin " + id);
    const { version } = plugin;
    const branch = `submit/${id}-${version}`;
    const title = `Submit ${id} ${version} to the Plugin Hub`;

    const login = gh("api", "user", "--jq", ".login");
    transfer("fetch", "--no-tags", remote(repo), "main");
    const main = git("rev-parse", "FETCH_HEAD");
    const base = git("merge-base", main, "HEAD");
    if (git("ls-tree", "--name-only", main, "--", manifest)) {
        const published = JSON.parse(git("show", main + ":" + manifest));
        if (version.localeCompare(published.version, "en", { numeric: true }) <= 0) throw Error("Update the version in " + manifest + " before submitting.");
    }

    // Check prior commits too. Pushing a branch shares its history, including reverted files.
    const files = [
        ...git("log", "-m", "--format=", "--name-only", "--no-renames", "-z", main + "..HEAD").split("\0"),
        ...git("diff", "--name-only", "--no-renames", "-z", "HEAD").split("\0"),
        ...git("ls-files", "--others", "--exclude-standard", "-z").split("\0"),
    ].filter(Boolean);
    const other = files.find(file => !file.startsWith(folder) && !indexes.includes(file));
    if (other) throw Error("Separate unrelated changes before submitting: " + other);
    if (!files.some(file => file.startsWith(folder))) throw Error("No changes for " + id);

    writeIndexes(data);
    execFileSync(process.execPath, ["scripts/plugin.mjs", "check"], { stdio: "inherit" });
    if (git("branch", "--show-current") !== branch) git("switch", "-c", branch);
    git("add", "--", folder, ...indexes);
    if (git("diff", "--cached", "--name-only")) git("commit", "-m", title, "--", folder, ...indexes);
    if (!git("diff", "--name-only", base, "HEAD", "--", folder)) throw Error("No changes for " + id);

    const direct = gh("api", "repos/" + repo, "--jq", ".permissions.push") === "true";
    const owner = direct ? "RSPSApp" : login;
    if (!direct) {
        gh("repo", "fork", repo, "--clone=false", "--remote=false");
        if (gh("api", "repos/" + owner + "/tsps-plugins", "--jq", ".parent.full_name") !== repo) {
            throw Error("Could not verify your tsps-plugins fork.");
        }
    }
    transfer("push", remote(owner + "/tsps-plugins"), "HEAD:refs/heads/" + branch);
    const head = owner + ":" + branch;
    const existing = gh("api", `repos/${repo}/pulls?state=open&base=main&head=${head}`, "--jq", ".[0].html_url // empty");
    console.log(existing || gh("pr", "create", "--repo", repo, "--base", "main", "--head", direct ? branch : head,
        "--title", title, "--body", `Updates \`${folder}\` and refreshes the Hub listings.\n\nVerified with \`yarn plugin:check\`.`));
}

try {
    submit(process.argv[2]);
} catch (error) {
    console.error(error.message);
    process.exitCode = 1;
}
