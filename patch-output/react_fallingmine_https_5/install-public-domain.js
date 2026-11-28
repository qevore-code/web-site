import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const serverPath = path.join(root, 'server', 'index.cjs');
const packagePath = path.join(root, 'package.json');
const gitignorePath = path.join(root, '.gitignore');
const envExamplePath = path.join(root, '.env.example');
const patchId = 'react_fallingmine_https_5';

function replaceOnce(source, target, replacement, label) {
  const candidates = target.includes('\n') ? [target, target.replace(/\n/g, '\r\n')] : [target];
  const matches = candidates
    .map((candidate) => ({ candidate, index: source.indexOf(candidate) }))
    .filter((match) => match.index !== -1);
  if (matches.length !== 1) {
    throw new Error(`Expected exactly one matching section in ${label}; no files were changed.`);
  }
  const { candidate, index } = matches[0];
  if (source.indexOf(candidate, index + candidate.length) !== -1) {
    throw new Error(`Expected exactly one matching section in ${label}; no files were changed.`);
  }
  const lineEnding = candidate.includes('\r\n') ? '\r\n' : '\n';
  return source.slice(0, index)
    + replacement.replace(/\n/g, lineEnding)
    + source.slice(index + candidate.length);
}

function prepareChanges() {
  if (!fs.existsSync(serverPath) || !fs.existsSync(packagePath)) {
    throw new Error('Run this installer from the project root containing package.json and server/index.cjs.');
  }
  const serverSource = fs.readFileSync(serverPath, 'utf8');
  const packageSource = fs.readFileSync(packagePath, 'utf8');
  const packageJson = JSON.parse(packageSource);
  if (serverSource.includes('fallingmine.ddns.net') || packageJson.scripts?.start?.includes('--public')) {
    throw new Error('The public-domain HTTPS setup is already installed.');
  }
  if (!serverSource.includes("const server = http.createServer(app);") ||
      !serverSource.includes("const port = Number(process.env.PORT || 7777);") ||
      !serverSource.includes("server.listen(port, '0.0.0.0'")) {
    throw new Error('The server file differs from the expected messenger version. No files were changed.');
  }

  let updatedServer = replaceOnce(
    serverSource,
    "const path = require('node:path');\nconst http = require('node:http');",
    `const path = require('node:path');
const http = require('node:http');
const https = require('node:https');

function loadEnvironmentFile() {
  const envPath = path.resolve(process.cwd(), '.env');
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\\r?\\n/)) {
    const match = line.match(/^\\s*([A-Za-z_][A-Za-z0-9_]*)\\s*=\\s*(.*)\\s*$/);
    if (!match || Object.hasOwn(process.env, match[1])) continue;
    let value = match[2].trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    } else {
      value = value.replace(/\\s+#.*$/, '');
    }
    process.env[match[1]] = value;
  }
}
loadEnvironmentFile();`,
    'server imports',
  );

  updatedServer = replaceOnce(
    updatedServer,
    `const app = express();
const server = http.createServer(app);
const port = Number(process.env.PORT || 7777);
const dataRoot = path.resolve(process.env.MESSENGER_DATA_DIR || path.join(process.cwd(), 'data'));
const voiceRoot = path.join(dataRoot, 'voice');
const databasePath = path.join(dataRoot, 'messenger.sqlite');
fs.mkdirSync(voiceRoot, { recursive: true });
if (process.env.NODE_ENV === 'production') app.set('trust proxy', 1);
const io = new Server(server, {
  allowRequest: (req, callback) => {
    const origin = req.headers.origin;
    if (!origin) return callback(null, true);
    try {
      callback(null, new URL(origin).host === req.headers.host);
    } catch {
      callback(null, false);
    }
  },
});`,
    `const app = express();
const publicMode = process.argv.includes('--public') || process.env.NODE_ENV === 'production';
const developmentMode = process.argv.includes('--dev');
const publicDomain = 'fallingmine.ddns.net';
const httpsPort = Number(process.env.HTTPS_PORT || 443);
const httpPort = Number(process.env.HTTP_PORT || 80);
const developmentPort = Number(process.env.PORT || 7777);
if (![httpPort, httpsPort].every((port) => Number.isInteger(port) && port >= 1 && port <= 65535) || httpPort === httpsPort) {
  throw new Error('HTTP_PORT and HTTPS_PORT must be different valid TCP ports.');
}
const dataRoot = path.resolve(process.env.MESSENGER_DATA_DIR || path.join(process.cwd(), 'data'));
const voiceRoot = path.join(dataRoot, 'voice');
const databasePath = path.join(dataRoot, 'messenger.sqlite');
fs.mkdirSync(voiceRoot, { recursive: true });

function authorityMatches(authority, expectedPort) {
  if (typeof authority !== 'string') return false;
  try {
    const parsed = new URL(\`http://\${authority}\`);
    return parsed.hostname.toLowerCase() === publicDomain &&
      (parsed.port === '' || parsed.port === String(expectedPort));
  } catch {
    return false;
  }
}

let server;
let redirectServer;
let io;
if (publicMode) {
  const certificatePath = process.env.CERT_FULLCHAIN_PATH;
  const privateKeyPath = process.env.CERT_PRIVATE_KEY_PATH;
  if (!certificatePath || !privateKeyPath) {
    throw new Error('HTTPS certificate paths are required. Set CERT_FULLCHAIN_PATH and CERT_PRIVATE_KEY_PATH in .env.');
  }
  if (!fs.existsSync(certificatePath) || !fs.existsSync(privateKeyPath)) {
    throw new Error('The configured HTTPS certificate files were not found. Check CERT_FULLCHAIN_PATH and CERT_PRIVATE_KEY_PATH.');
  }
  const tlsOptions = {
    cert: fs.readFileSync(certificatePath),
    key: fs.readFileSync(privateKeyPath),
    minVersion: 'TLSv1.2',
  };
  server = https.createServer(tlsOptions, app);
  app.use((req, res, next) => {
    if (!authorityMatches(req.headers.host, httpsPort)) return res.status(421).send('This site is only available at https://fallingmine.ddns.net.');
    next();
  });
  io = new Server(server, {
    allowRequest: (req, callback) => {
      const origin = req.headers.origin;
      const validHost = authorityMatches(req.headers.host, httpsPort);
      if (!origin) return callback(null, false);
      try {
        const parsedOrigin = new URL(origin);
        const validOrigin = parsedOrigin.protocol === 'https:' &&
          parsedOrigin.hostname.toLowerCase() === publicDomain &&
          (parsedOrigin.port === '' || parsedOrigin.port === String(httpsPort));
        callback(null, validHost && validOrigin);
      } catch {
        callback(null, false);
      }
    },
  });
  redirectServer = http.createServer((req, res) => {
    if (!authorityMatches(req.headers.host, httpPort)) {
      res.writeHead(421, { 'Content-Type': 'text/plain; charset=utf-8', 'Connection': 'close' });
      return res.end('This site is only available at fallingmine.ddns.net.');
    }
    const requestPath = typeof req.url === 'string' && req.url.startsWith('/') ? req.url : '/';
    const targetPort = httpsPort === 443 ? '' : \`:\${httpsPort}\`;
    res.writeHead(308, { Location: \`https://\${publicDomain}\${targetPort}\${requestPath}\`, 'Cache-Control': 'no-store' });
    res.end();
  });
} else {
  server = http.createServer(app);
  io = new Server(server, {
    allowRequest: (req, callback) => {
      const origin = req.headers.origin;
      if (!origin) return callback(null, true);
      try {
        callback(null, new URL(origin).host === req.headers.host);
      } catch {
        callback(null, false);
      }
    },
  });
}`,
    'server setup',
  );

  updatedServer = replaceOnce(
    updatedServer,
    "    secure: process.env.NODE_ENV === 'production',",
    '    secure: publicMode,',
    'secure session cookies',
  );
  updatedServer = replaceOnce(
    updatedServer,
    "  res.clearCookie('niti_session', { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/' });",
    "  res.clearCookie('niti_session', { httpOnly: true, sameSite: 'lax', secure: publicMode, path: '/' });",
    'secure logout cookie',
  );
  updatedServer = replaceOnce(
    updatedServer,
    "app.use(express.json({ limit: '32kb' }));",
    `app.use((req, res, next) => {
  if (publicMode && !authorityMatches(req.headers.host, httpsPort)) {
    return res.status(421).send('This site is only available at https://fallingmine.ddns.net.');
  }
  if (developmentMode && !['localhost', '127.0.0.1', '::1'].includes(req.hostname)) {
    return res.status(421).send('Development API is available only from this computer.');
  }
  next();
});

app.use(express.json({ limit: '32kb' }));`,
    'host access restriction',
  );
  updatedServer = replaceOnce(
    updatedServer,
    `startDatabase().then(() => {
  server.listen(port, '0.0.0.0', () => {
    console.log(\`Messenger server listening on TCP port \${port}\`);
    console.log(\`Persistent data directory: \${dataRoot}\`);
  });
}).catch((error) => {
  console.error('Could not initialize messenger storage:', error);
  process.exitCode = 1;
});`,
    `function listen(target, portNumber, label) {
  return new Promise((resolve, reject) => {
    const onError = (error) => {
      target.off('listening', onListening);
      reject(error);
    };
    const onListening = () => {
      target.off('error', onError);
      resolve();
    };
    target.once('error', onError);
    target.once('listening', onListening);
    target.listen(portNumber, '0.0.0.0');
    target.on('error', (error) => console.error(\`\${label} server error:\`, error.message));
  });
}

startDatabase().then(async () => {
  if (publicMode) {
    await listen(server, httpsPort, 'HTTPS');
    await listen(redirectServer, httpPort, 'HTTP redirect');
    console.log(\`Messenger available only at https://\${publicDomain} (HTTP redirects to HTTPS).\`);
    console.log('Listening on TCP ports 80 and 443.');
  } else {
    await listen(server, developmentPort, 'Development');
    console.log(\`Messenger development API listening on TCP port \${developmentPort}\`);
  }
  console.log(\`Persistent data directory: \${dataRoot}\`);
}).catch((error) => {
  console.error('Could not start messenger:', error.message);
  if (io) {
    io.close(() => {
      if (redirectServer?.listening) redirectServer.close();
      if (db) db.close();
      process.exitCode = 1;
    });
  } else {
    if (db) db.close();
    process.exitCode = 1;
  }
});`,
    'server listeners',
  );
  updatedServer = replaceOnce(
    updatedServer,
    `function shutdown() {
  server.close(() => {
    db.close();
    process.exit(0);
  });
}`,
    `function shutdown() {
  io.close(() => {
    if (redirectServer?.listening) redirectServer.close();
    if (db) db.close();
    process.exit(0);
  });
}`,
    'server shutdown',
  );

  packageJson.scripts.start = 'node server/index.cjs --public';
  const updatedPackage = `${JSON.stringify(packageJson, null, 2)}\n`;
  const changes = [
    { filePath: serverPath, original: serverSource, updated: updatedServer },
    { filePath: packagePath, original: packageSource, updated: updatedPackage },
  ];

  const originalGitignore = fs.existsSync(gitignorePath) ? fs.readFileSync(gitignorePath, 'utf8') : '';
  if (!originalGitignore.split(/\r?\n/).includes('.env')) {
    const separator = originalGitignore && !originalGitignore.endsWith('\n') ? '\n' : '';
    changes.push({
      filePath: gitignorePath,
      original: fs.existsSync(gitignorePath) ? originalGitignore : null,
      updated: `${originalGitignore}${separator}.env\n`,
    });
  }
  if (!fs.existsSync(envExamplePath)) {
    changes.push({
      filePath: envExamplePath,
      original: null,
      updated: `# Certificate file paths from Certbot. Keep private key files secret.
CERT_FULLCHAIN_PATH=C:\\path\\to\\fullchain.pem
CERT_PRIVATE_KEY_PATH=C:\\path\\to\\privkey.pem
HTTP_PORT=80
HTTPS_PORT=443
`,
    });
  }
  return changes;
}

function applyChanges(changes) {
  const applied = [];
  try {
    for (const change of changes) {
      fs.mkdirSync(path.dirname(change.filePath), { recursive: true });
      fs.writeFileSync(change.filePath, change.updated, 'utf8');
      applied.push(change);
    }
  } catch (error) {
    for (const change of applied.reverse()) {
      if (change.original === null) {
        if (fs.existsSync(change.filePath)) fs.unlinkSync(change.filePath);
      } else {
        fs.writeFileSync(change.filePath, change.original, 'utf8');
      }
    }
    throw error;
  }
}

try {
  applyChanges(prepareChanges());
  console.log(`PATCH ${patchId} APPLIED SUCCESSFULLY`);
  console.log('Configure the Certbot certificate paths in .env, then run npm start.');
} catch (error) {
  console.error(`PATCH ${patchId} FAILED`);
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
