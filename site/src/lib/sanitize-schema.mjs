import { defaultSchema } from 'rehype-sanitize';

// Only what the code highlighter writes. Free-form CSS could lay a page's
// content over the rest of the site.
const HIGHLIGHT_STYLE =
  /^(?:\s*(?:color|background-color|font-style|font-weight|text-decoration|overflow-x|white-space|word-wrap)\s*:\s*[#\w-]+\s*(?:;|$))+\s*$/;

/** GitHub's allowlist plus the classes and inline colours of highlighted code. */
export const sanitizeSchema = {
  ...defaultSchema,
  // Remark already prefixes footnote ids. A second prefix would break them.
  clobberPrefix: '',
  attributes: {
    ...defaultSchema.attributes,
    pre: [...(defaultSchema.attributes?.pre ?? []), 'className', ['style', HIGHLIGHT_STYLE], 'tabIndex', 'dataLanguage'],
    code: ['className'],
    span: [...(defaultSchema.attributes?.span ?? []), 'className', ['style', HIGHLIGHT_STYLE]],
  },
};
