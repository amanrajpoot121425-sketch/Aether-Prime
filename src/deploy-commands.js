import "dotenv/config";
import { REST, Routes, SlashCommandBuilder } from "discord.js";

const commands = [
  new SlashCommandBuilder()
    .setName("play")
    .setDescription("Play a song or playlist from a link or search query")
    .addStringOption((opt) =>
      opt.setName("query").setDescription("Song name, artist, or URL").setRequired(true)
    ),
  new SlashCommandBuilder()
    .setName("skip")
    .setDescription("Skip the current track"),
  new SlashCommandBuilder()
    .setName("autoplay")
    .setDescription("Toggle autoplay when the queue ends"),
  new SlashCommandBuilder()
    .setName("247")
    .setDescription("Toggle 24/7 mode to stay in the voice channel"),
  new SlashCommandBuilder()
    .setName("filter")
    .setDescription("Apply an audio filter")
    .addStringOption((opt) =>
      opt
        .setName("preset")
        .setDescription("Filter preset")
        .setRequired(true)
        .addChoices(
          { name: "None (Reset)", value: "off" },
          { name: "Bass Boost", value: "bassboost" },
          { name: "Nightcore", value: "nightcore" },
          { name: "Vaporwave", value: "vaporwave" },
          { name: "8D Audio", value: "8d" }
        )
    ),
].map((c) => c.toJSON());

const rest = new REST({ version: "10" }).setToken(process.env.DISCORD_TOKEN);

(async () => {
  try {
    if (process.env.GUILD_ID) {
      await rest.put(
        Routes.applicationGuildCommands(process.env.CLIENT_ID, process.env.GUILD_ID),
        { body: commands }
      );
      console.log("Deployed guild slash commands.");
    } else {
      await rest.put(Routes.applicationCommands(process.env.CLIENT_ID), {
        body: commands,
      });
      console.log("Deployed global slash commands.");
    }
  } catch (err) {
    console.error(err);
  }
})();
