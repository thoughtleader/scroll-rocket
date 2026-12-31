/**
 * The one thing the package asks of its bundler: `process.env.NODE_ENV`, which Vite, Next and the rest replace with a string when they build, so that the
 * dev-only hooks are compiled out of a production build. It is typed here, once, so that a host whose own settings have no Node types (a Vite starter's
 * `types: ["vite/client"]`) can still type-check the package's source. Where Node's types are there, these merge with them and add nothing.
 */
declare namespace NodeJS {
  interface ProcessEnv { [key: string]: string | undefined }
  interface Process { env: ProcessEnv }
}
declare var process: NodeJS.Process;
