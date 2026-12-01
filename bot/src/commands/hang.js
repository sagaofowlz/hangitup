import dotenv from 'dotenv';
import { EmbedBuilder, SlashCommandBuilder } from 'discord.js';
import { createClient } from '@supabase/supabase-js';
import Filter from 'bad-words';

// Make the bot independent of the directory from which npm is run.
dotenv.config({ path: new URL('../../.env', import.meta.url) });

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_KEY;

if (!supabaseUrl || !supabaseKey) {
  throw new Error('SUPABASE_URL and SUPABASE_KEY are required in bot/.env or host environment variables.');
}

const supabase = createClient(supabaseUrl, supabaseKey);
const filter = new Filter();
const messageCooldowns = new Map();
const MAX_MESSAGE_LENGTH = 240;
const COOLDOWN_MS = 15_000;

export const hangCommand = {
  data: new SlashCommandBuilder()
    .setName('hang')
    .setDescription('Pin a note to the HangItUp live board')
    .addStringOption((option) =>
      option.setName('message').setDescription('The note to hang').setRequired(true).setMaxLength(MAX_MESSAGE_LENGTH)
    )
    .addStringOption((option) =>
      option
        .setName('tag')
        .setDescription('Choose a note category')
        .setRequired(false)
        .addChoices(
          { name: 'Funny', value: 'funny' },
          { name: 'Quote', value: 'quote' },
          { name: 'Hot Take', value: 'hot-take' },
          { name: 'Random', value: 'random' }
        )
    )
    .addStringOption((option) =>
      option
        .setName('room')
        .setDescription('Optional room code (e.g. class7, friends)')
        .setRequired(false)
        .setMaxLength(24)
    ),

  async execute(interaction) {
    const message = interaction.options.getString('message', true).trim();
    const tag = interaction.options.getString('tag') ?? 'random';
    const roomInput = interaction.options.getString('room');
    const room = normalizeRoom(roomInput);
    const now = Date.now();
    const nextAllowedAt = messageCooldowns.get(interaction.user.id) ?? 0;

    if (message.length > MAX_MESSAGE_LENGTH) {
      await interaction.reply({
        content: `Please keep your note under ${MAX_MESSAGE_LENGTH} characters.`,
        ephemeral: true,
      });
      return;
    }

    if (nextAllowedAt > now) {
      const seconds = Math.ceil((nextAllowedAt - now) / 1000);
      await interaction.reply({
        content: `Please wait ${seconds}s before using /hang again.`,
        ephemeral: true,
      });
      return;
    }

    const normalizedMessage = normalizeForModeration(message);

    // Reject vulgar content only for the person who invoked the command.
    if (hasBlockedLink(message) || filter.isProfane(normalizedMessage) || filter.isProfane(message)) {
      await interaction.reply({
        content: "Keep it clean—links and vulgar words aren't allowed on the Hangar.",
        ephemeral: true,
      });
      return;
    }

    // Retry a few times in the unlikely event that a random ID is already used.
    let note = null;
    for (let attempt = 0; attempt < 5 && !note; attempt += 1) {
      const id = makeId();
      const { data, error } = await supabase
        .from('notes')
        .insert({ id, message, tag, room, author: interaction.user.tag, bumps: 1, reports: 0 })
        .select()
        .single();

      if (!error) {
        note = data;
      } else if (error.code !== '23505') {
        throw error;
      }
    }

    if (!note) throw new Error('Could not generate a unique note ID.');
    messageCooldowns.set(interaction.user.id, now + COOLDOWN_MS);

    const boardUrl = roomInput
      ? `https://hangar.hangitup.tech/?room=${encodeURIComponent(room)}`
      : `https://hangar.hangitup.tech/${note.id}`;
    const embed = new EmbedBuilder()
      .setColor(0x6c63ff)
      .setTitle('📌 Your note is hanging!')
      .setDescription(note.message)
      .addFields(
        { name: 'Tag', value: note.tag, inline: true },
        { name: 'Room', value: note.room ?? room, inline: true },
        { name: 'ID', value: note.id, inline: true },
        { name: 'Bumps', value: String(note.bumps), inline: true }
      )
      .setURL(boardUrl)
      .setFooter({ text: `Posted by ${note.author} • Support HangItUp: https://ko-fi.com/sagaofowl` })
      .setTimestamp();

    await interaction.reply({
      embeds: [embed],
      components: [],
      content: `View it on the live board: ${boardUrl}`,
    });
  },
};

function makeId() {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let id = '';
  for (let i = 0; i < 4; i += 1) {
    id += chars[Math.floor(Math.random() * chars.length)];
  }
  return id;
}

function normalizeForModeration(input) {
  const leetMap = {
    '0': 'o',
    '1': 'i',
    '3': 'e',
    '4': 'a',
    '@': 'a',
    '$': 's',
    '5': 's',
  };

  const normalized = input
    .toLowerCase()
    .replace(/[0134@$5]/g, (char) => leetMap[char] ?? char);

  const tokens = normalized.split(/[^a-z0-9]+/).filter(Boolean);
  const mergedTokens = [];
  let spacedLetterBuffer = '';

  for (const token of tokens) {
    if (token.length === 1) {
      spacedLetterBuffer += token;
      continue;
    }

    if (spacedLetterBuffer) {
      mergedTokens.push(spacedLetterBuffer);
      spacedLetterBuffer = '';
    }

    mergedTokens.push(token);
  }

  if (spacedLetterBuffer) {
    mergedTokens.push(spacedLetterBuffer);
  }

  return mergedTokens.join(' ');
}

function hasBlockedLink(input) {
  const linkPattern = /(https?:\/\/|www\.|discord\.gg\/|discord\.com\/invite\/|discordapp\.com\/invite\/|\b[a-z0-9-]+\.(com|net|org|gg|io|ru|xyz|co|me|ly|tv|app|dev|link|click|to|us|info|biz)\b)/i;
  return linkPattern.test(input);
}

function normalizeRoom(input) {
  if (!input) return 'public';

  const normalized = input
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 24);

  return normalized || 'public';
}
