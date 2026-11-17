/* The bundled dictionary is inlined by esbuild with the "text" loader. */
declare module "*.json" {
  const content: string;
  export default content;
}
