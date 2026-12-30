// Reads and checks the data folder before anything is written: a hand-edited file fails with the
// file and the field named, not half-way through the import.
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

import type { z } from 'zod';

import { JSON_FILES, type SeedBlock, type SeedData, type SeedFiles, type SeedPage } from './files';

/** A problem in the data folder: the message names the file and, when it can, the field. */
export class SeedDataError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SeedDataError';
  }
}

/** Reads every file of the folder, JSON and Markdown as text and the rest as bytes. */
export async function readFiles(directory: string): Promise<SeedFiles> {
  const files: SeedFiles = new Map();
  const walk = async (relative: string) => {
    for (const entry of await readdir(path.join(directory, relative), { withFileTypes: true })) {
      const child = path.posix.join(relative, entry.name);
      if (entry.isDirectory()) await walk(child);
      else {
        const bytes = await readFile(path.join(directory, child));
        files.set(child, /\.(json|md)$/.test(child) ? bytes.toString('utf8') : bytes);
      }
    }
  };
  await walk('');
  return files;
}

export type ParsedSeed = { data: SeedData; files: SeedFiles };

/** The path of each page of a tree: the slug under the path of its parent. */
export function walkPages(
  pages: readonly SeedPage[],
  visit: (page: SeedPage, pagePath: string, parentPath: string | null) => void,
  parentPath: string | null = null,
) {
  for (const page of pages) {
    const pagePath = parentPath ? `${parentPath}/${page.slug}` : page.slug;
    visit(page, pagePath, parentPath);
    walkPages(page.children, visit, pagePath);
  }
}

function describe(error: z.ZodError): string {
  const issue = error.issues[0]!;
  const field = issue.path.length > 0 ? issue.path.join('.') : '(file)';
  return `${field}: ${issue.message}`;
}

/** Checks the schema of every JSON file and every reference between the files. */
export function parseSeed(files: SeedFiles): ParsedSeed {
  const data: Record<string, unknown> = {};
  for (const [name, schema] of Object.entries(JSON_FILES)) {
    const raw = files.get(name);
    if (typeof raw !== 'string') throw new SeedDataError(`${name} is missing.`);
    let json: unknown;
    try {
      json = JSON.parse(raw);
    } catch {
      throw new SeedDataError(`${name} is not valid JSON.`);
    }
    const parsed = schema.safeParse(json);
    if (!parsed.success) throw new SeedDataError(`${name}, ${describe(parsed.error)}`);
    data[name] = parsed.data;
  }
  const seed = {
    'site.json': data['site.json'],
    'scopes.json': data['scopes.json'],
    'accounts.json': data['accounts.json'],
    'invitations.json': data['invitations.json'],
    'images.json': data['images.json'],
    'pages.json': data['pages.json'],
    'menus.json': data['menus.json'],
    'categories.json': data['categories.json'],
    'tags.json': data['tags.json'],
    'posts.json': data['posts.json'],
    'plays.json': data['plays.json'],
    'redirects.json': data['redirects.json'],
  } as SeedData;

  checkReferences(seed, files);
  return { data: seed, files };
}

function checkReferences(data: SeedData, files: SeedFiles) {
  const scopes = new Set(data['scopes.json'].map((scope) => scope.name));
  const images = new Set(data['images.json'].map((image) => image.file));
  const scope = (name: string | null, where: string) => {
    if (name !== null && !scopes.has(name)) {
      throw new SeedDataError(`${where}: the scope "${name}" is not in scopes.json.`);
    }
  };
  const image = (file: string | null, where: string) => {
    if (file !== null && !images.has(file)) {
      throw new SeedDataError(`${where}: the image "${file}" is not in images.json.`);
    }
  };

  for (const entry of data['images.json']) {
    for (const name of entry.scopes) scope(name, `images.json (${entry.file})`);
    if (!(files.get(`images/${entry.file}`) instanceof Buffer)) {
      throw new SeedDataError(
        `images.json (${entry.file}): the file images/${entry.file} is missing.`,
      );
    }
  }
  image(data['site.json'].headerImage, 'site.json headerImage');
  image(data['site.json'].headerLogo, 'site.json headerLogo');
  for (const account of data['accounts.json']) {
    for (const role of account.roles) scope(role.scope, `accounts.json (${account.email})`);
  }
  for (const invitation of data['invitations.json']) {
    for (const role of invitation.roles)
      scope(role.scope, `invitations.json (${invitation.email})`);
  }

  const playTitles = new Set<string>();
  for (const play of data['plays.json']) {
    const where = `plays.json (${play.title})`;
    if (playTitles.has(play.title)) throw new SeedDataError(`${where}: this title is used twice.`);
    playTitles.add(play.title);
    for (const name of play.scopes) scope(name, where);
  }
  const playBlock = (block: SeedBlock, where: string) => {
    if (block.type === 'play' && block.play !== null && !playTitles.has(block.play)) {
      throw new SeedDataError(`${where}: the play "${block.play}" is not in plays.json.`);
    }
  };

  const paths = new Set<string>();
  walkPages(data['pages.json'], (page, pagePath) => {
    const where = `pages.json (${pagePath === '' ? 'home' : pagePath})`;
    if (paths.has(pagePath)) throw new SeedDataError(`${where}: this path is used twice.`);
    paths.add(pagePath);
    if (page.scope.mode === 'own') for (const name of page.scope.names) scope(name, where);
    image(page.seo.image, where);
    for (const block of page.blocks) {
      if (block.type === 'markdown' && typeof files.get(block.file) !== 'string') {
        throw new SeedDataError(`${where}: the file ${block.file} is missing.`);
      }
      if (block.type === 'gallery') for (const file of block.images) image(file, where);
      playBlock(block, where);
    }
  });

  const categories = new Set(data['categories.json'].map((category) => category.slug));
  const tags = new Set(data['tags.json'].map((tag) => tag.slug));
  const postSlugs = new Set<string>();
  for (const post of data['posts.json']) {
    const where = `posts.json (${post.slug})`;
    if (postSlugs.has(post.slug)) throw new SeedDataError(`${where}: this slug is used twice.`);
    postSlugs.add(post.slug);
    for (const name of post.scopes) scope(name, where);
    image(post.seo.image, where);
    for (const slug of post.categories) {
      if (!categories.has(slug)) {
        throw new SeedDataError(`${where}: the category "${slug}" is not in categories.json.`);
      }
    }
    for (const slug of post.tags) {
      if (!tags.has(slug)) {
        throw new SeedDataError(`${where}: the tag "${slug}" is not in tags.json.`);
      }
    }
    for (const block of post.blocks) {
      if (block.type === 'markdown' && typeof files.get(block.file) !== 'string') {
        throw new SeedDataError(`${where}: the file ${block.file} is missing.`);
      }
      if (block.type === 'gallery') for (const file of block.images) image(file, where);
      playBlock(block, where);
    }
  }

  const page = (pagePath: string, where: string) => {
    if (!paths.has(pagePath)) {
      throw new SeedDataError(`${where}: the page "${pagePath}" is not in pages.json.`);
    }
  };
  const checkMenu = (items: SeedData['menus.json']['main'], key: string) => {
    for (const item of items) {
      if (item.target.type === 'page') page(item.target.page, `menus.json (${key}, ${item.label})`);
      if (item.target.type === 'post' && !postSlugs.has(item.target.post)) {
        throw new SeedDataError(
          `menus.json (${key}, ${item.label}): the post "${item.target.post}" is not in posts.json.`,
        );
      }
      checkMenu(item.children, key);
    }
  };
  checkMenu(data['menus.json'].main, 'main');
  checkMenu(data['menus.json'].footer, 'footer');
  for (const redirect of data['redirects.json'])
    page(redirect.page, `redirects.json (${redirect.from})`);
}
