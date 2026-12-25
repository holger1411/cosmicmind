// `@wiki` is a Vite alias for the configured wiki folder (astro.config.mjs).
// It is not in tsconfig `paths`, because Astro would prefer that fixed path.
declare module '@wiki/_manifest.json' {
  const manifest: {
    $schema: string;
    generated: string;
    site: { title: string; description: string; url: string };
    scope: Record<string, unknown> | null;
    pages: Array<Record<string, unknown>>;
  };
  export default manifest;
}
declare module '@wiki/_backlinks.json' {
  const backlinks: Record<string, Array<{ id: string; title: string; publish: boolean; captured?: true }>>;
  export default backlinks;
}
