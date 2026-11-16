/** esbuild loads .wasm files as their bytes (loader: binary). */
declare module '*.wasm' {
  const bytes: Uint8Array;
  export default bytes;
}
