# Writing the blog in Notion

The site's posts live in two Notion databases, **Writing** and **Lately**.
When the site is built, it reads every page whose **Published** box is ticked.

## One-time setup (about 5 minutes)

### 1. Create a Notion connection (the site's key to Notion)
Notion calls this a **connection** (older guides say "integration"). It's a
private key that lets the site read the pages you choose, and nothing else.
You need to be the workspace's owner, which you are in your own free workspace.

1. **Open the connections page.** Either:
   - go to <https://www.notion.so/developers> in your browser and sign in, or
   - in the Notion app, open **Settings** (left sidebar) → **Connections**, and
     follow the link to develop or manage your own connections.
     If you don't see it, turn on **Developer Mode** in Settings first.
2. **Click "+ New connection"** and fill in the form:
   - **Name:** `Blog` (this is the name you'll search for in step 2).
   - **Associated workspace:** the workspace you'll write in.
   - **Logo:** skip it.
   Then save. Notion confirms that the connection was added.
3. **Set how long the key lasts.** Open the connection's **Configuration** tab.
   If there's a token expiration setting, choose **1 year**. When the key expires
   the site can no longer read Notion, so add a calendar reminder to renew it
   (renewing means copying a new key into the same places as step 4 below).
   Avoid short options like 7 days: the live site would stop updating after a week.
4. **Copy the key.** On the **Configuration** tab, click **Show** next to the
   token and copy it (or use the **•••** menu next to the connection →
   copy API token). Treat it like a password: don't paste it into chats,
   emails or anything committed to Git.

### 2. Make a page for the blog and share it with the connection
A connection can only see pages you share with it, so the site can't read the
rest of your Notion.

1. In Notion, create an empty page called `Blog` (anywhere in your workspace).
2. On that page, click **•••** (top right) → scroll down to **Add connections**
   (sometimes just **Connections**) → search for `Blog` → select it → confirm.
   The databases created in step 4 go inside this page, so they're shared too.
3. Copy the page's link: **•••** → **Copy link**.

> **Something not where these steps say?** Notion moves these menus around now
> and then. What matters is the end result: a connection exists, you have its
> key, and the `Blog` page is shared with it.

### 3. Fill in the `.env` file
In the project folder, copy `.env.example` to a new file named `.env`, and fill in
the two values:

```
NOTION_TOKEN=paste-the-key-from-step-1-here
NOTION_PARENT_PAGE=https://www.notion.so/Blog-...
```

`.env` is never committed to Git, so your secret stays on your computer.

### 4. Create the databases
In a terminal, in the project folder:

```
npm run notion:setup
```

This creates the **Writing** and **Lately** databases inside your `Blog` page,
copies your existing posts into them, and adds their links to `.env`.

### 5. Run the site
```
npm run dev
```
Open <http://localhost:4321>. Your posts now come from Notion.

## Writing a post

Open the **Writing** database and add a new page:

| Field | What to put |
|---|---|
| **Title** | The post's title |
| **Date** | The date shown on the post |
| **Description** | One line shown under the title and in lists |
| **Tags** | Any tags; new tags show up as filters automatically |
| **Published** | Tick it when the post should go live; leave it unticked for drafts |
| **Slug** | Optional. The URL (`/writing/your-slug`). Leave empty to use the title |

Then write the post in the page itself. Headings, bold, italics, links,
bulleted and numbered lists, quotes, code and images all work.

## Adding a Lately roundup

Add a page to the **Lately** database with a Title, Date and the Published box.
In the page, add one **bullet per link**:

- Type the link's title, select it, and paste the URL onto it (⌘K).
- Write your note after it on the same line, or indented underneath.

## Publishing

Nothing on the live site changes until you publish.

1. In Notion, tick **Published** on the post (or make your edits).
2. Go to <https://github.com/shreyabhadwal/Blog/actions/workflows/publish.yml>
   (repo → **Actions** → **Publish site**) and click **Run workflow** → **Run workflow**.
   This also works in the GitHub mobile app.
3. About a minute later the site is updated: <https://shreyabhadwal.github.io/Blog/>

Pushing code changes to GitHub publishes automatically.

**Previewing locally:** run `npm run dev` and open <http://localhost:4321/Blog/>.
It reads Notion when it starts, so restart it (Ctrl+C, then run it again) to see
new changes.
