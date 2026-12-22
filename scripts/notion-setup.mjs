// One-time setup: creates the Writing and Lately databases in Notion, copies
// the existing posts into them, and saves the database links to .env.
//
// Before running it (see NOTION_SETUP.md):
//   .env must contain NOTION_TOKEN and NOTION_PARENT_PAGE (the link to the
//   Notion page the databases go in, shared with the integration).
//
// Run with: npm run notion:setup
import { Client } from '@notionhq/client';
import { load as parseYaml } from 'js-yaml';
import { appendFile, readFile, readdir } from 'node:fs/promises';
import path from 'node:path';

try {
  process.loadEnvFile();
} catch {
  fail('There is no .env file yet. Create one as NOTION_SETUP.md describes.');
}

function fail(message) {
  console.error(`\n✗ ${message}\n`);
  process.exit(1);
}

const { NOTION_TOKEN, NOTION_PARENT_PAGE, NOTION_WRITING_DB, NOTION_LATELY_DB } = process.env;
if (!NOTION_TOKEN) fail('NOTION_TOKEN is missing from .env.');
if (!NOTION_PARENT_PAGE) fail('NOTION_PARENT_PAGE is missing from .env.');
if (NOTION_WRITING_DB || NOTION_LATELY_DB) {
  fail('.env already has NOTION_WRITING_DB or NOTION_LATELY_DB, so setup has already run. ' +
    'Delete those lines first if you really want to create new databases.');
}

const pageId = NOTION_PARENT_PAGE.replace(/-/g, '').match(/[0-9a-f]{32}/i)?.[0];
if (!pageId) fail(`NOTION_PARENT_PAGE ("${NOTION_PARENT_PAGE}") doesn't look like a Notion page link.`);

const notion = new Client({ auth: NOTION_TOKEN });
const CONTENT = path.join(import.meta.dirname, 'existing-content');

// ---- Markdown → Notion blocks (enough for simple posts) ---------------------

const text = (content, extra = {}) => ({ type: 'text', text: { content, ...extra.text }, ...extra });

// Inline formatting: [links](url) and **bold**. Long text is split into
// 2000-character pieces, Notion's limit.
function richText(md) {
  const out = [];
  const re = /\[([^\]]+)\]\(([^)]+)\)|\*\*([^*]+)\*\*/g;
  let last = 0;
  for (const m of md.matchAll(re)) {
    if (m.index > last) out.push(text(md.slice(last, m.index)));
    if (m[1]) out.push({ type: 'text', text: { content: m[1], link: { url: m[2] } } });
    else out.push({ type: 'text', text: { content: m[3] }, annotations: { bold: true } });
    last = m.index + m[0].length;
  }
  if (last < md.length) out.push(text(md.slice(last)));
  return out.flatMap((t) => {
    const pieces = [];
    for (let i = 0; i < t.text.content.length; i += 2000) {
      pieces.push({ ...t, text: { ...t.text, content: t.text.content.slice(i, i + 2000) } });
    }
    return pieces;
  });
}

function blocks(markdown) {
  const out = [];
  for (const chunk of markdown.trim().split(/\n\s*\n/)) {
    for (const line of chunk.includes('\n- ') || chunk.startsWith('- ') ? chunk.split('\n') : [chunk.replace(/\n/g, ' ')]) {
      let m;
      if ((m = line.match(/^(#{1,3})\s+(.*)/))) {
        const type = `heading_${m[1].length}`;
        out.push({ type, [type]: { rich_text: richText(m[2]) } });
      } else if ((m = line.match(/^[-*]\s+(.*)/))) {
        out.push({ type: 'bulleted_list_item', bulleted_list_item: { rich_text: richText(m[1]) } });
      } else if ((m = line.match(/^>\s?(.*)/))) {
        out.push({ type: 'quote', quote: { rich_text: richText(m[1]) } });
      } else if (line.trim()) {
        out.push({ type: 'paragraph', paragraph: { rich_text: richText(line.trim()) } });
      }
    }
  }
  return out;
}

async function readEntries(folder) {
  const dir = path.join(CONTENT, folder);
  const files = (await readdir(dir)).filter((f) => f.endsWith('.md'));
  return Promise.all(
    files.map(async (file) => {
      const raw = await readFile(path.join(dir, file), 'utf8');
      const [, front, body = ''] = raw.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/) ?? [];
      const data = parseYaml(front ?? '') ?? {};
      return { slug: file.replace(/\.md$/, ''), data, body };
    }),
  );
}

const isoDate = (d) => (d instanceof Date ? d.toISOString().slice(0, 10) : String(d));

// ---- Create the databases ---------------------------------------------------

async function createDatabase(title, properties) {
  const db = await notion.databases.create({
    parent: { type: 'page_id', page_id: pageId },
    title: [text(title)],
    initial_data_source: { properties },
  });
  return { id: db.id, url: db.url, dataSourceId: db.data_sources[0].id };
}

console.log('Creating the Writing database…');
let writing;
try {
  writing = await createDatabase('Writing', {
    Title: { title: {} },
    Date: { date: {} },
    Description: { rich_text: {} },
    Tags: {
      multi_select: {
        options: [
          { name: 'career', color: 'blue' },
          { name: 'books', color: 'green' },
          { name: 'culture', color: 'purple' },
          { name: 'notes', color: 'yellow' },
        ],
      },
    },
    Published: { checkbox: {} },
    Slug: { rich_text: {} },
  });
} catch (err) {
  if (err.code === 'object_not_found' || err.code === 'unauthorized') {
    fail("Notion couldn't find that page. Open it in Notion, click ••• → Add connections, " +
      'and add your Blog connection, then run this again.');
  }
  throw err;
}

console.log('Creating the Lately database…');
const lately = await createDatabase('Lately', {
  Title: { title: {} },
  Date: { date: {} },
  Published: { checkbox: {} },
  Slug: { rich_text: {} },
});

// ---- Copy the existing content in -------------------------------------------

for (const { slug, data, body } of await readEntries('posts')) {
  console.log(`  Writing: ${data.title}`);
  await notion.pages.create({
    parent: { data_source_id: writing.dataSourceId },
    properties: {
      Title: { title: [text(data.title)] },
      Date: { date: { start: isoDate(data.date) } },
      Description: { rich_text: richText(data.description ?? '') },
      Tags: { multi_select: (data.tags ?? []).map((name) => ({ name })) },
      Published: { checkbox: !data.draft },
      Slug: { rich_text: [text(slug)] },
    },
    children: blocks(body),
  });
}

for (const { slug, data } of await readEntries('lately')) {
  console.log(`  Lately: ${data.title}`);
  await notion.pages.create({
    parent: { data_source_id: lately.dataSourceId },
    properties: {
      Title: { title: [text(data.title)] },
      Date: { date: { start: isoDate(data.date) } },
      Published: { checkbox: !data.draft },
      Slug: { rich_text: [text(slug)] },
    },
    children: (data.links ?? []).map((link) => ({
      type: 'bulleted_list_item',
      bulleted_list_item: {
        rich_text: [
          { type: 'text', text: { content: link.title, link: { url: link.url } } },
          ...(link.note ? [text(` — ${link.note}`)] : []),
        ],
      },
    })),
  });
}

await appendFile('.env', `\nNOTION_WRITING_DB=${writing.url}\nNOTION_LATELY_DB=${lately.url}\n`);

console.log(`
✓ Done. Both databases are in your Notion page, and their links are saved in .env:
    Writing: ${writing.url}
    Lately:  ${lately.url}

Next: npm run dev
`);
