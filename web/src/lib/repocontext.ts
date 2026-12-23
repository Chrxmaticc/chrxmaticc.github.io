// Prefetch a compact list of the user's repo files so the bot knows what exists
// before it answers or edits. Read-only; uses the connected GitHub token.

import * as ghApi from "./github";

export async function repoContext(userId: string, repo?: string, branch?: string): Promise<string> {
  try {
    const tok = await ghApi.getToken(userId);
    if (!tok?.accessToken) return "";
    if (repo) {
      try {
        const tree = await ghApi.repoTree(repo, branch || "", tok.accessToken);
        const files = (tree.files || []).map((f: any) => f.path);
        const shown = files.slice(0, 160);
        return (
          `# REPO FILES (real data)\nRepo ${repo} on branch ${tree.branch} has these files` +
          (files.length > shown.length ? ` (first ${shown.length} of ${files.length})` : "") +
          `:\n${shown.join("\n")}\nUse repo_read_file to read a file before you change or explain it. To edit an existing file: call repo_read_file first, then repo_write_file with path, find (the exact text from the file), replace (the new text) and no content — never rewrite the whole file for a small change. Use content only for a new file or a full rewrite.`
        );
      } catch (e: any) {
        return `# REPO FILES\nCould not list files in ${repo}: ${String(e?.message || "github error").slice(0, 160)}`;
      }
    }
    try {
      const repos = await ghApi.myRepos(tok.accessToken);
      const list = repos.slice(0, 30).map((r: any) => `${r.full_name}${r.private ? " (private)" : ""}${r.language ? ` [${r.language}]` : ""}`);
      return `# GITHUB REPOS (real data)\nGitHub account ${tok.login || "connected"} has these repos: ${list.join(", ") || "none"}. No repo is selected on this bot yet; ask which repo to use, or pass repo to repo_tree / repo_read_file / repo_write_file (repo_write_file takes find + replace for a small edit, or content for a new file or full rewrite).`;
    } catch {
      return "";
    }
  } catch {
    return "";
  }
}
