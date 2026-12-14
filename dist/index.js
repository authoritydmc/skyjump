"use strict";
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/index.ts
var src_exports = {};
__export(src_exports, {
  TunnelManager: () => TunnelManager,
  findFreePort: () => findFreePort,
  findSSMBastionInstance: () => findSSMBastionInstance,
  generateConnectionUrl: () => generateConnectionUrl,
  isPortAvailable: () => isPortAvailable,
  launchDBClient: () => launchDBClient,
  listCacheClusters: () => listCacheClusters,
  listEC2Instances: () => listEC2Instances,
  listRDSDatabases: () => listRDSDatabases,
  runDiagnostics: () => runDiagnostics,
  startSSMShell: () => startSSMShell
});
module.exports = __toCommonJS(src_exports);

// src/utils/ports.ts
var import_net = __toESM(require("net"));
function isPortAvailable(port) {
  return new Promise((resolve) => {
    const server = import_net.default.createServer();
    server.once("error", () => {
      resolve(false);
    });
    server.once("listening", () => {
      server.close(() => {
        resolve(true);
      });
    });
    server.listen(port, "127.0.0.1");
  });
}
async function findFreePort(preferredPort, maxAttempts = 50) {
  const startPort = preferredPort || 5432;
  for (let port = startPort; port < startPort + maxAttempts; port++) {
    const available = await isPortAvailable(port);
    if (available) {
      return port;
    }
  }
  return new Promise((resolve, reject) => {
    const server = import_net.default.createServer();
    server.unref();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (address && typeof address === "object") {
        const port = address.port;
        server.close(() => resolve(port));
      } else {
        server.close(() => resolve(startPort + 100));
      }
    });
  });
}

// src/utils/db-clients.ts
var import_child_process = require("child_process");
function generateConnectionUrl(params) {
  const { engine, host, port, username, password, database } = params;
  let protocol = "postgresql";
  if (engine.includes("mysql") || engine.includes("aurora-mysql") || engine.includes("mariadb")) {
    protocol = "mysql";
  } else if (engine.includes("redis") || engine.includes("valkey")) {
    protocol = "redis";
  }
  const auth = username ? `${encodeURIComponent(username)}${password ? `:${encodeURIComponent(password)}` : ""}@` : "";
  const dbPath = database ? `/${encodeURIComponent(database)}` : "";
  return `${protocol}://${auth}${host}:${port}${dbPath}`;
}
function launchDBClient(client, params) {
  return new Promise((resolve, reject) => {
    const url = generateConnectionUrl(params);
    if (client === "tableplus") {
      const tableplusUrl = url.replace(/^postgresql:/, "tableplus:").replace(/^mysql:/, "tableplus:");
      const openCmd = process.platform === "darwin" ? "open" : "xdg-open";
      const child2 = (0, import_child_process.spawn)(openCmd, [tableplusUrl], { detached: true, stdio: "ignore" });
      child2.unref();
      return resolve();
    }
    if (client === "dbeaver") {
      const openCmd = process.platform === "darwin" ? "open" : "dbeaver";
      const child2 = (0, import_child_process.spawn)(openCmd, ["-con", `url=${url}`], { detached: true, stdio: "ignore" });
      child2.unref();
      return resolve();
    }
    if (client === "psql" || client === "pgcli") {
      const child2 = (0, import_child_process.spawn)(client, ["-h", params.host, "-p", String(params.port), "-U", params.username || "postgres", params.database || "postgres"], {
        stdio: "inherit"
      });
      child2.on("exit", () => resolve());
      child2.on("error", reject);
      return;
    }
    if (client === "mysql" || client === "mycli") {
      const child2 = (0, import_child_process.spawn)(client, ["-h", params.host, "-P", String(params.port), "-u", params.username || "root", ...params.database ? [params.database] : []], {
        stdio: "inherit"
      });
      child2.on("exit", () => resolve());
      child2.on("error", reject);
      return;
    }
    if (client === "redis-cli") {
      const child2 = (0, import_child_process.spawn)("redis-cli", ["-h", params.host, "-p", String(params.port)], {
        stdio: "inherit"
      });
      child2.on("exit", () => resolve());
      child2.on("error", reject);
      return;
    }
    reject(new Error(`Unknown DB client: ${client}`));
  });
}

// src/utils/aws.ts
var import_node_crypto = __toESM(require("crypto"));
var import_node_fs = __toESM(require("fs"));
var import_node_os = __toESM(require("os"));
var import_node_path = __toESM(require("path"));

// src/utils/xml.ts
function decodeEntities(s) {
  return s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => String.fromCodePoint(parseInt(hex, 16))).replace(/&#(\d+);/g, (_m, dec) => String.fromCodePoint(parseInt(dec, 10))).replace(/&amp;/g, "&");
}
function localName(rawTag) {
  const idx = rawTag.indexOf(":");
  return idx >= 0 ? rawTag.slice(idx + 1) : rawTag;
}
function parseXml(xml) {
  const root = { tag: "#document", text: "", children: [] };
  const stack = [root];
  let i = 0;
  const n = xml.length;
  while (i < n) {
    const lt = xml.indexOf("<", i);
    if (lt === -1) {
      stack[stack.length - 1].text += decodeEntities(xml.slice(i));
      break;
    }
    if (lt > i) {
      stack[stack.length - 1].text += decodeEntities(xml.slice(i, lt));
    }
    if (xml.startsWith("<![CDATA[", lt)) {
      const end = xml.indexOf("]]>", lt + 9);
      const contentEnd = end === -1 ? n : end;
      stack[stack.length - 1].text += xml.slice(lt + 9, contentEnd);
      i = end === -1 ? n : end + 3;
      continue;
    }
    let gt = lt + 1;
    let quote = "";
    while (gt < n) {
      const ch = xml[gt];
      if (quote) {
        if (ch === quote) quote = "";
      } else if (ch === '"' || ch === "'") {
        quote = ch;
      } else if (ch === ">") {
        break;
      }
      gt++;
    }
    const inside = xml.slice(lt + 1, gt);
    i = gt + 1;
    if (inside.startsWith("?") || inside.startsWith("!")) {
      if (inside.startsWith("![CDATA[")) {
        const content = inside.slice("![CDATA[".length, inside.endsWith("]]") ? -2 : void 0);
        stack[stack.length - 1].text += content;
      }
      continue;
    }
    if (inside.startsWith("/")) {
      if (stack.length > 1) stack.pop();
      continue;
    }
    const selfClosing = inside.endsWith("/");
    const nameMatch = inside.trim().match(/^([A-Za-z_][\w:.-]*)/);
    if (!nameMatch) continue;
    const node = { tag: localName(nameMatch[1]), text: "", children: [] };
    stack[stack.length - 1].children.push(node);
    if (!selfClosing) stack.push(node);
  }
  return root;
}
function child(node, name) {
  return node?.children.find((c) => c.tag === name);
}
function children(node, name) {
  return node?.children.filter((c) => c.tag === name) || [];
}
function childText(node, name) {
  const c = child(node, name);
  if (!c) return void 0;
  const t = c.text.trim();
  return t === "" ? void 0 : t;
}
function findPath(node, ...names) {
  let cur = node;
  for (const name of names) {
    cur = child(cur, name);
    if (!cur) return void 0;
  }
  return cur;
}

// src/utils/aws.ts
function sha256Hex(data) {
  return import_node_crypto.default.createHash("sha256").update(data).digest("hex");
}
function hmac(key, data) {
  return import_node_crypto.default.createHmac("sha256", key).update(data, "utf8").digest();
}
function awsEscape(value) {
  return encodeURIComponent(value).replace(/[!*'()]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
}
function signRequest(params) {
  const { method, url, region, service, credentials } = params;
  const now = params.now || /* @__PURE__ */ new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  const body = params.body || "";
  const payloadHash = sha256Hex(body);
  const headers = {};
  for (const [k, v] of Object.entries(params.headers || {})) headers[k.toLowerCase()] = v;
  headers["host"] = url.host;
  headers["x-amz-date"] = amzDate;
  if (payloadHash) headers["x-amz-content-sha256"] = payloadHash;
  if (params.includeContentSha256 === false) delete headers["x-amz-content-sha256"];
  if (credentials.sessionToken) headers["x-amz-security-token"] = credentials.sessionToken;
  const signedHeaderNames = Object.keys(headers).sort();
  const canonicalHeaders = signedHeaderNames.map((k) => `${k}:${headers[k].trim().replace(/\s+/g, " ")}
`).join("");
  const queryEntries = [...url.searchParams.entries()].sort((a, b) => a[0] === b[0] ? a[1] < b[1] ? -1 : 1 : a[0] < b[0] ? -1 : 1);
  const canonicalQuery = queryEntries.map(([k, v]) => `${awsEscape(k)}=${awsEscape(v)}`).join("&");
  const canonicalRequest = [
    method.toUpperCase(),
    url.pathname || "/",
    canonicalQuery,
    canonicalHeaders,
    signedHeaderNames.join(";"),
    payloadHash
  ].join("\n");
  const scope = `${dateStamp}/${region}/${service}/aws4_request`;
  const stringToSign = ["AWS4-HMAC-SHA256", amzDate, scope, sha256Hex(canonicalRequest)].join("\n");
  const kDate = hmac(`AWS4${credentials.secretAccessKey}`, dateStamp);
  const kRegion = hmac(kDate, region);
  const kService = hmac(kRegion, service);
  const kSigning = hmac(kService, "aws4_request");
  const signature = hmac(kSigning, stringToSign).toString("hex");
  return {
    ...headers,
    authorization: `AWS4-HMAC-SHA256 Credential=${credentials.accessKeyId}/${scope}, SignedHeaders=${signedHeaderNames.join(";")}, Signature=${signature}`
  };
}
function parseIni(content) {
  const sections = /* @__PURE__ */ new Map();
  let current = null;
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#") || line.startsWith(";")) continue;
    const secMatch = line.match(/^\[(.+)\]$/);
    if (secMatch) {
      const name = secMatch[1].trim();
      current = sections.get(name) || {};
      sections.set(name, current);
      continue;
    }
    const eq = line.indexOf("=");
    if (eq > 0 && current) {
      const key = line.slice(0, eq).trim().toLowerCase();
      current[key] = line.slice(eq + 1).trim();
    }
  }
  return sections;
}
function readIni(file) {
  try {
    return parseIni(import_node_fs.default.readFileSync(file, "utf8"));
  } catch {
    return /* @__PURE__ */ new Map();
  }
}
function credentialsFilePath() {
  return process.env.AWS_SHARED_CREDENTIALS_FILE || import_node_path.default.join(import_node_os.default.homedir(), ".aws", "credentials");
}
function configFilePath() {
  return process.env.AWS_CONFIG_FILE || import_node_path.default.join(import_node_os.default.homedir(), ".aws", "config");
}
function mergedProfile(profile) {
  const creds = readIni(credentialsFilePath());
  const config = readIni(configFilePath());
  const fromConfig = config.get(profile === "default" ? "default" : `profile ${profile}`) || {};
  const fromCreds = creds.get(profile) || {};
  return { ...fromConfig, ...fromCreds };
}
function resolveRegion(provided, profile) {
  if (provided) return provided;
  if (process.env.AWS_REGION) return process.env.AWS_REGION;
  if (process.env.AWS_DEFAULT_REGION) return process.env.AWS_DEFAULT_REGION;
  if (profile) {
    const region = mergedProfile(profile)["region"];
    if (region) return region;
  }
  return "us-east-1";
}
function envCredentials() {
  const accessKeyId = process.env.AWS_ACCESS_KEY_ID;
  const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY;
  if (accessKeyId && secretAccessKey) {
    return { accessKeyId, secretAccessKey, sessionToken: process.env.AWS_SESSION_TOKEN || void 0 };
  }
  return null;
}
async function containerCredentials() {
  const fullUri = process.env.AWS_CONTAINER_CREDENTIALS_FULL_URI;
  const relUri = process.env.AWS_CONTAINER_CREDENTIALS_RELATIVE_URI;
  if (!fullUri && !relUri) return null;
  const uri = fullUri || `http://169.254.170.2${relUri}`;
  try {
    const headers = {};
    if (process.env.AWS_CONTAINER_AUTHORIZATION_TOKEN) headers["authorization"] = process.env.AWS_CONTAINER_AUTHORIZATION_TOKEN;
    const res = await fetch(uri, { headers, signal: AbortSignal.timeout(2e3) });
    if (!res.ok) return null;
    const j = await res.json();
    if (j.AccessKeyId && j.SecretAccessKey) {
      return { accessKeyId: j.AccessKeyId, secretAccessKey: j.SecretAccessKey, sessionToken: j.Token, expiration: j.Expiration ? new Date(j.Expiration) : void 0 };
    }
  } catch {
  }
  return null;
}
async function imdsCredentials() {
  const base = process.env.AWS_EC2_METADATA_SERVICE_ENDPOINT || "http://169.254.169.254";
  try {
    const tokenRes = await fetch(`${base}/latest/api/token`, {
      method: "PUT",
      headers: { "x-aws-ec2-metadata-token-ttl-seconds": "21600" },
      signal: AbortSignal.timeout(1e3)
    });
    if (!tokenRes.ok) return null;
    const token = await tokenRes.text();
    const headers = { "x-aws-ec2-metadata-token": token };
    const roleRes = await fetch(`${base}/latest/meta-data/iam/security-credentials/`, { headers, signal: AbortSignal.timeout(1e3) });
    if (!roleRes.ok) return null;
    const role = (await roleRes.text()).trim();
    if (!role) return null;
    const credRes = await fetch(`${base}/latest/meta-data/iam/security-credentials/${role}`, { headers, signal: AbortSignal.timeout(1e3) });
    if (!credRes.ok) return null;
    const j = await credRes.json();
    if (j.AccessKeyId && j.SecretAccessKey) {
      return { accessKeyId: j.AccessKeyId, secretAccessKey: j.SecretAccessKey, sessionToken: j.Token, expiration: j.Expiration ? new Date(j.Expiration) : void 0 };
    }
  } catch {
  }
  return null;
}
function findSsoCachedToken(startUrl) {
  const dir = import_node_path.default.join(import_node_os.default.homedir(), ".aws", "sso", "cache");
  let files = [];
  try {
    files = import_node_fs.default.readdirSync(dir).filter((f) => f.endsWith(".json"));
  } catch {
    return null;
  }
  const entries = [];
  for (const f of files) {
    try {
      const parsed = JSON.parse(import_node_fs.default.readFileSync(import_node_path.default.join(dir, f), "utf8"));
      if (parsed && typeof parsed.accessToken === "string" && parsed.expiresAt && new Date(parsed.expiresAt).getTime() > Date.now()) {
        entries.push(parsed);
      }
    } catch {
    }
  }
  const exact = entries.find((e) => e.startUrl === startUrl);
  if (exact?.accessToken) return exact.accessToken;
  const noStartUrl = entries.filter((e) => !e.startUrl);
  if (noStartUrl.length > 0) {
    noStartUrl.sort((a, b) => String(b.expiresAt).localeCompare(String(a.expiresAt)));
    return noStartUrl[0].accessToken || null;
  }
  return null;
}
async function ssoRoleCredentials(ssoRegion, accessToken, accountId, roleName) {
  const url = new URL(`https://portal.sso.${ssoRegion}.amazonaws.com/federation/credentials`);
  url.searchParams.set("access_token", accessToken);
  url.searchParams.set("account_id", accountId);
  url.searchParams.set("role_name", roleName);
  const res = await fetch(url.toString());
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
  }
  if (!res.ok || !json?.roleCredentials?.accessKeyId) {
    throw new Error(`AWS SSO GetRoleCredentials failed (${res.status}): ${json?.error?.message || json?.message || text.slice(0, 200)}`);
  }
  const rc = json.roleCredentials;
  return {
    accessKeyId: rc.accessKeyId,
    secretAccessKey: rc.secretAccessKey,
    sessionToken: rc.sessionToken,
    expiration: rc.expiration ? new Date(rc.expiration) : void 0
  };
}
async function stsAssumeRole(region, base, roleArn, sessionName, durationSeconds = 3600) {
  const endpoint = process.env.AWS_ENDPOINT_URL_STS || `https://sts.${region}.amazonaws.com/`;
  const body = new URLSearchParams({
    Action: "AssumeRole",
    Version: "2011-06-15",
    RoleArn: roleArn,
    RoleSessionName: sessionName,
    DurationSeconds: String(durationSeconds)
  }).toString();
  const url = new URL(endpoint);
  const headers = signRequest({
    method: "POST",
    url,
    region,
    service: "sts",
    credentials: base,
    headers: { "content-type": "application/x-www-form-urlencoded; charset=utf-8" },
    body
  });
  const res = await fetch(url.toString(), { method: "POST", headers, body });
  const text = await res.text();
  const doc = parseXml(text);
  const creds = findPath(doc, "AssumeRoleResponse", "AssumeRoleResult", "Credentials");
  const accessKeyId = childText(creds, "AccessKeyId");
  const secretAccessKey = childText(creds, "SecretAccessKey");
  if (!res.ok || !accessKeyId || !secretAccessKey) {
    const code = childText(findPath(doc, "ErrorResponse", "Error"), "Code");
    const message = childText(findPath(doc, "ErrorResponse", "Error"), "Message");
    throw new Error(`STS AssumeRole failed${code ? ` (${code})` : ""}: ${message || text.slice(0, 200)}`);
  }
  const expiration = childText(creds, "Expiration");
  return {
    accessKeyId,
    secretAccessKey,
    sessionToken: childText(creds, "SessionToken"),
    expiration: expiration ? new Date(expiration) : void 0
  };
}
async function resolveFromProfile(profile, regionHint, depth, allowEnv) {
  if (depth > 5) throw new Error(`AWS credential profile chain too deep at profile '${profile}'`);
  if (allowEnv) {
    const env = envCredentials();
    if (env) return env;
  }
  const merged = mergedProfile(profile);
  if (merged["aws_access_key_id"] && merged["aws_secret_access_key"]) {
    return {
      accessKeyId: merged["aws_access_key_id"],
      secretAccessKey: merged["aws_secret_access_key"],
      sessionToken: merged["aws_session_token"] || void 0
    };
  }
  if (merged["role_arn"]) {
    let base = null;
    const region = merged["region"] || regionHint;
    if (merged["source_profile"]) {
      base = await resolveFromProfile(merged["source_profile"], region, depth + 1, false);
    } else if (merged["credential_source"] === "Environment") {
      base = envCredentials();
    } else if (merged["credential_source"] === "Ec2InstanceMetadata") {
      base = await imdsCredentials();
    }
    if (!base) {
      throw new Error(`AWS profile '${profile}' requires role assumption but no base credentials could be resolved (source_profile/credential_source unsupported or missing)`);
    }
    const sessionName = `aws-session-${Math.floor(Date.now() / 1e3)}`;
    return stsAssumeRole(region, base, merged["role_arn"], sessionName);
  }
  let startUrl = merged["sso_start_url"];
  let ssoRegion = merged["sso_region"];
  if (!startUrl && merged["sso_session"]) {
    const config = readIni(configFilePath());
    const session = config.get(`sso-session ${merged["sso_session"]}`) || {};
    startUrl = session["sso_start_url"];
    ssoRegion = ssoRegion || session["sso_region"];
  }
  if (startUrl && merged["sso_account_id"] && merged["sso_role_name"]) {
    const token = findSsoCachedToken(startUrl);
    if (!token) {
      throw new Error(`No valid cached SSO token for ${startUrl}. Run 'aws sso login' (or aws-vault / aws-entra-login) first.`);
    }
    return ssoRoleCredentials(ssoRegion || regionHint, token, merged["sso_account_id"], merged["sso_role_name"]);
  }
  return null;
}
async function resolveCredentials(options = {}) {
  const profile = options.profile || process.env.AWS_PROFILE || process.env.AWS_DEFAULT_PROFILE || "default";
  const regionHint = options.region || process.env.AWS_REGION || process.env.AWS_DEFAULT_REGION || "us-east-1";
  const fromProfile = await resolveFromProfile(profile, regionHint, 0, true);
  if (fromProfile) return fromProfile;
  const fromContainer = await containerCredentials();
  if (fromContainer) return fromContainer;
  const fromImds = await imdsCredentials();
  if (fromImds) return fromImds;
  throw new Error(
    `No AWS credentials found for profile '${profile}'. Set AWS_ACCESS_KEY_ID/AWS_SECRET_ACCESS_KEY, configure ~/.aws/credentials, run 'aws sso login', or provide container/instance metadata credentials.`
  );
}
async function resolveCredentialsOrDummyForCustomEndpoint(options) {
  if (options.credentials) return options.credentials;
  try {
    return await resolveCredentials(options);
  } catch (err) {
    if (options.endpoint || process.env.AWS_ENDPOINT_URL) {
      return { accessKeyId: "test", secretAccessKey: "test" };
    }
    throw err;
  }
}
async function awsQueryRequest(params) {
  const profile = params.profile || process.env.AWS_PROFILE || process.env.AWS_DEFAULT_PROFILE || "default";
  const region = resolveRegion(params.region, profile);
  const credentials = await resolveCredentialsOrDummyForCustomEndpoint({ ...params, region, profile });
  const endpointBase = params.endpoint || process.env.AWS_ENDPOINT_URL || `https://${params.service}.${region}.amazonaws.com/`;
  const url = new URL(endpointBase);
  const form = new URLSearchParams({
    Action: params.action,
    Version: params.version,
    ...params.queryParams || {}
  });
  const body = form.toString();
  const headers = signRequest({
    method: "POST",
    url,
    region,
    service: params.service,
    credentials,
    headers: { "content-type": "application/x-www-form-urlencoded; charset=utf-8" },
    body
  });
  const res = await fetch(url.toString(), { method: "POST", headers, body });
  const text = await res.text();
  const doc = parseXml(text);
  if (!res.ok) {
    const errNode = findPath(doc, "ErrorResponse", "Error");
    const code = childText(errNode, "Code");
    const message = childText(errNode, "Message");
    const err = new Error(message || text.slice(0, 300));
    err.name = code || "AwsError";
    err.statusCode = res.status;
    throw err;
  }
  return doc;
}

// src/services/aws-discovery.ts
function resultNode(doc) {
  const root = doc.children[0];
  return root?.children.find((c) => c.tag.endsWith("Result")) || root || doc;
}
async function listEC2Instances(options = {}) {
  const doc = await awsQueryRequest({
    service: "ec2",
    region: options.region,
    profile: options.profile,
    action: "DescribeInstances",
    version: "2016-11-15"
  });
  const result = resultNode(doc);
  const instances = [];
  for (const reservation of children(result, "reservationSet")) {
    for (const reservationItem of children(reservation, "item")) {
      for (const inst of children(reservationItem, "instancesSet")) {
        for (const item of children(inst, "item")) {
          const tags = {};
          let name = childText(item, "instanceId") || "Unnamed";
          for (const t of children(child(item, "tagSet"), "item")) {
            const k = childText(t, "key");
            const v = childText(t, "value");
            if (k && v) {
              tags[k] = v;
              if (k.toLowerCase() === "name") {
                name = v;
              }
            }
          }
          const launchTime = childText(item, "launchTime");
          instances.push({
            instanceId: childText(item, "instanceId") || "",
            name,
            state: childText(child(item, "instanceState"), "name") || "unknown",
            privateIp: childText(item, "privateIpAddress"),
            publicIp: childText(item, "publicIpAddress"),
            vpcId: childText(item, "vpcId"),
            subnetId: childText(item, "subnetId"),
            platform: childText(item, "platformDetails") || childText(item, "platform") || "Linux/UNIX",
            instanceType: childText(item, "instanceType"),
            launchTime: launchTime ? new Date(launchTime) : void 0,
            tags
          });
        }
      }
    }
  }
  return instances;
}
async function listRDSDatabases(options = {}) {
  const databases = [];
  try {
    const doc = await awsQueryRequest({
      service: "rds",
      region: options.region,
      profile: options.profile,
      action: "DescribeDBInstances",
      version: "2014-10-31"
    });
    const result = resultNode(doc);
    for (const db of children(child(result, "DBInstances"), "DBInstance")) {
      const address = childText(child(db, "Endpoint"), "Address");
      if (address) {
        const engine = childText(db, "Engine") || "unknown";
        const portText = childText(child(db, "Endpoint"), "Port");
        databases.push({
          dbIdentifier: childText(db, "DBInstanceIdentifier") || "",
          engine,
          engineVersion: childText(db, "EngineVersion"),
          endpoint: address,
          port: portText ? parseInt(portText, 10) : engine.includes("mysql") ? 3306 : 5432,
          status: childText(db, "DBInstanceStatus") || "unknown",
          vpcId: childText(child(db, "DBSubnetGroup"), "VpcId"),
          masterUsername: childText(db, "MasterUsername"),
          dbName: childText(db, "DBName")
        });
      }
    }
  } catch (err) {
  }
  try {
    const doc = await awsQueryRequest({
      service: "rds",
      region: options.region,
      profile: options.profile,
      action: "DescribeDBClusters",
      version: "2014-10-31"
    });
    const result = resultNode(doc);
    for (const cluster of children(child(result, "DBClusters"), "DBCluster")) {
      const endpoint = childText(cluster, "Endpoint");
      if (endpoint) {
        const portText = childText(cluster, "Port");
        databases.push({
          dbIdentifier: `${childText(cluster, "DBClusterIdentifier") || ""} (Aurora Cluster)`,
          engine: childText(cluster, "Engine") || "aurora",
          engineVersion: childText(cluster, "EngineVersion"),
          endpoint,
          port: portText ? parseInt(portText, 10) : 5432,
          status: childText(cluster, "Status") || "unknown",
          vpcId: childText(cluster, "DBSubnetGroup"),
          masterUsername: childText(cluster, "MasterUsername"),
          dbName: childText(cluster, "DatabaseName")
        });
      }
    }
  } catch (err) {
  }
  return databases;
}
async function listCacheClusters(options = {}) {
  const doc = await awsQueryRequest({
    service: "elasticache",
    region: options.region,
    profile: options.profile,
    action: "DescribeCacheClusters",
    version: "2015-02-02",
    queryParams: { ShowCacheNodeInfo: "true" }
  });
  const result = resultNode(doc);
  const clusters = [];
  for (const c of children(child(result, "CacheClusters"), "CacheCluster")) {
    const confEndpoint = child(c, "ConfigurationEndpoint");
    const firstNode = children(child(c, "CacheNodes"), "CacheNode")[0];
    const nodeEndpoint = child(firstNode, "Endpoint");
    const endpoint = childText(confEndpoint, "Address") || childText(nodeEndpoint, "Address") || "";
    const portText = childText(confEndpoint, "Port") || childText(nodeEndpoint, "Port");
    const port = portText ? parseInt(portText, 10) : 6379;
    if (endpoint) {
      clusters.push({
        clusterId: childText(c, "CacheClusterId") || "",
        engine: childText(c, "Engine") || "redis",
        endpoint,
        port,
        status: childText(c, "CacheClusterStatus") || "unknown"
      });
    }
  }
  return clusters;
}
async function findSSMBastionInstance(vpcId, options = {}) {
  const instances = await listEC2Instances(options);
  const running = instances.filter((i) => i.state === "running");
  if (vpcId) {
    const inVpc = running.filter((i) => i.vpcId === vpcId);
    const bastion2 = inVpc.find((i) => /bastion|jump|nat|gateway/i.test(i.name)) || inVpc[0];
    if (bastion2) return bastion2.instanceId;
  }
  const bastion = running.find((i) => /bastion|jump|nat|gateway/i.test(i.name)) || running[0];
  return bastion ? bastion.instanceId : null;
}

// src/services/ssm-tunnel.ts
var import_child_process2 = require("child_process");
var import_fs = __toESM(require("fs"));
var import_path = __toESM(require("path"));
var import_os = __toESM(require("os"));
var CONFIG_DIR = import_path.default.join(import_os.default.homedir(), ".skyjump");
var STATE_FILE = import_path.default.join(CONFIG_DIR, "tunnels.json");
function ensureConfigDir() {
  if (!import_fs.default.existsSync(CONFIG_DIR)) {
    import_fs.default.mkdirSync(CONFIG_DIR, { recursive: true });
  }
}
function startSSMShell(instanceId, options = {}) {
  return new Promise((resolve, reject) => {
    const args = ["ssm", "start-session", "--target", instanceId];
    if (options.region) {
      args.push("--region", options.region);
    }
    if (options.profile) {
      args.push("--profile", options.profile);
    }
    const child2 = (0, import_child_process2.spawn)("aws", args, {
      stdio: "inherit"
    });
    child2.on("exit", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`SSM session exited with code ${code}`));
    });
    child2.on("error", (err) => {
      reject(new Error(`Failed to start AWS SSM session: ${err.message}. Ensure AWS CLI & Session Manager Plugin are installed.`));
    });
  });
}
var TunnelManager = class {
  static loadState() {
    ensureConfigDir();
    if (!import_fs.default.existsSync(STATE_FILE)) return [];
    try {
      const data = import_fs.default.readFileSync(STATE_FILE, "utf-8");
      const sessions = JSON.parse(data);
      return sessions.filter((s) => {
        if (!s.pid) return false;
        try {
          process.kill(s.pid, 0);
          return true;
        } catch {
          return false;
        }
      });
    } catch {
      return [];
    }
  }
  static saveState(sessions) {
    ensureConfigDir();
    import_fs.default.writeFileSync(STATE_FILE, JSON.stringify(sessions, null, 2), "utf-8");
  }
  /**
   * List all active background tunnels.
   */
  static listTunnels() {
    const liveSessions = this.loadState();
    this.saveState(liveSessions);
    return liveSessions;
  }
  /**
   * Start a remote port forwarding session via AWS SSM.
   */
  static async startTunnel(params) {
    const { bastionInstanceId, remoteHost, remotePort, localPort, targetName, targetType, region, profile, background } = params;
    const sessionParams = JSON.stringify({
      host: [remoteHost],
      portNumber: [String(remotePort)],
      localPortNumber: [String(localPort)]
    });
    const args = [
      "ssm",
      "start-session",
      "--target",
      bastionInstanceId,
      "--document-name",
      "AWS-StartPortForwardingSessionToRemoteHost",
      "--parameters",
      sessionParams
    ];
    if (region) args.push("--region", region);
    if (profile) args.push("--profile", profile);
    const child2 = (0, import_child_process2.spawn)("aws", args, {
      stdio: background ? "ignore" : ["inherit", "pipe", "pipe"],
      detached: Boolean(background)
    });
    if (background) {
      child2.unref();
    }
    const sessionId = `tun-${Date.now()}-${localPort}`;
    const session = {
      id: sessionId,
      targetType,
      targetName,
      remoteHost,
      remotePort,
      localPort,
      bastionInstanceId,
      pid: child2.pid,
      startTime: (/* @__PURE__ */ new Date()).toISOString(),
      status: "running"
    };
    if (background && child2.pid) {
      const active = this.loadState();
      active.push(session);
      this.saveState(active);
    }
    return { session, child: child2 };
  }
  /**
   * Stop a running tunnel by ID or Port.
   */
  static stopTunnel(identifier) {
    const active = this.loadState();
    const target = active.find((s) => s.id === identifier || String(s.localPort) === identifier || s.targetName === identifier);
    if (target && target.pid) {
      try {
        process.kill(target.pid, "SIGTERM");
      } catch {
      }
      const remaining = active.filter((s) => s.id !== target.id);
      this.saveState(remaining);
      return true;
    }
    return false;
  }
  /**
   * Stop all active background tunnels.
   */
  static stopAll() {
    const active = this.loadState();
    let count = 0;
    for (const session of active) {
      if (session.pid) {
        try {
          process.kill(session.pid, "SIGTERM");
          count++;
        } catch {
        }
      }
    }
    this.saveState([]);
    return count;
  }
};

// src/services/doctor.ts
var import_child_process3 = require("child_process");
async function runDiagnostics(options = {}) {
  const checks = [];
  try {
    const version = (0, import_child_process3.execFileSync)("aws", ["--version"], { encoding: "utf-8" }).trim();
    checks.push({
      name: "AWS CLI Installation",
      passed: true,
      message: "AWS CLI is installed",
      details: version
    });
  } catch {
    checks.push({
      name: "AWS CLI Installation",
      passed: false,
      message: "AWS CLI not found in PATH",
      details: "Please install AWS CLI v2: https://aws.amazon.com/cli/"
    });
  }
  try {
    const ssmPlugin = (0, import_child_process3.execFileSync)("session-manager-plugin", [], { encoding: "utf-8" }).trim();
    checks.push({
      name: "SSM Session Manager Plugin",
      passed: true,
      message: "Session Manager Plugin is installed",
      details: ssmPlugin
    });
  } catch (e) {
    const output = (e.stdout || e.stderr || "").toString();
    if (output.includes("SessionManagerPlugin") || output.includes("Usage")) {
      checks.push({
        name: "SSM Session Manager Plugin",
        passed: true,
        message: "Session Manager Plugin is installed"
      });
    } else {
      checks.push({
        name: "SSM Session Manager Plugin",
        passed: false,
        message: "session-manager-plugin not found",
        details: "Install plugin for port-forwarding: https://docs.aws.amazon.com/systems-manager/latest/userguide/session-manager-working-with-install-plugin.html"
      });
    }
  }
  try {
    const stsArgs = ["sts", "get-caller-identity"];
    if (options.profile) stsArgs.push("--profile", options.profile);
    if (options.region) stsArgs.push("--region", options.region);
    const identityRaw = (0, import_child_process3.execFileSync)("aws", stsArgs, { encoding: "utf-8" });
    const identity = JSON.parse(identityRaw);
    checks.push({
      name: "AWS Authentication & IAM",
      passed: true,
      message: `Authenticated as: ${identity.Arn || identity.UserId}`,
      details: `Account: ${identity.Account}`
    });
  } catch (err) {
    checks.push({
      name: "AWS Authentication & IAM",
      passed: false,
      message: "Failed to authenticate with AWS credentials",
      details: "Run 'aws sso login' or configure your credentials via 'aws configure'."
    });
  }
  return checks;
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  TunnelManager,
  findFreePort,
  findSSMBastionInstance,
  generateConnectionUrl,
  isPortAvailable,
  launchDBClient,
  listCacheClusters,
  listEC2Instances,
  listRDSDatabases,
  runDiagnostics,
  startSSMShell
});
