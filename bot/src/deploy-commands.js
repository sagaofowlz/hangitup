import dotenv from 'dotenv';
import { REST, Routes } from 'discord.js';
import { hangCommand } from './commands/hang.js';

// Load secrets from /bot/.env for local use. Hosted environments can inject variables directly.
dotenv.config({ path: new URL('../.env', import.meta.url) });

// Run this script whenever slash-command definitions change.
const token = process.env.DISCORD_TOKEN;
const clientId = process.env.DISCORD_CLIENT_ID;

if (!token || !clientId) {
  throw new Error('DISCORD_TOKEN and DISCORD_CLIENT_ID are required in bot/.env or host environment variables.');
}

const rest = new REST({ version: '10' }).setToken(token);
await rest.put(Routes.applicationCommands(clientId), {
  body: [hangCommand.data.toJSON()],
});

console.log('Registered the /hang slash command globally. It may take a few minutes to appear.');
