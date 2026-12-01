// Declares CSS files as valid imports for the TS language server (fixes ts(2882)).
/// <reference types="vite/client" />
// Shader files are inlined as strings by vite-plugin-glsl
declare module "*.glsl" {
  const source: string;
  export default source;
}
