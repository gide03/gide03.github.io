declare module '*.md' {
  const text: import('./posts').Text;
  export default text;
}
