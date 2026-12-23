import fs from "node:fs";
import {
  javascript,
  JsonFile,
  github,
  ReleasableCommits,
  TextFile,
  typescript,
} from "projen";
import { ReleaseTrigger } from "projen/lib/release/index.js";
import {
  TypeScriptModuleDetection,
  TypeScriptModuleResolution,
  YarnChecksumBehavior,
  YarnNodeLinker,
} from "projen/lib/javascript/index.js";

const effectTsgoPackage = "@effect/tsgo@0.79.0";
const effectLanguageServicePackage = "@effect/language-service@0.87.5";
const lintEffectPackage = "linteffect@0.1.3";
const yarnVersion = "4.19.0";
const currentPackageVersion = JSON.parse(
  fs.readFileSync("package.json", "utf8"),
).version;

const effectLanguageServicePlugin = {
  name: "@effect/language-service",
  diagnosticSeverity: {
    globalDateInEffect: "error",
    globalDate: "warning",
    globalErrorInEffectCatch: "warning",
    globalFetch: "warning",
    globalFetchInEffect: "error",
    globalRandom: "error",
    globalTimers: "error",
    importFromBarrel: "warning",
    globalConsole: "warning",
    globalConsoleInEffect: "error",
    catchAllToMapError: "warning",
    anyUnknownInErrorContext: "error",
    layerMergeAllWithDependencies: "error",
    nodeBuiltinImport: "error",
    preferSchemaOverJson: "error",
    cryptoRandomUUID: "warning",
    cryptoRandomUUIDInEffect: "warning",
    deterministicKeys: "warning",
    effectDoNotation: "warning",
    newPromise: "warning",
    nestedEffectGenYield: "warning",
  },
  barrelImportPackages: ["effect", "@effect/*"],
  includeSuggestionsInTsc: true,
  ignoreEffectWarningsInTscExitCode: true,
  ignoreEffectSuggestionsInTscExitCode: true,
} as const;
const project = new typescript.TypeScriptAppProject({
  defaultReleaseBranch: "master",
  name: "Unleaded",
  packageName: "@tradedal/unleaded",
  description: "Fast, keyboard-driven CLI search for used-car listings.",
  authorName: "Roman Naumenko",
  authorUrl: "https://www.tradedal.com",
  packageManager: javascript.NodePackageManager.YARN_BERRY,
  projenrcTs: true,
  runner: typescript.TypeScriptRunner.nodejs(),
  projenVersion: "0.105.45",
  typescriptVersion: "7.1.2",
  minNodeVersion: "26.4.0",
  github: true,
  buildWorkflowOptions: { mutableBuild: false },
  tsconfigDevFile: "tsconfig.dev.json",
  eslint: false,
  jest: false,
  majorVersion: 0,
  npmAccess: javascript.NpmAccess.PUBLIC,
  npmDistTag: "latest",
  release: true,
  releaseToNpm: true,
  releaseTrigger: ReleaseTrigger.workflowDispatch(),
  releasableCommits: ReleasableCommits.featuresAndFixes(),
  repository: "https://github.com/Tradedal/Unleaded.git",
  workflowNodeVersion: "26.4.0",
  npmIgnoreOptions: {
    ignorePatterns: [
      "/.claude/",
      "/.yarn/",
      "/AGENTS.md",
      "/biome.jsonc",
      "/cache/",
      "/coverage/",
      "/design/",
      "/blocked-dealers.json",
      "/check-files.ts",
      "/test-reports/",
      "/vitest.config.ts",
      "/lib/**/*.test.js",
    ],
  },
  yarnBerryOptions: {
    version: yarnVersion,
    zeroInstalls: false,
    yarnRcOptions: {
      checksumBehavior: YarnChecksumBehavior.UPDATE,
      enableImmutableInstalls: false,
      nodeLinker: YarnNodeLinker.NODE_MODULES,
    },
  },
  tsconfig: {
    compilerOptions: {
      // https://www.effect.solutions/tsconfig
      incremental: true,
      tsBuildInfoFile: ".tsbuildinfo",
      moduleDetection: TypeScriptModuleDetection.FORCE,
      verbatimModuleSyntax: true,
      rewriteRelativeImportExtensions: true,
      strict: true,
      noUnusedLocals: true,
      noImplicitOverride: true,

      declaration: false,
      noImplicitReturns: true,
      experimentalDecorators: false,
      target: "ESNext",
      lib: ["dom", "dom.iterable", "esnext"],
      allowJs: true,
      skipLibCheck: true,
      forceConsistentCasingInFileNames: true,
      noEmit: false,
      esModuleInterop: true,
      module: "esnext",
      moduleResolution: TypeScriptModuleResolution.BUNDLER,
      resolveJsonModule: true,
      isolatedModules: true,
      paths: {
        "@/*": ["./src/*"],
      },
      rootDir: ".",
      outDir: "lib",
    },
    exclude: ["src/**/*.test.ts"],
    include: ["src/**/*.ts"],
  },
  gitIgnoreOptions: {
    ignorePatterns: [
      "/refs",
      "/.worktrees",
      "blocked-dealers.json",
      "cache",
      "lib",
      "test-reports",
    ],
  },
  devDeps: [
    "@biomejs/biome@2.6.9",
    "@types/node@26.6.12",
    "constructs@10.8.1",
    "vitest@5.1.2",
    "vite@8.4.5",
    effectTsgoPackage,
    lintEffectPackage,
    effectLanguageServicePackage,
  ],
  deps: [
    "@effect/ui-opentui@4.2.2",
    "@opentui/core@0.9.19",
    "web-tree-sitter@0.25.10",
    "@effect/platform-node@4.2.2",
    "date-fns@4.4.0",
    "effect@4.2.2",
  ],
});

project.release?.publisher?.publishToNpm({
  trustedPublishing: true,
});

project.compileTask.exec("chmod +x lib/src/main.js");

project
  .tryFindObjectFile("tsconfig.json")
  ?.addOverride("compilerOptions.plugins", [effectLanguageServicePlugin]);

project.tsconfigDev.file.addOverride("include", ["src/**/*.ts", ".projenrc.ts"]);
project.tsconfigDev.file.addOverride(
  "compilerOptions.tsBuildInfoFile",
  ".dev.tsbuildinfo",
);
project.tryRemoveFile(".vscode/settings.json");
new TextFile(project, ".vscode/settings.json", {
  lines: [
    "{",
    '  "js/ts.tsdk.path": "node_modules/typescript/lib",',
    '  "js/ts.tsdk.promptToUseWorkspaceVersion": false,',
    '  "editor.codeActionsOnSave": {',
    '    "source.fixAll.biome": "explicit",',
    '    "source.organizeImports.biome": "explicit"',
    "  },",
    '  "editor.insertSpaces": true,',
    '  "editor.tabSize": 2,',
    '  "editor.detectIndentation": false',
    "}",
  ],
});

project.package.addField("type", "module");
project.package.addField("bin", "./lib/src/main.js");
project.package.addVersion(currentPackageVersion);
project.package.addField("keywords", [
  "used-cars",
  "car-search",
  "cli",
  "tui",
  "auto-dev",
  "marketcheck",
  "effect-ui",
]);

project.package.addField(
  "homepage",
  "https://github.com/Tradedal/Unleaded#readme",
);
project.package.addField("bugs", "https://github.com/Tradedal/Unleaded/issues");
project.package.addField("files", ["lib", "README.md", "LICENSE"]);

const check = project.addTask("check", {
  description: "Lint, type-check and test the CLI",
});
check.exec("biome lint src .projenrc.ts");
check.exec("effect-tsgo tsc -p tsconfig.json --noEmit --incremental false");
check.exec("tsc -p tsconfig.dev.json --noEmit --incremental false");
check.spawn(project.testTask);

project.testTask.reset();
project.testTask.exec("vitest run");

const testWatchTask = project.tasks.tryFind("test:watch");
testWatchTask?.reset();
testWatchTask?.exec("vitest");

new JsonFile(project, "biome.jsonc", {
  marker: false,
  obj: {
    root: true,
    extends: ["linteffect/core"],
    assist: {
      enabled: true,
      actions: { preset: "none" },
    },
    files: {
      includes: ["src/**/*.ts", ".projenrc.ts"],
      ignoreUnknown: false,
    },
    formatter: {
      enabled: true,
      indentStyle: "space",
      indentWidth: 2,
    },
    javascript: {
      formatter: { quoteStyle: "double" },
    },
    linter: {
      enabled: true,
      rules: {
        preset: "recommended",
        style: { useConst: "error" },
      },
    },
    vcs: {
      clientKind: "git",
      enabled: true,
      useIgnoreFile: true,
    },
    $schema: "node_modules/@biomejs/biome/configuration_schema.json",
  },
});

new TextFile(project, "vitest.config.ts", {
  lines: [
    'import { defineConfig } from "vitest/config";',
    "",
    "export default defineConfig({",
    "  test: {",
    '    environment: "node",',
    '    include: ["src/**/*.{test,spec}.ts"],',
    '    execArgv: ["--experimental-ffi"],',
    "  },",
    "});",
  ],
});

const buildWorkflow = project.github?.workflows.find(
  (workflow) => workflow.name === "build",
);

buildWorkflow?.updateJob("build", {
  runsOn: ["ubuntu-latest"],
  env: { CI: "true" },
  permissions: { contents: github.workflows.JobPermission.READ },
  steps: [
    { uses: "actions/checkout@v5" },
    {
      uses: "actions/setup-node@v5",
      with: { "node-version": "26.4.0", "package-manager-cache": false },
    },
    { run: "npm install -g corepack && corepack enable" },
    { run: "yarn install --immutable" },
    { run: "yarn compile" },
    { run: "yarn check" },
    { run: "npm pack --dry-run" },
  ],
});

project.synth();

const releaseWorkflowPath = ".github/workflows/release.yml";
const releasePleaseWorkflow = `# ~~ Generated by projen. To modify, edit .projenrc.ts and run "npx projen".

name: release
on:
  push:
    branches:
      - master
      - dev
  workflow_dispatch: {}
env:
  FORCE_JAVASCRIPT_ACTIONS_TO_NODE24: "true"
jobs:
  release_please:
    if: github.ref_name == 'master'
    runs-on: ubuntu-latest
    permissions:
      contents: write
      pull-requests: write
    outputs:
      release_created: \${{ steps.release.outputs.release_created }}
    steps:
      - id: release
        uses: googleapis/release-please-action@v5
        with:
          config-file: release-please-config.json
          manifest-file: .release-please-manifest.json
  release_please_dev:
    if: github.ref_name == 'dev'
    runs-on: ubuntu-latest
    permissions:
      contents: write
      pull-requests: write
    outputs:
      release_created: \${{ steps.release.outputs.release_created }}
    steps:
      - id: release
        uses: googleapis/release-please-action@v5
        with:
          config-file: release-please-config.dev.json
          manifest-file: .release-please-manifest.json
          target-branch: dev
  publish_npm:
    needs: release_please
    runs-on: ubuntu-latest
    permissions:
      contents: read
      id-token: write
    env:
      CI: "true"
    if: \${{ needs.release_please.outputs.release_created == 'true' }}
    steps:
      - name: Checkout
        uses: actions/checkout@v5
      - name: Setup Node.js
        uses: actions/setup-node@v5
        with:
          node-version: 26.4.0
          package-manager-cache: false
      - name: Enable Yarn
        run: npm install -g corepack && corepack enable
      - name: Install dependencies
        run: yarn install --immutable
      - name: Compile
        run: yarn compile
      - name: Test
        run: yarn test
      - name: Verify package
        run: npm pack --dry-run
      - name: Publish
        env:
          NPM_CONFIG_PROVENANCE: "true"
        run: npm publish --access public
  publish_npm_dev:
    needs: release_please_dev
    runs-on: ubuntu-latest
    permissions:
      contents: read
      id-token: write
    env:
      CI: "true"
    if: github.ref_name == 'dev'
    steps:
      - name: Checkout
        uses: actions/checkout@v5
      - name: Setup Node.js
        uses: actions/setup-node@v5
        with:
          node-version: 26.4.0
          package-manager-cache: false
      - name: Enable Yarn
        run: npm install -g corepack && corepack enable
      - name: Install dependencies
        run: yarn install --immutable
      - name: Compile
        run: yarn compile
      - name: Test
        run: yarn test
      - name: Verify package
        run: npm pack --dry-run
      - name: Publish dev if missing
        env:
          NPM_CONFIG_PROVENANCE: "true"
        run: |-
          PACKAGE_NAME=$(node -p "require('./package.json').name")
          PACKAGE_VERSION=$(node -p "require('./package.json').version")
          case "$PACKAGE_VERSION" in
            *-dev*) ;;
            *) echo "Skipping non-dev version $PACKAGE_VERSION"; exit 0 ;;
          esac
          if npm view "$PACKAGE_NAME@$PACKAGE_VERSION" version >/dev/null 2>&1; then
            echo "$PACKAGE_NAME@$PACKAGE_VERSION is already published"
            exit 0
          fi
          npm publish --tag dev --access public
`;

fs.chmodSync(releaseWorkflowPath, 0o644);
fs.writeFileSync(releaseWorkflowPath, releasePleaseWorkflow);
fs.chmodSync(releaseWorkflowPath, 0o444);

const devReleasePleaseConfigPath = "release-please-config.dev.json";
const devReleasePleaseConfig = {
  $schema:
    "https://raw.githubusercontent.com/googleapis/release-please/main/schemas/config.json",
  packages: {
    ".": {
      "bump-patch-for-minor-pre-major": true,
      "changelog-path": "CHANGELOG.md",
      "include-component-in-tag": false,
      "package-name": "@tradedal/unleaded",
      prerelease: true,
      "prerelease-type": "dev",
      "release-type": "node",
      versioning: "prerelease",
    },
  },
};

fs.writeFileSync(
  devReleasePleaseConfigPath,
  `${JSON.stringify(devReleasePleaseConfig, null, 2)}\n`,
);
