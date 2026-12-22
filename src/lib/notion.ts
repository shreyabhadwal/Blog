// Reads the blog's content from Notion at build time.
//
// Needs three environment variables (put them in .env locally, and in the
// hosting provider's settings for the live site):
//   NOTION_TOKEN        the integration's secret
//   NOTION_WRITING_DB   the Writing database (its link or ID)
//   NOTION_LATELY_DB    the Lately database (its link or ID)
import { Client, collectPaginatedAPI, isFullBlock, isFullPage } from '@notionhq/client';
import type { BlockObjectResponse, PageObjectResponse, RichTextItemResponse } from '@notionhq/client';
import { NotionToMarkdown } from 'notion-to-md';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

// Local .env file, if there is one. Hosting providers set real env vars instead.
try {
  process.loadEnvFile();
} catch {}

// Downloaded Notion images go here. Notion's own image links expire after an
// hour, so the site serves copies instead.
const IMAGE_DIR = 'public/notion-images';
const IMAGE_URL = import.meta.env.BASE_URL.replace(/\/$/, '') + '/notion-images';

export function env(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(
      `${name} is not set. Add it to the .env file (see NOTION_SETUP.md), ` +
        `or to the hosting provider's environment variables.`,
    );
  }
  return value;
}

let client: Client | undefined;
export function notion(): Client {
  client ??= new Client({ auth: env('NOTION_TOKEN') });
  return client;
}

/** Accepts a Notion database link or a bare ID and returns the ID. */
export function databaseId(linkOrId: string): string {
  const match = linkOrId.replace(/-/g, '').match(/[0-9a-f]{32}/i);
  if (!match) throw new Error(`"${linkOrId}" doesn't look like a Notion database link or ID.`);
  return match[0];
}

/** Every page in the database whose Published box is ticked. */
export async function publishedPages(databaseLinkOrId: string): Promise<PageObjectResponse[]> {
  const db = await notion().databases.retrieve({ database_id: databaseId(databaseLinkOrId) });
  if (!('data_sources' in db) || db.data_sources.length === 0) {
    throw new Error(`The Notion database ${databaseLinkOrId} has no data source.`);
  }
  const rows = await collectPaginatedAPI(notion().dataSources.query, {
    data_source_id: db.data_sources[0].id,
    filter: { property: 'Published', checkbox: { equals: true } },
  });
  return rows.filter(isFullPage) as PageObjectResponse[];
}

// ---- Reading page properties ------------------------------------------------

type Props = PageObjectResponse['properties'];

export function plain(rich: RichTextItemResponse[]): string {
  return rich.map((t) => t.plain_text).join('');
}

export function titleOf(props: Props): string {
  const title = Object.values(props).find((p) => p.type === 'title');
  return title && title.type === 'title' ? plain(title.title).trim() : '';
}

export function textProp(props: Props, name: string): string {
  const p = props[name];
  if (!p) return '';
  if (p.type === 'rich_text') return plain(p.rich_text).trim();
  if (p.type === 'title') return plain(p.title).trim();
  return '';
}

export function dateProp(props: Props, name: string): string | undefined {
  const p = props[name];
  return p?.type === 'date' ? p.date?.start : undefined;
}

export function tagsProp(props: Props, name: string): string[] {
  const p = props[name];
  if (p?.type === 'multi_select') return p.multi_select.map((o) => o.name.toLowerCase());
  if (p?.type === 'select' && p.select) return [p.select.name.toLowerCase()];
  return [];
}

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** The page's URL slug: its Slug property if filled in, otherwise made from the title. */
export function slugOf(page: PageObjectResponse): string {
  return slugify(textProp(page.properties, 'Slug') || titleOf(page.properties)) || page.id;
}

// ---- Page body --------------------------------------------------------------

async function downloadImage(url: string, key: string): Promise<string> {
  const ext = path.extname(new URL(url).pathname).toLowerCase() || '.png';
  const name = createHash('sha1').update(key).digest('hex').slice(0, 16) + ext;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Couldn't download image ${url} (${res.status})`);
  await mkdir(IMAGE_DIR, { recursive: true });
  await writeFile(path.join(IMAGE_DIR, name), Buffer.from(await res.arrayBuffer()));
  return `${IMAGE_URL}/${name}`;
}

let n2m: NotionToMarkdown | undefined;
function converter(): NotionToMarkdown {
  if (n2m) return n2m;
  n2m = new NotionToMarkdown({ notionClient: notion() });
  n2m.setCustomTransformer('image', async (block) => {
    if (!('image' in block)) return false;
    const image = block.image;
    const caption = plain(image.caption).replace(/[[\]]/g, '');
    const src =
      image.type === 'file' ? await downloadImage(image.file.url, block.id) : image.external.url;
    return `![${caption}](${src})`;
  });
  return n2m;
}

/** The page's body as Markdown. */
export async function pageMarkdown(pageId: string): Promise<string> {
  const blocks = await converter().pageToMarkdown(pageId);
  return converter().toMarkdownString(blocks).parent ?? '';
}

/** The page's top-level blocks, with each block's children attached. */
export async function pageBlocks(
  blockId: string,
): Promise<(BlockObjectResponse & { children?: BlockObjectResponse[] })[]> {
  const blocks = (
    await collectPaginatedAPI(notion().blocks.children.list, { block_id: blockId })
  ).filter(isFullBlock);
  return Promise.all(
    blocks.map(async (b) => (b.has_children ? { ...b, children: await pageBlocks(b.id) } : b)),
  );
}
