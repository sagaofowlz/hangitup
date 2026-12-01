import dotenv from 'dotenv';
import { Client, Collection, Events, GatewayIntentBits } from 'discord.js';
import { hangCommand } from './commands/hang.js';

// Load secrets from /bot/.env for local development. Hosted environments can provide vars directly.
dotenv.config({ path: new URL('../.env', import.meta.url) });

if (!process.env.DISCORD_TOKEN) {
  throw new Error('DISCORD_TOKEN is missing. Add it to bot/.env or set it in the host environment.');
}

const client = new Client({ intents: [GatewayIntentBits.Guilds] });
client.commands = new Collection([[hangCommand.data.name, hangCommand]]);

client.once(Events.ClientReady, (readyClient) => {
  console.log(`HangItUp is ready as ${readyClient.user.tag}`);
});

client.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.isChatInputCommand()) return;

  const command = interaction.client.commands.get(interaction.commandName);
  if (!command) return;

  try {
    await command.execute(interaction);
  } catch (error) {
    console.error(error);
    const content = 'Sorry, HangItUp could not hang that note.';
    if (interaction.deferred || interaction.replied) {
      await interaction.followUp({ content, ephemeral: true }).catch(() => {});
    } else {
      await interaction.reply({ content, ephemeral: true }).catch(() => {});
    }
  }
});

await client.login(process.env.DISCORD_TOKEN);
