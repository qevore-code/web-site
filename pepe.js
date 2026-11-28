#!/usr/bin/env node

/**
 * PATCH 001 — React + TypeScript + Vite + Tailwind initialization
 *
 * Usage:
 *   node patch-001-init-react.js
 *
 * The patch is intended for an empty frontend project.
 * It creates the required files, installs dependencies,
 * then verifies lint and production build.
 */

'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = process.cwd();

function writeFile(relativePath, content) {
  const filePath = path.join(root, relativePath);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, 'utf8');
  console.log(`CREATE  ${relativePath}`);
}

function run(command, args) {
  console.log(`\n> ${command} ${args.join(' ')}`);
  const result = spawnSync(command, args, {
    cwd: root,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });

  if (result.error) {
    throw result.error;
  }

  if (result.status !== 0) {
    throw new Error(
      `Command failed with exit code ${result.status}: ${command} ${args.join(' ')}`
    );
  }
}

function assertNode() {
  if (!process.version) {
    throw new Error('Node.js is required.');
  }

  const major = Number(process.versions.node.split('.')[0]);

  if (major < 20) {
    throw new Error(
      `Node.js 20+ is required. Current version: ${process.version}`
    );
  }
}

function main() {
  console.log('==============================================');
  console.log('PATCH 001 — Initialize React Frontend');
  console.log('==============================================\n');

  assertNode();

  writeFile(
    'package.json',
    `{
  "name": "frontend",
  "private": true,
  "version": "0.1.0",
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "tsc -b && vite build",
    "preview": "vite preview",
    "lint": "eslint ."
  },
  "dependencies": {
    "@tailwindcss/vite": "latest",
    "@vitejs/plugin-react": "latest",
    "react": "latest",
    "react-dom": "latest",
    "tailwindcss": "latest",
    "typescript": "latest",
    "vite": "latest"
  },
  "devDependencies": {
    "@eslint/js": "latest",
    "eslint": "latest",
    "eslint-plugin-react-hooks": "latest",
    "eslint-plugin-react-refresh": "latest",
    "globals": "latest",
    "typescript-eslint": "latest"
  }
}
`
  );

  writeFile(
    'index.html',
    `<!doctype html>
<html lang="ru">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="theme-color" content="#000000" />
    <title>Frontend App</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
`
  );

  writeFile(
    'vite.config.ts',
    `import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
})
`
  );

  writeFile(
    'tsconfig.json',
    `{
  "files": [],
  "references": [
    { "path": "./tsconfig.app.json" },
    { "path": "./tsconfig.node.json" }
  ]
}
`
  );

  writeFile(
    'tsconfig.app.json',
    `{
  "compilerOptions": {
    "tsBuildInfoFile": "./node_modules/.tmp/tsconfig.app.tsbuildinfo",
    "target": "ES2022",
    "useDefineForClassFields": true,
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "allowJs": false,
    "skipLibCheck": true,
    "esModuleInterop": true,
    "allowSyntheticDefaultImports": true,
    "strict": true,
    "forceConsistentCasingInFileNames": true,
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "resolveJsonModule": true,
    "isolatedModules": true,
    "noEmit": true,
    "jsx": "react-jsx"
  },
  "include": ["src"]
}
`
  );

  writeFile(
    'tsconfig.node.json',
    `{
  "compilerOptions": {
    "tsBuildInfoFile": "./node_modules/.tmp/tsconfig.node.tsbuildinfo",
    "target": "ES2023",
    "lib": ["ES2023"],
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "allowImportingTsExtensions": true,
    "verbatimModuleSyntax": true,
    "moduleDetection": "force",
    "noEmit": true,
    "skipLibCheck": true,
    "strict": true
  },
  "include": ["vite.config.ts"]
}
`
  );

  writeFile(
    'eslint.config.js',
    `import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'

export default tseslint.config(
  {
    ignores: ['dist', 'node_modules'],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      ecmaVersion: 2022,
      globals: globals.browser,
    },
    plugins: {
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },
    rules: {
      ...reactHooks.configs['recommended-latest'].rules,
      'react-refresh/only-export-components': [
        'warn',
        { allowConstantExport: true },
      ],
    },
  },
)
`
  );

  writeFile(
    'src/main.tsx',
    `import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
`
  );

  writeFile(
    'src/App.tsx',
    `function App() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-950 text-white">
      <div className="text-center">
        <h1 className="text-4xl font-bold">React Frontend</h1>
        <p className="mt-3 text-slate-400">
          Project initialized successfully.
        </p>
      </div>
    </main>
  )
}

export default App
`
  );

  writeFile(
    'src/index.css',
    `@import "tailwindcss";

:root {
  font-family: Inter, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI",
    sans-serif;
  color-scheme: dark;
  font-synthesis: none;
  text-rendering: optimizeLegibility;
}

* {
  box-sizing: border-box;
}

html,
body,
#root {
  min-height: 100%;
  margin: 0;
}

body {
  min-width: 320px;
}
`
  );

  writeFile(
    '.gitignore',
    `node_modules/
dist/
.vite/
*.local

.env
.env.*
!.env.example

.DS_Store
.idea/
.vscode/*
!.vscode/extensions.json
!.vscode/settings.json
`
  );

  writeFile(
    '.env.example',
    `# Frontend environment variables
# VITE_API_URL=
`
  );

  console.log('\n== Installing dependencies ==');
  run(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['install']);

  console.log('\n== Running lint ==');
  run(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'lint']);

  console.log('\n== Running production build ==');
  run(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build']);

  console.log('\n==============================================');
  console.log('PATCH 001 APPLIED SUCCESSFULLY');
  console.log('React + TypeScript + Vite + Tailwind initialized.');
  console.log('Lint and production build passed.');
  console.log('==============================================');
}

try {
  main();
} catch (error) {
  console.error('\nPATCH 001 FAILED');
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}