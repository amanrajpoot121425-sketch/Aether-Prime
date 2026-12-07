import "dotenv/config";
import { REST, Routes, SlashCommandBuilder } from "discord.js";

const commands = [
  new SlashCommandBuilder()
    .setName("play")
    .setDescription("Play a song, link, or playlist in your voice channel")
    .addStringOption((opt) =>
      opt
        .setName("query")
        .setDescription("Song name, artist, or URL")
        .setRequired(true)
    ),
  new SlashCommandBuilder()
    .setName("queue")
    .setDescription("Show the current track and upcoming queue"),
  new SlashCommandBuilder()
    .setName("nowplaying")
    .setDescription("Show the active music control panel for the current track"),
  new SlashCommandBuilder()
    .setName("ping")
    .setDescription("Check bot gateway latency, Lavalink node status, uptime, and memory"),
  new SlashCommandBuilder()
    .setName("help")
    .setDescription("Show the AetherPrime command and player panel guide"),
].map((cmd) => cmd.toJSON());

const rest = new REST({ version: "10" }).setToken(process.env.DISCORD_TOKEN);

async function deploy() {
  try {
    if (!process.env.CLIENT_ID) {
      throw new Error("Missing CLIENT_ID environment variable");
    }

    if (process.env.GUILD_ID) {
      await rest.put(
        Routes.applicationGuildCommands(process.env.CLIENT_ID, process.env.GUILD_ID),
        { body: commands }
      );
      console.log(`Deployed ${commands.length} guild slash commands (/play, /queue, /nowplaying, /ping, /help).`);
    } else {
      await rest.put(
        Routes.applicationCommands(process.env.CLIENT_ID),
        { body: commands }
      );
      console.log(`Deployed ${commands.length} global slash commands (/play, /queue, /nowplaying, /ping, /help).`);
    }
  } catch (err) {
    console.error("[Deploy Commands Error]:", err);
  }
}

deploy();
