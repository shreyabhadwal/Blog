import { defineCollection, z } from 'astro:content';
import type { Loader } from 'astro/loaders';
import type { BlockObjectResponse, RichTextItemResponse } from '@notionhq/client';
import {
  dateProp,
  env,
  pageBlocks,
  pageMarkdown,
  plain,
  publishedPages,
  slugOf,
  tagsProp,
  textProp,
  titleOf,
} from './lib/notion';

// Writing: one Notion page per post. Its properties are the post's details,
// and the page itself is the post.
const writingLoader: Loader = {
  name: 'notion-writing',
  async load({ store, parseData, renderMarkdown, logger }) {
    const pages = await publishedPages(env('NOTION_WRITING_DB'));
    store.clear();
    for (const page of pages) {
      const id = slugOf(page);
      const data = await parseData({
        id,
        data: {
          title: titleOf(page.properties),
          date: dateProp(page.properties, 'Date') ?? page.created_time,
          description: textProp(page.properties, 'Description'),
          tags: tagsProp(page.properties, 'Tags'),
        },
      });
      const body = await pageMarkdown(page.id);
      store.set({ id, data, body, rendered: await renderMarkdown(body) });
    }
    logger.info(`Loaded ${pages.length} published posts from Notion`);
  },
};

// Lately: one Notion page per roundup. Each bullet in the page is a link:
// the linked text is the title, and any other text in the bullet (or indented
// under it) is the note.
function linkFromBullet(block: BlockObjectResponse & { children?: BlockObjectResponse[] }) {
  if (block.type !== 'bulleted_list_item' && block.type !== 'numbered_list_item') return;
  const rich: RichTextItemResponse[] =
    block.type === 'bulleted_list_item'
      ? block.bulleted_list_item.rich_text
      : block.numbered_list_item.rich_text;
  const linked = rich.filter((t) => t.href);
  if (linked.length === 0) return;
  const url = linked[0].href!;
  const title = rich
    .filter((t) => t.href === url)
    .map((t) => t.plain_text)
    .join('')
    .trim();
  const rest = plain(rich.filter((t) => t.href !== url));
  const childText = (block.children ?? []).map((c) =>
    'rich_text' in (c as any)[c.type] ? plain((c as any)[c.type].rich_text) : '',
  );
  const note = [rest, ...childText]
    .join('\n')
    .replace(/^[\s\-–—:|]+/, '')
    .trim();
  return { title, url, note: note || undefined };
}

const latelyLoader: Loader = {
  name: 'notion-lately',
  async load({ store, parseData, logger }) {
    const pages = await publishedPages(env('NOTION_LATELY_DB'));
    store.clear();
    for (const page of pages) {
      const id = slugOf(page);
      const blocks = await pageBlocks(page.id);
      const links = blocks.map(linkFromBullet).filter((l) => l !== undefined);
      const data = await parseData({
        id,
        data: {
          title: titleOf(page.properties),
          date: dateProp(page.properties, 'Date') ?? page.created_time,
          links,
        },
      });
      store.set({ id, data });
    }
    logger.info(`Loaded ${pages.length} published Lately entries from Notion`);
  },
};

const posts = defineCollection({
  loader: writingLoader,
  schema: z.object({
    title: z.string(),
    date: z.coerce.date(),
    description: z.string(),
    tags: z.array(z.string()),
    draft: z.boolean().optional().default(false),
  }),
});

const bulletins = defineCollection({
  loader: latelyLoader,
  schema: z.object({
    title: z.string(),
    date: z.coerce.date(),
    links: z.array(
      z.object({
        title: z.string(),
        url: z.string().url(),
        note: z.string().optional(),
      }),
    ),
    draft: z.boolean().optional().default(false),
  }),
});

export const collections = { posts, bulletins };
