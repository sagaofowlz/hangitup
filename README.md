# HangItUp

An open-source pin board powered by Discord and Supabase.

## Setup

1. Copy `.env.example` to `.env` and fill in the Discord and Supabase values.
2. Enable the Supabase Realtime `INSERT`, `UPDATE`, and `DELETE` events for `public.notes` if desired.
3. Run `supabase/schema.sql` in the Supabase SQL editor.
4. Set `web/config.js` to the same public Supabase URL and anon/publishable key.
5. Install and register the bot:

```sh
cd bot
npm install
npm run register
npm start
```

Serve `web/` with any static server. Never commit `.env` or a Supabase service-role key.

## Structure

- `bot/` — Discord.js slash command bot
- `web/` — static live board
- `supabase/schema.sql` — database setup

## Bot command

Use `/hang message:<text> tag:<category>` in Discord. The optional tag choices are `funny`, `quote`, `hot-take`, and `random`.