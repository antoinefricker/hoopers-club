import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

const packageRoot = fileURLToPath(new URL('..', import.meta.url));
const eslint = new ESLint({ cwd: packageRoot });

/** Lints a snippet as if it were a core domain module and returns the rule ids that fired. */
async function lintAsDomainModule(code: string): Promise<string[]> {
  const [result] = await eslint.lintText(code, {
    filePath: path.join(packageRoot, 'src/access/queries.server.ts'),
  });
  return (result?.messages ?? []).map((message) => message.ruleId ?? 'parse-error');
}

describe('packages/core boundaries', () => {
  it.each([
    'react',
    'react-dom/server',
    'react-router',
    '@react-router/node',
    'next/server',
    'hono/cookie',
    '@hoopers-club/pwa/app/lib/auth.server',
    '@hoopers-club/worker',
    '../../../../apps/pwa/app/root',
  ])('forbids importing %s', async (source) => {
    const rules = await lintAsDomainModule(
      `import * as dependency from '${source}';\nexport { dependency };\n`,
    );
    expect(rules).toContain('no-restricted-imports');
  });

  it('forbids using Request as a value', async () => {
    const rules = await lintAsDomainModule("export const request = new Request('http://x');\n");
    expect(rules).toContain('no-restricted-globals');
  });

  it('forbids using Request as a type', async () => {
    const rules = await lintAsDomainModule('export const read = (request: Request) => request;\n');
    expect(rules).toContain('no-restricted-syntax');
  });

  it('forbids using Response as a type', async () => {
    const rules = await lintAsDomainModule(
      'export const answer = (): Response => null as never;\n',
    );
    expect(rules).toContain('no-restricted-syntax');
  });

  it('forbids using Response', async () => {
    const rules = await lintAsDomainModule("export const answer = new Response('ok');\n");
    expect(rules).toContain('no-restricted-globals');
  });

  it('allows ordinary dependencies', async () => {
    const rules = await lintAsDomainModule(
      "import { z } from 'zod';\n\nexport const schema = z.string();\n",
    );
    expect(rules).not.toContain('no-restricted-imports');
    expect(rules).not.toContain('no-restricted-globals');
  });
});
