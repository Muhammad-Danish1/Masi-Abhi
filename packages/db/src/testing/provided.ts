/** Values the global setup hands to test files via `inject()`. */
declare module 'vitest' {
  export interface ProvidedContext {
    masiTemplateDatabase: string;
  }
}

export {};
