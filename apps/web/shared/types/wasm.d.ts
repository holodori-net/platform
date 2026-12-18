// WebAssembly imported as a compiled module (Nitro's `experimental.wasm`).
declare module '*.wasm?module' {
  const module: WebAssembly.Module;
  export default module;
}
