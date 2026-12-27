import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

function runAws(args) {
  return execFileSync("aws", args, { encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] }).trim();
}

function parseEnvFile(filePath) {
  if (!existsSync(filePath)) return {};
  const out = {};
  const lines = readFileSync(filePath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim();
    out[key] = val;
  }
  return out;
}

const REGION = process.env.AWS_REGION || "us-east-1";
const APP_NAME = "truefit-3d";
const REPO_URL = "https://github.com/Kunsh162007/truefit-3d";

console.log(`Checking AWS CLI session in region ${REGION}...`);

try {
  const who = JSON.parse(runAws(["sts", "get-caller-identity", "--output", "json"]));
  console.log(`Authenticated AWS Account: ${who.Account} (${who.Arn})`);
} catch {
  console.error("\nAWS CLI session is not active or has expired.");
  console.error("Run this interactive sign-in command once in your terminal:");
  console.error("  aws login");
  console.error("\nOr finish deployment directly in the AWS Amplify Console UI:");
  console.error("  https://us-east-1.console.aws.amazon.com/amplify/create/host");
  console.error(`  Connect GitHub repo: ${REPO_URL} (branch: main, uses amplify.yml)`);
  process.exit(1);
}

const envVars = parseEnvFile(path.join(process.cwd(), ".env.local"));
const deployEnv = {
  MOCK_MODE: envVars.MOCK_MODE || "true",
  ...(envVars.CLOTHSY_API_KEY ? { CLOTHSY_API_KEY: envVars.CLOTHSY_API_KEY } : {}),
  ...(envVars.AUTH_SECRET ? { AUTH_SECRET: envVars.AUTH_SECRET } : {}),
};

let existingApp = null;
try {
  const listRes = JSON.parse(runAws(["amplify", "list-apps", "--region", REGION, "--output", "json"]));
  existingApp = (listRes.apps || []).find((a) => a.name === APP_NAME) || null;
} catch (err) {
  console.error("Could not list AWS Amplify apps:", err?.message || err);
  process.exit(1);
}

if (!existingApp) {
  const ghToken = (process.env.GITHUB_TOKEN || "").trim();
  if (!ghToken) {
    console.log(`\nAWS account is authenticated, and app '${APP_NAME}' does not exist yet.`);
    console.log("To create a GitHub-linked Amplify app via CLI, pass GITHUB_TOKEN, OR click once in AWS Console:");
    console.log("  https://us-east-1.console.aws.amazon.com/amplify/create/host");
    console.log(`  Select ${REPO_URL} -> branch main -> save env vars (MOCK_MODE, CLOTHSY_API_KEY, AUTH_SECRET).`);
    process.exit(0);
  }

  const created = JSON.parse(
    runAws([
      "amplify",
      "create-app",
      "--name",
      APP_NAME,
      "--repository",
      REPO_URL,
      "--platform",
      "WEB_COMPUTE",
      "--access-token",
      ghToken,
      "--region",
      REGION,
      "--output",
      "json",
    ])
  );
  existingApp = created.app;
  console.log(`Created AWS Amplify app: ${existingApp.appId}`);

  runAws([
    "amplify",
    "create-branch",
    "--app-id",
    existingApp.appId,
    "--branch-name",
    "main",
    "--stage",
    "PRODUCTION",
    "--region",
    REGION,
  ]);
}

if (Object.keys(deployEnv).length > 0) {
  const pairs = Object.entries(deployEnv).map(([k, v]) => `${k}=${v}`);
  runAws([
    "amplify",
    "update-app",
    "--app-id",
    existingApp.appId,
    "--environment-variables",
    pairs.join(","),
    "--region",
    REGION,
  ]);
  console.log(`Synced ${pairs.length} environment variable(s) to Amplify app ${existingApp.appId}.`);
}

const job = JSON.parse(
  runAws([
    "amplify",
    "start-job",
    "--app-id",
    existingApp.appId,
    "--branch-name",
    "main",
    "--job-type",
    "RELEASE",
    "--region",
    REGION,
    "--output",
    "json",
  ])
);

console.log(`Triggered Amplify build job #${job.jobSummary?.jobId}. Live URL once built: https://main.${existingApp.defaultDomain}`);
